import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buyerFields, cleanDrawing } from '../server/films.mjs';
import { createApp } from '../server/app.mjs';
import { configFrom, digest, token } from '../server/common.mjs';
import { one } from '../server/db.mjs';

const buyer = { firstname: 'Zoé', email: 'parent@example.org', rights: 'on', terms: 'on', requestId: randomUUID() };
const png = () => sharp({create:{width:160,height:120,channels:3,background:'#ffa538'}}).withMetadata({orientation:6}).png().toBuffer();

test('Prénom valide, autorisation et CGV obligatoires',()=>{
  assert.equal(buyerFields(buyer).first,'Zoé');
  for(const entry of [{firstname:'<HTML>'},{firstname:'a'.repeat(51)},{email:'@'},{terms:''},{rights:''},{requestId:'bad'}]){
    assert.throws(()=>buyerFields({...buyer,...entry}));
  }
});
test('Dessins réencodés sans métadonnées ni contenu actif',async()=>{
  const meta=await sharp(await cleanDrawing(await png())).metadata();
  assert.equal(meta.format,'jpeg');
  assert.equal(meta.exif,undefined);
  assert.equal(meta.width,120);
  assert.equal(meta.height,160);
  await assert.rejects(cleanDrawing(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"></svg>')));
  await assert.rejects(cleanDrawing(Buffer.from('pas une photo')));
});

test('Ventes fermées par défaut, paiement contrôlé, reprise sans doublon et protection du dessin',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mys-film-'));
  const config=configFrom({APP_MODE:'test',ADMIN_EMAILS:'studio@example.org',MEDIA_DIR:dir});
  config.publicCheckout=true;
  config.stripeWebhookSecret='offline';
  const session={id:'cs_test_film',livemode:false,mode:'payment',currency:'eur',amount_total:499,status:'open',url:'https://checkout.stripe.com/c/pay/cs_test_film'};
  const stripeClient={
    charges:{retrieve:async()=>({livemode:false,payment_intent:'pi_test_film',amount_refunded:499})},
    invoicePayments:{list:()=>({autoPagingEach:async()=>{}})},
    refunds:{list:()=>({autoPagingEach:async fn=>fn({status:'succeeded',amount:499})})},
    paymentIntents:{retrieve:async()=>session.payment_intent},
    checkout:{sessions:{list:async()=>({data:[session]}),create:async opts=>{
      assert.equal(opts.line_items[0].price_data.unit_amount,499);
      assert.equal(opts.customer_email,buyer.email);
      assert.ok(!JSON.stringify(opts).includes(buyer.firstname));
      Object.assign(session,{metadata:opts.metadata,client_reference_id:opts.client_reference_id,customer_email:opts.customer_email});
      return session;
    },retrieve:async()=>session}},
    webhooks:{constructEvent:(_raw,sig)=>{
      if(sig!=='mock-only')throw Error('refus');
      if(session.payment_intent?.latest_charge.amount_refunded)return {id:'evt_test_refund',created:Math.floor(Date.now()/1000),
        type:'charge.refunded',livemode:false,data:{object:{object:'charge',payment_intent:session.payment_intent.id}}};
      return {id:'evt_test_film',created:Math.floor(Date.now()/1000),type:'checkout.session.completed',livemode:false,data:{object:session}};
    }}
  };
  const ctx=await createApp(config,{stripeClient});
  const server=ctx.app.listen(0,'127.0.0.1');
  t.after(async()=>{server.close();await ctx.db.close();await rm(dir,{recursive:true,force:true});});
  await new Promise(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  await t.test('La vitrine, le récapitulatif, la configuration et le produit affichent 4,99 €',async()=>{
    const offer=await (await fetch(origin+'/films/config')).json();
    assert.equal(offer.price,499);
    assert.equal(offer.currency,'eur');
    const product=await one(ctx.db,"select amount from products where id='film-3d'");
    assert.equal(product.amount,offer.price);
    const html=await readFile(new URL('../films/index.html',import.meta.url),'utf8');
    assert.match(html,/data-order[^>]*>[^<]*<span>4,99\s*€<\/span>/);
    assert.match(html,/class="price"[^>]*>[\s\S]*?<strong>4,99\s*€<\/strong>/);
    assert.match(html,/class="total"[^>]*>[^<]*<strong>4,99\s*€<\/strong>/);
    assert.doesNotMatch(html,/29,90\s*€/);
  });
  const bytes=await png();
  const post=()=>{
    const body=new FormData();
    for(const [k,v] of Object.entries(buyer))body.append(k,v);
    body.append('amount','1');
    body.append('drawing',new Blob([bytes],{type:'image/png'}),'dessin.png');
    return fetch(origin+'/films/commande',{method:'POST',headers:{origin:config.origin,'x-upload':'1'},body});
  };
  config.filmCheckout=false;
  assert.equal((await post()).status,409);
  config.filmCheckout=true;
  let cookie;
  for(let i=0;i<2;i++){
    const res=await post();
    assert.equal(res.status,200);
    cookie=res.headers.get('set-cookie').split(';')[0];
    assert.equal((await res.json()).url,session.url);
  }
  assert.equal((await readdir(dir)).length,1);
  const id=session.client_reference_id;
  assert.equal((await fetch(origin+'/admin/films/'+id+'/dessin',{redirect:'manual'})).status,303);
  const resume=()=>fetch(origin+'/paiement/reprendre',{method:'POST',redirect:'manual',headers:{cookie,origin:config.origin},
    body:new URLSearchParams({commande:id})});
  const resumed=await resume();
  assert.equal(resumed.status,303);
  assert.equal(resumed.headers.get('location'),session.url);
  const webhook=sig=>fetch(origin+'/webhooks/stripe',{method:'POST',headers:{'stripe-signature':sig,'content-type':'application/json'},body:'{}'});
  assert.equal((await webhook('invalid')).status,400);
  const status=async()=>(await one(ctx.db,'select payment_status from orders where id=$1',[id])).payment_status;
  assert.equal(await status(),'pending');
  Object.assign(session,{status:'complete',payment_status:'paid',payment_intent:{id:'pi_test_film',amount_received:499,status:'succeeded',latest_charge:{captured:true,paid:true,created:Math.floor(Date.now()/1000)}}});
  config.filmCheckout=false;
  for(let i=0;i<2;i++)assert.equal((await webhook('mock-only')).status,200);
  assert.equal(await status(),'paid');
  assert.equal((await resume()).status,409);
  assert.equal((await one(ctx.db,"select count(*)::int as n from notifications where order_id=$1 and kind='new_order'",[id])).n,1);
  const success=await fetch(origin+'/paiement/confirmation?commande='+id,{headers:{cookie}});
  assert.equal(success.status,200);
  assert.match(await success.text(),/Votre film est commandé/);
  const parent=await one(ctx.db,"update customers set verified_at=now() where email=$1 returning id",[buyer.email]);
  const login=token();
  await ctx.db.query("insert into sessions(digest,customer_id,expires_at) values ($1,$2,now()+interval '1 hour')",[digest(login),parent.id]);
  const space=async(path='')=>{
    const result=await fetch(origin+'/espace/'+path,{headers:{cookie:'mys_session='+login},redirect:'manual'});
    assert.equal(result.status,200);
    return result.text();
  };
  assert.match(await space(),/Mes films/);
  assert.match(await space('commandes/'+id),/Votre dessin a été reçu/);
  const admin=await one(ctx.db,"update customers set verified_at=now() where email='studio@example.org' returning id");
  const secret=token();
  await ctx.db.query("insert into sessions(digest,customer_id,expires_at) values($1,$2,now()+interval '1 hour')",[digest(secret),admin.id]);
  const headers={cookie:'mys_session='+secret,origin:config.origin};
  assert.equal((await fetch(origin+'/admin/films',{headers})).status,200);
  assert.equal((await fetch(origin+'/admin/films/'+id+'/dessin',{headers})).status,200);
  assert.equal((await fetch(origin+'/admin/commandes/'+id,{headers})).status,200);
  const movie=new FormData();
  movie.append('reviewed','on');
  movie.append('movie',new Blob([Buffer.from('000000206674797069736f6d0000020069736f6d69736f32617663316d703431','hex')],{type:'video/mp4'}),'exemple.mp4');
  const sent=await fetch(origin+'/admin/films/'+id+'/livrer',{method:'POST',headers,body:movie,redirect:'manual'});
  assert.equal(sent.status,303);
  assert.match(await space('commandes/'+id),/Votre film est prêt/);
  const notice=await one(ctx.db,"select content from notifications where order_id=$1 and kind='film'",[id]);
  const dl=()=>fetch(origin+'/films/telecharger',{method:'POST',headers:{origin:config.origin},body:new URLSearchParams({token:notice.content.link.split('#')[1]})});
  assert.equal((await dl()).status,200);
  session.payment_intent.latest_charge.amount_refunded=499;
  assert.equal((await webhook('mock-only')).status,200);
  assert.equal(await status(),'refunded');
  assert.match(await space('commandes/'+id),/Le lien de téléchargement est désactivé/);
  assert.equal((await dl()).status,404);
  assert.equal((await resume()).status,409);
  await ctx.work();
  assert.equal((await readdir(dir)).length,0);
  await t.test('Un film déjà payé 29,90 € reste accessible pendant sa période de livraison privée',async()=>{
    const previous=await one(ctx.db,`insert into orders
      (customer_id,product_id,product_name,category,amount,buyer_email,client_name,source,stripe_session_id,
       stripe_pi_id,payment_status,paid_at,captured_amount) values
      ($1,'film-3d','Film 3D personnalisé','film',2990,$2,$2,'checkout','cs_test_legacy_film','pi_test_legacy_film','paid',now(),2990)
      returning id`,[parent.id,buyer.email]);
    const file=randomUUID(),drawing=randomUUID(),key=token();
    const content=Buffer.from('film historique de recette');
    await writeFile(join(dir,file),content);
    await writeFile(join(dir,drawing),await cleanDrawing(bytes));
    await ctx.db.query(`insert into film_orders
      (order_id,first_name,drawing,input_digest,movie,link_digest,delivered_at,expires_at)
      values ($1,$2,$3,$4,$5,$6,now(),now()+interval '30 days')`,
      [previous.id,buyer.firstname,drawing,digest(bytes),file,digest(key)]);
    const privateFilm=code=>fetch(origin+'/films/telecharger',{method:'POST',headers:{origin:config.origin},
      body:new URLSearchParams({token:code})});
    assert.equal((await privateFilm(token())).status,404);
    const response=await privateFilm(key);
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),content);
    assert.equal((await fetch(origin+'/admin/films/'+previous.id+'/dessin',{headers})).status,200);
    const amounts=await one(ctx.db,'select amount,captured_amount from orders where id=$1',[previous.id]);
    assert.equal(amounts.amount,2990);
    assert.equal(amounts.captured_amount,2990);
  });
});
