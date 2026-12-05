import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import Stripe from 'stripe';
import { createApp } from '../server/app.mjs';
import { configFrom, mac } from '../server/common.mjs';
import { one } from '../server/db.mjs';
import { notificationContent } from '../server/mail.mjs';

const origin='http://127.0.0.1:3141';
const cid='cs_test_hello';
const secret='whsec_local_fixture_only';

const customer = () => {
  const jar=new Map();
  return async(path,body,headers={})=>{
    if(body!==undefined) headers={Origin:origin,...headers};
    const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers:{
      Cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...headers
    },body:body===undefined||typeof body==='string'||body instanceof FormData?body:new URLSearchParams(body)});
    for(const c of r.headers.getSetCookie()) {const eq=c.indexOf('=');jar.set(c.slice(0,eq),c.slice(eq+1).split(';')[0]);}
    return r;
  };
};
async function expectStatus(r,status) {
  assert.equal(r.status,status,`${new URL(r.url).pathname}: ${r.status!==status?(await r.clone().text()).replace(/<[^>]+>/g,' ').slice(-900):''}`);
  return r;
}
test('MakeYourStory self-serve: draft, private media, verified payment, publication and duplicate event',async(t)=>{
  const storage=await mkdtemp(join(tmpdir(),'mys-selfserve-'));
  const config=configFrom({APP_MODE:'test',APP_URL:origin,MEDIA_DIR:storage,SELFSERVE_ENABLED:'true',LEGACY_CHECKOUT_ENABLED:'false',CHECKOUT_ENABLED:'true',
    STRIPE_API_KEY:'sk_test_fake_only',STRIPE_WEBHOOK_SECRET:secret});
  const sdk=new Stripe(config.stripeKey);
  let checkout, created=0, expireCount=0;
  const stripeClient={
    webhooks:sdk.webhooks,
    checkout:{sessions:{
      create:async(options)=>{
        created++;
        const session={id:cid+created,livemode:false,mode:'payment',metadata:options.metadata,client_reference_id:options.client_reference_id,
          status:'open',payment_status:'unpaid',amount_total:options.line_items[0].price_data.unit_amount,currency:'eur',
          customer_email:options.customer_email,url:'https://checkout.stripe.com/c/pay/localtest',payment_intent:null};
        checkout=session;
        return structuredClone(session);
      },
      retrieve:async(id)=>{assert.equal(id,checkout.id);return structuredClone(checkout);},
      expire:async(id)=>{assert.equal(id,checkout.id);expireCount++;checkout.status='expired';return structuredClone(checkout);}
    }}
  };
  const {app,db}=await createApp(config,{stripeClient});
  const server=app.listen(3141,'127.0.0.1');
  t.after(async()=>{await new Promise(r=>server.close(r));await db.close();await rm(storage,{force:true,recursive:true});});
  const alice=customer(), aliceElsewhere=customer(), anon=customer();

  const home=await (await expectStatus(await alice('/'),200)).text();
  assert.match(home,/href="#occasions">Choisir mon occasion/);
  const catalog=await (await expectStatus(await alice('/creer/'),200)).text();
  assert.match(catalog,/Éternité/);assert.match(catalog,/Joyeuses fêtes/);
  const marriageCatalog=await (await expectStatus(await alice('/creer/?evenement=mariage'),200)).text();
  assert.match(marriageCatalog,/Personnaliser gratuitement/);
  assert.doesNotMatch(marriageCatalog,/joyeuses-fetes/);
  await expectStatus(await alice('/creer/modeles/eternite'),200);
  await expectStatus(await alice('/creer/modeles/joyeuses-fetes'),200);
  const d=await expectStatus(await alice('/creer/brouillons',{modele:'eternite'}),303);
  const draft=d.headers.get('location');
  await expectStatus(await anon(draft),404);
  assert.equal((await one(db,'select count(*)::int as count from orders')).count,0);

  // Opening one card repeatedly never spends the network allowance or leaks its link.
  const scope=key=>mac(config.secret,key+':127.0.0.1');
  const burst=scope('selfserve_create_burst');
  const day=scope('selfserve_create_daily');
  const legacy=scope('selfserve_create');
  await db.query("insert into rate_limits(bucket,hits,expires_at) values($1,13,now()+interval '24 hours')",[legacy]);
  await db.query("update rate_limits set hits=12 where bucket=$1",[burst]);
  const model=await (await expectStatus(await alice('/creer/modeles/eternite'),200)).text();
  assert.ok(model.includes(`href="${draft}">Reprendre ma carte`));
  assert.match(model,/Créer une nouvelle carte/);
  const otherModel=await (await expectStatus(await anon('/creer/modeles/eternite'),200)).text();
  assert.doesNotMatch(otherModel,/Reprendre ma carte/);
  const repeat=await expectStatus(await alice('/creer/brouillons',{modele:'eternite'}),303);
  assert.equal(repeat.headers.get('location'),draft);
  const blocked=await expectStatus(await alice('/creer/brouillons',{modele:'eternite',nouvelle:'1'}),429);
  assert.match(await blocked.text(),/limite de nouvelles cartes/);
  await expectStatus(await anon('/creer/brouillons',{modele:'eternite'}),429);
  assert.equal((await one(db,'select hits from rate_limits where bucket=$1',[burst])).hits,12);
  assert.equal((await one(db,'select hits from rate_limits where bucket=$1',[day])).hits,1);
  assert.equal((await one(db,'select count(*)::int as count from selfserve_drafts')).count,1);
  await db.query("update rate_limits set expires_at=now()-interval '1 second' where bucket=$1",[burst]);
  const fresh=(await expectStatus(await alice('/creer/brouillons',{modele:'eternite',nouvelle:'1'}),303)).headers.get('location');
  assert.notEqual(fresh,draft);
  assert.equal((await one(db,'select hits from rate_limits where bucket=$1',[day])).hits,2);
  assert.equal((await one(db,'select hits from rate_limits where bucket=$1',[legacy])).hits,13);

  const upload=new FormData();
  upload.set('revision','0');upload.set('title','Alice & Bob');upload.set('message','Venez célébrer avec nous.');
  const raw=await sharp({create:{width:10,height:18,channels:3,background:'white'}}).jpeg().withMetadata({orientation:6}).toBuffer();
  upload.set('photo',new Blob([raw],{type:'image/jpeg'}),'event.jpg');
  upload.set('venue_photo',new Blob([raw],{type:'image/jpeg'}),'lieu.jpg');
  const save=await expectStatus(await alice(draft+'/enregistrer',upload),303);
  assert.equal(save.headers.get('location'),draft+'/apercu');
  const preview=await (await expectStatus(await alice(draft+'/apercu'),200)).text();
  assert.match(preview,/Alice &amp; Bob/);
  assert.match(preview,/mys-preview-imprint/);
  assert.match(preview,/Photo du lieu de la cérémonie/);
  const ownVenue=await expectStatus(await alice(draft+'/lieu.webp'),200);
  assert.equal((await sharp(Buffer.from(await ownVenue.arrayBuffer())).metadata()).exif,undefined);
  await expectStatus(await anon(draft+'/lieu.webp'),404);
  const photo=await expectStatus(await alice(draft+'/photo.webp'),200);
  const sanitized=await sharp(Buffer.from(await photo.arrayBuffer())).metadata();
  assert.equal(sanitized.exif,undefined);assert.equal(sanitized.width,18);
  await expectStatus(await anon(draft+'/photo.webp'),404);
  await expectStatus(await anon(draft+'/apercu'),404);
  await expectStatus(await alice(draft+'/payer',{terms:'on',validation:'fake'}),409);
  assert.equal(created,0);

  await expectStatus(await alice(draft+'/identification',{email:'alice@example.invalid'}),200);
  const mail=await one(db,"select content from notifications where recipient='alice@example.invalid' and kind='login'");
  const token=new URL(mail.content.link).hash.slice(1);
  const login=await expectStatus(await alice('/espace/ouvrir',{token}),303);
  assert.equal(login.headers.get('location'),draft+'/apercu');
  const confirmation=await (await expectStatus(await alice(draft+'/apercu'),200)).text();
  const stamp=confirmation.match(/name="validation" value="([^"]+)"/)[1];
  await expectStatus(await anon(draft+'/apercu'),404);

  await expectStatus(await alice(draft+'/payer',{terms:'on',validation:'invalid'}),409);
  assert.equal(created,0);
  const pay=await expectStatus(await alice(draft+'/payer',{terms:'on',validation:stamp,amount:'1'}),303);
  assert.equal(pay.headers.get('location'),'https://checkout.stripe.com/c/pay/localtest');
  assert.equal(checkout.amount_total,990);assert.equal(checkout.customer_email,'alice@example.invalid');
  assert.match(await (await expectStatus(await alice(draft+'?paiement=confirmation'),200)).text(),/data-mys-payment-poll/);
  assert.deepEqual(await (await expectStatus(await alice(draft+'/paiement-etat'),200)).json(),{state:'pending'});
  await expectStatus(await anon(draft+'/paiement-etat'),404);
  await expectStatus(await alice(draft+'/payer',{terms:'on',validation:stamp}),303);
  assert.equal(created,1);
  await expectStatus(await alice(draft+'/enregistrer',{title:'Brouillon modifié',revision:'1'}),409);
  await expectStatus(await alice(draft+'/annuler',{}),303);
  assert.equal(expireCount,1);
  await expectStatus(await alice(draft+'/payer',{terms:'on',validation:stamp}),303);
  assert.equal(created,2);

  const webhook=async(id,type='checkout.session.completed',sign=true)=>{
    const payload=JSON.stringify({id,livemode:false,created:Math.floor(Date.now()/1000),type,data:{object:{id:checkout.id,metadata:checkout.metadata}}});
    const signature=sign?sdk.webhooks.generateTestHeaderString({payload,secret}):'invalid';
    return fetch(origin+'/webhooks/stripe',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':signature},body:payload});
  };
  await expectStatus(await webhook('evt_bad','checkout.session.completed',false),400);
  await expectStatus(await webhook('evt_unpaid'),200);
  assert.equal((await one(db,'select count(public_key)::int as num from selfserve_purchases')).num,0);
  checkout.status='complete';checkout.payment_status='paid';
  checkout.customer_details={email:'different@example.invalid'};
  checkout.payment_intent={id:'pi_test_local',status:'succeeded',amount_received:990,currency:'eur',latest_charge:{paid:true,captured:true,created:Math.floor(Date.now()/1000),amount_refunded:0,receipt_url:'https://pay.stripe.com/receipts/test-receipt'}};
  await expectStatus(await webhook('evt_paid'),200);
  await expectStatus(await webhook('evt_paid'),200);
  await expectStatus(await webhook('evt_paid_new_id','checkout.session.async_payment_succeeded'),200);
  const p=await one(db,'select public_key from selfserve_purchases where public_key is not null');
  assert.ok(p.public_key);
  assert.equal((await one(db,"select count(*)::int as num from notifications where dedup_key like 'selfserve-publication.%'")).num,1);
  assert.equal((await one(db,"select count(*)::int as num from customers where email='different@example.invalid'")).num,0);
  await expectStatus(await aliceElsewhere(draft),404);
  const publicPage=await expectStatus(await anon('/i/'+p.public_key),200);
  assert.match(publicPage.headers.get('x-robots-tag'),/noindex/);
  const publicHtml=await publicPage.text();
  assert.match(publicHtml,/Alice &amp; Bob/);assert.match(publicHtml,/Venez célébrer avec nous/);
  assert.doesNotMatch(publicHtml,/Brouillon modifié/);
  assert.doesNotMatch(publicHtml,/mys-preview-imprint/);
  assert.doesNotMatch(await (await expectStatus(await alice(draft+'/apercu'),200)).text(),/mys-preview-imprint/);
  const completed=await (await expectStatus(await alice(draft+'?paiement=confirmation'),200)).text();
  assert.match(completed,/qr\.png\?afficher=1/);
  assert.match(completed,/data-mys-public-link/);
  assert.match(completed,/Copier le lien/);
  const dashboard=await (await expectStatus(await alice('/espace/'),200)).text();
  assert.match(dashboard,/Retrouver mon lien et mon QR code/);
  assert.match(dashboard,new RegExp(draft));
  assert.doesNotMatch(dashboard,/Mes invités/);
  const orderHref=completed.match(/href="(\/espace\/commandes\/[0-9a-f-]{36})"/)?.[1];
  assert.ok(orderHref);
  const accountOrder=await (await expectStatus(await alice(orderHref),200)).text();
  assert.match(accountOrder,/Durée de publication prévue : 12 mois/);
  assert.match(accountOrder,/Reçu de paiement Stripe/);
  assert.match(accountOrder,/9,90/);
  assert.match(accountOrder,new RegExp(draft));
  for (const route of ['/','/faire-parts.html','/tarifs.html','/comment-ca-marche.html','/faq.html','/contact.html','/a-propos.html','/professionnels.html']) {
    const view=await (await expectStatus(await anon(route),200)).text();
    assert.match(view,/mys-vitrine\.css/);
    assert.doesNotMatch(view,/Album Émotion|album-emotion\.html|72 heures/);
    if (['/','/faire-parts.html','/tarifs.html'].includes(route)) {
      assert.match(view,/Joyeuses fêtes/);assert.match(view,/Éternité/);
      assert.match(view,/9,90/);assert.doesNotMatch(view,/14,90/);
    }
  }
  for(const path of ['/album-emotion.html','/categories/anniversaire.html','/stories/demo/album-emotion.html','/exemples.html']) {
    const retired=await expectStatus(await anon(path),302);
    assert.equal(retired.headers.get('location'),'/faire-parts.html');
  }
  const sitemap=await (await expectStatus(await anon('/sitemap.xml'),200)).text();
  assert.doesNotMatch(sitemap,/album-emotion/);
  assert.match(sitemap,/tarifs.html/);
  await expectStatus(await anon('/stories/demo/mariage.html'),200);
  const terms=await (await expectStatus(await anon('/cgv.html'),200)).text();
  assert.match(terms,/Création dans le studio/);
  assert.match(terms,/Création réalisée pour vous/);

  const inlineQr=await expectStatus(await alice(draft+'/qr.png?afficher=1'),200);
  assert.equal(inlineQr.headers.get('content-disposition'),'inline');
  assert.match(inlineQr.headers.get('content-type'),/^image\/png/);
  assert.deepEqual(await (await expectStatus(await alice(draft+'/paiement-etat'),200)).json(),{state:'paid'});
  await expectStatus(await anon('/i/'+p.public_key+'/photo.webp'),200);
  await expectStatus(await anon('/i/'+p.public_key+'/lieu.webp'),200);
  await expectStatus(await alice(draft+'/qr.png'),200);
  await expectStatus(await alice(draft+'/depublier',{}),303);
  await expectStatus(await anon('/i/'+p.public_key),404);
  await expectStatus(await webhook('evt_repeat_after_unpublish'),200);
  await expectStatus(await anon('/i/'+p.public_key),404);
  const guest=customer();
  const holiday=(await expectStatus(await guest('/creer/brouillons',{modele:'joyeuses-fetes'}),303)).headers.get('location');
  const studio=await (await expectStatus(await guest(holiday),200)).text();
  assert.match(studio,/Votre décor de Noël/);
  assert.match(studio,/Courrier du pôle Nord \(facultatif\)/);
  assert.match(studio,/Essayer une lettre du Père Noël/);
  const festive=new FormData();
  for(const [k,v] of Object.entries({title:'Notre Noël',revision:'0',familyStory:'Un souvenir sur le tapis',decorStory:'Notre vieille étoile',santaNote:'Ma lettre du pôle Nord'}))festive.set(k,v);
  festive.set('decorHeading','Tout en haut de la grande roue');
  festive.set('artWorld','lumieres');festive.set('artLayout','album');festive.set('artPace','intime');festive.set('artOrder','lumieres');
  festive.set('ending','À bientôt sous les lumières.');
  festive.set('photo',new Blob([raw],{type:'image/jpeg'}),'family.jpg');
  festive.set('venue_photo',new Blob([raw],{type:'image/jpeg'}),'tree.jpg');
  await expectStatus(await guest(holiday+'/enregistrer',festive),303);
  const holidayPreview=await (await expectStatus(await guest(holiday+'/apercu'),200)).text();
  assert.match(holidayPreview,/Tout en haut de la grande roue/);
  assert.match(holidayPreview,/mf-world-lumieres mf-pace-intime/);
  assert.match(holidayPreview,/mf-memory--decor[\s\S]*mf-memory--family/);
  assert.match(holidayPreview,/À bientôt sous les lumières/);
  assert.doesNotMatch(holidayPreview,/La maison s’illumine/);
  assert.match(holidayPreview,/Un souvenir sur le tapis/);
  assert.match(holidayPreview,/Notre vieille étoile/);
  assert.match(holidayPreview,/Ma lettre du pôle Nord/);
  assert.doesNotMatch(holidayPreview,/Le mot des lutins farceurs/);
  await expectStatus(await anon(holiday+'/decor.webp'),404);
  await expectStatus(await guest(holiday+'/decor.webp'),200);
  await expectStatus(await guest(holiday+'/lieu.webp'),404);
  const holidayStamp=holidayPreview.match(/name="validation" value="([^"]+)"/)?.[1];
  assert.ok(holidayStamp);
  assert.match(holidayPreview,/Aucun compte ni lien de connexion/);
  assert.doesNotMatch(holidayPreview,/Valider et recevoir mon lien de connexion/);
  await expectStatus(await anon(holiday+'/payer',{terms:'on',validation:holidayStamp,email:'alice@example.invalid'}),404);
  await expectStatus(await guest(holiday+'/payer',{terms:'on',validation:holidayStamp,email:'alice@example.invalid'}),303);
  const guestOrder=await one(db,'select o.customer_id,o.buyer_email from orders o where o.stripe_session_id=$1',[checkout.id]);
  const existing=await one(db,"select id from customers where email='alice@example.invalid'");
  assert.notEqual(guestOrder.customer_id,existing.id);
  assert.equal(guestOrder.buyer_email,'alice@example.invalid');
  assert.equal(checkout.amount_total,990);
  checkout.status='complete';
  checkout.payment_status='paid';
  checkout.payment_intent={id:'pi_test_holiday',status:'succeeded',amount_received:990,currency:'eur',latest_charge:{paid:true,captured:true,created:Math.floor(Date.now()/1000),amount_refunded:0}};
  await expectStatus(await guest(holiday+'/verifier-paiement',{}),303);
  const hp=await one(db,'select public_key from selfserve_purchases where public_key is not null');
  assert.ok(hp.public_key);
  const notice=await one(db,"select * from notifications where order_id=(select current_order_id from selfserve_drafts where id=$1) and kind='publication'",[holiday.split('/').pop()]);
  assert.equal(notice.recipient,'alice@example.invalid');
  assert.equal(notice.content.link,origin+'/i/'+hp.public_key);
  assert.match(notice.content.message,/Merci pour votre commande/);
  const receiptMail=await notificationContent(config,notice);
  assert.equal(receiptMail.attachments[0].filename,'MakeYourStory-QR.png');
  assert.equal(receiptMail.attachments[0].content.subarray(1,4).toString(),'PNG');
  assert.match(receiptMail.content.text,new RegExp(hp.public_key));
  assert.doesNotMatch(receiptMail.content.text,/code personnel|lien de connexion/);

  const hpHtml=await (await expectStatus(await anon('/i/'+hp.public_key),200)).text();
  assert.match(hpHtml,/Ma lettre du pôle Nord/);
  assert.match(hpHtml,/Tout en haut de la grande roue/);
  assert.match(hpHtml,/mf-world-lumieres mf-pace-intime/);
  assert.match(hpHtml,/À bientôt sous les lumières/);
  assert.doesNotMatch(hpHtml,/class="mf-cinema-photo"/);
  assert.match(hpHtml,/mf-cinema-toggle/);
  await db.query("update selfserve_purchases set snapshot=snapshot-'designVersion' where public_key=$1",[hp.public_key]);
  const legacyHoliday=await (await expectStatus(await anon('/i/'+hp.public_key),200)).text();
  assert.match(legacyHoliday,/Ma lettre du pôle Nord/);
  assert.doesNotMatch(legacyHoliday,/mf-cinema-toggle/);
  assert.doesNotMatch(hpHtml,/mys-preview-imprint|Le mot des lutins farceurs/);
  await expectStatus(await anon('/i/'+hp.public_key+'/decor.webp'),200);
  await expectStatus(await anon(holiday+'/qr.png'),404);
  await expectStatus(await guest(holiday+'/qr.png'),200);
  const guestDone=await (await expectStatus(await guest(holiday),200)).text();
  const recovery=guestDone.match(/value="([^"]+)" data-mys-recovery-code/)?.[1];
  assert.ok(recovery);
  assert.doesNotMatch(hpHtml,/data-mys-recovery-code|Votre code personnel/);
  await expectStatus(await anon('/creer/reprendre',{code:hp.public_key}),404);
  const afar=customer();
  await expectStatus(await afar('/creer/reprendre',{code:recovery}),303);
  await expectStatus(await afar(holiday+'/qr.png'),200);
  await expectStatus(await afar(holiday+'/retractation'),200);
  await expectStatus(await anon(holiday+'/retractation',{}),404);
  await expectStatus(await afar(holiday+'/retractation',{}),200);
  await expectStatus(await afar(holiday+'/retractation',{}),200);
  assert.equal((await one(db,"select count(*)::int as num from timeline where kind='withdrawal'")).num,1);


});

test('Mes brouillons permet de reprendre à la limite et de libérer une place par confirmation',async t=>{
  const storage=await mkdtemp(join(tmpdir(),'mys-drafts-'));
  const config=configFrom({APP_MODE:'test',APP_URL:origin,MEDIA_DIR:storage,SELFSERVE_ENABLED:'true',LEGACY_CHECKOUT_ENABLED:'false'});
  const {app,db}=await createApp(config);
  const server=app.listen(3141,'127.0.0.1');
  t.after(async()=>{await new Promise(r=>server.close(r));await db.close();await rm(storage,{force:true,recursive:true});});
  const author=customer(), visitor=customer(), shelf='/creer/brouillons';
  const create=(slug)=>author(shelf,{modele:slug,nouvelle:'1'});
  const count=async()=>Number((await one(db,'select count(*) as n from selfserve_drafts')).n);
  const links=[];
  for(let i=0;i<7;i++) {
    const response=await expectStatus(await create('premiers-jours'),303);
    links.push(response.headers.get('location'));
  }
  const parallel=await Promise.all([create('confettis'),create('confettis')]);
  const redirects=parallel.map(response=>response.headers.get('location'));
  assert.ok(redirects.includes(shelf+'?modele=confettis'));
  assert.equal(await count(),8);
  const full=(await expectStatus(await create('a-table'),303)).headers.get('location');
  assert.equal(full,shelf+'?modele=a-table');
  const listed=await expectStatus(await author(full),200);
  assert.match(listed.headers.get('cache-control'),/no-store/);
  const body=await listed.text();
  assert.match(body,/Vos huit places sont utilisées/);
  for(const path of links) assert.ok(body.includes('href="'+path+'"'));
  const reopened=await expectStatus(await author(shelf,{modele:'premiers-jours'}),303);
  assert.ok(links.includes(reopened.headers.get('location')));
  assert.equal(await count(),8);
  const first=links[0], id=first.split('/').pop(), remove=first+'/supprimer';
  const outsider=await (await expectStatus(await visitor(shelf),200)).text();
  assert.match(outsider,/aucun brouillon actif/);
  assert.ok(!outsider.includes(first));
  const confirmation={confirmer:'oui',revision:'0',modele:'a-table'};
  await expectStatus(await visitor(remove,confirmation),404);
  const form=await (await expectStatus(await author(remove+'?modele=a-table'),200)).text();
  assert.match(form,/Garder mon brouillon/);
  assert.match(form,/Supprimer ce brouillon/);
  await expectStatus(await author(remove,{revision:'0'}),400);
  await db.query('update selfserve_drafts set revision=1 where id=$1',[id]);
  await expectStatus(await author(remove,confirmation),409);
  assert.equal(await count(),8);
  const removed=await expectStatus(await author(remove,{...confirmation,revision:'1'}),303);
  const after=await (await expectStatus(await author(removed.headers.get('location')),200)).text();
  assert.match(after,/Créer ma carte « À la même table »/);
  assert.equal(await count(),7);
  await expectStatus(await author(first),404);
  const replacement=await expectStatus(await create('a-table'),303);
  assert.match(replacement.headers.get('location'),/^\/creer\/brouillons\/[0-9a-f-]{36}$/);
  assert.equal(await count(),8);
  await db.query("update selfserve_drafts set updated_at=now()-interval '31 days' where id=$1",[links[1].split('/').pop()]);
  const withExpired=await (await expectStatus(await author(shelf),200)).text();
  assert.ok(!withExpired.includes(links[1]));
  assert.doesNotMatch(withExpired,/Vos huit places/);
  assert.match((await create('a-table')).headers.get('location'),/^\/creer\/brouillons\/[0-9a-f-]{36}$/);
  // A checkout started in another tab must still have its draft when the old confirmation is submitted.
  const owner=await one(db,"insert into customers(email) values('draft-test@example.com') returning id");
  const order=await one(db,`insert into orders(customer_id,product_id,product_name,category,amount,buyer_email,client_name,source)
    select $1,id,name,category,amount,'draft-test@example.com','Test','checkout' from products where id='mariage' returning id`,[owner.id]);
  const paidPath=links[2], paidId=paidPath.split('/').pop();
  await db.query('update selfserve_drafts set current_order_id=$2 where id=$1',[paidId,order.id]);
  await expectStatus(await author(paidPath+'/supprimer',confirmation),409);
  assert.ok(await one(db,'select id from selfserve_drafts where id=$1',[paidId]));
});
