import { filmPrice, filmOrderAmounts } from './film-price.mjs';
import multer from 'multer';
import sharp from 'sharp';
import { fileTypeFromFile } from 'file-type';
import { randomUUID } from 'node:crypto';
import { chmod } from 'node:fs/promises';
import { addHistory, customerByEmail, many, one } from './db.mjs';
import { assert, checked, digest, emailAddress, mac, privatePage, token, uuid, validToken, value } from './common.mjs';
import { limited } from './auth.mjs';
import { queueMail } from './mail.mjs';
import { sendPrivateFile } from './media.mjs';
import { btn, check, escapeHtml as e, page, panel, post, ref, submit, time } from './ui.mjs';

const MB=1024**2;
const drawingUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*MB,files:1,fields:6,fieldSize:512,parts:9}}).single('drawing');
const paid=`o.paid_at is not null and o.payment_status in ('paid','partial_refund')
  and o.product_id='film-3d' and o.amount in (${filmOrderAmounts.join(',')}) and o.captured_amount=o.amount and o.currency='eur'
  and o.stripe_session_id is not null and o.source='checkout' and o.refunded_amount<o.captured_amount`;
const open=`(${paid}) and (f.expires_at is null or f.expires_at>now())`;
const joinOrders='from film_orders f join orders o on o.id=f.order_id';

export function buyerFields(body){
  const first=value(body.firstname,50,true).normalize('NFC');
  assert(/^[\p{L}][\p{L}\p{M}’' -]*$/u.test(first),400,'Indiquez le prénom à prononcer, sans chiffre ni symbole.');
  assert(checked(body.rights)&&checked(body.terms),400,'Confirmez votre autorisation et acceptez les conditions avant de payer.');
  return {first,email:emailAddress(body.email),key:uuid(body.requestId)};
}

export async function cleanDrawing(bytes){
  assert(bytes?.length,400,'Ajoutez une photo de votre dessin.');
  try {
    const source=sharp(bytes,{limitInputPixels:50000000,failOn:'error'});
    const {format,width,height,pages}=await source.metadata();
    if(['jpeg','png','webp'].includes(format)&&width>=100&&height>=100&&(!pages||pages===1)){
      return await source.rotate().resize({width:2600,height:2600,fit:'inside',withoutEnlargement:true})
        .flatten({background:'white'}).jpeg({quality:92}).toBuffer();
    }
  } catch { /* Return a consistent message without file metadata. */ }
  assert(false,400,'Utilisez un dessin lisible au format JPEG, PNG ou WebP, sans animation.');
}

export async function filmRoutes(router,{db,config,storage,stripe,auth}){
  config.filmSchema=Boolean((await one(db,"select to_regclass('makeyourstory.film_orders') is not null as ok")).ok);
  config.filmCheckout=Boolean(config.filmSchema && config.publicCheckout && config.adminNotify &&
    process.env.FILM_STUDIO==='true' && process.env.FILM_CHECKOUT==='true');
  router.get('/films/config',(_req,res)=>{
    privatePage(res);
    res.json({enabled:config.filmCheckout,price:filmPrice,currency:'eur'});
  });
  if(!config.filmSchema)return;
  router.post('/films/commande',async(req,res,next)=>{
    assert(config.filmCheckout,409,'Les commandes sont momentanément fermées.');
    assert(req.get('x-upload')==='1',400,'Rouvrez la page de commande.');
    await limited(db,req,config,'film_upload',12,3600);
    next();
  },drawingUpload,async(req,res)=>{
    const {first,email,key}=buyerFields(req.body);
    const image=await cleanDrawing(req.file?.buffer);
    const fingerprint=mac(config.secret,JSON.stringify([first,email,digest(image),config.termsVersion]));
    const drawing=randomUUID();
    let written=false;
    const order=await db.transaction(async tx=>{
      await tx.query('select pg_advisory_xact_lock(hashtext($1))',[key]);
      const old=await one(tx,`select o.*,f.input_digest from orders o left join film_orders f on f.order_id=o.id where o.checkout_key=$1`,[key]);
      if(old){
        assert(old.amount===filmPrice,409,'Le tarif a changé. Rechargez la page pour démarrer une nouvelle commande.');
        assert(old.input_digest===fingerprint && old.buyer_email===email,409,'Votre demande a changé. Vérifiez le récapitulatif.');
        return old;
      }
      const person=await customerByEmail(tx,email);
      const row=await one(tx,`insert into orders(customer_id,product_id,product_name,category,amount,buyer_email,client_name,source,
        terms_version,terms_accepted_at,checkout_key,delivery_hours) values ($1,'film-3d','Film 3D personnalisé','film',$5,$2,$2,
        'checkout',$3,now(),$4,72) returning *`,[person.id,email,config.termsVersion,key,filmPrice]);
      await tx.query('insert into film_orders(order_id,first_name,drawing,input_digest) values ($1,$2,$3,$4)',[row.id,first,drawing,fingerprint]);
      await addHistory(tx,row.id,'checkout','Film personnalisé · dessin reçu, autorisation et CGV confirmées');
      await storage.put(drawing,image);
      written=true;
      return row;
    }).catch(async err=>{if(written)await storage.remove(drawing);throw err;});
    const url=await stripe.begin(order);
    // Matches the existing server-side checks for /paiement/confirmation and /paiement/retour.
    res.cookie('mys_order_'+order.id.replaceAll('-',''),mac(config.secret,'checkout:'+order.id),
      {path:'/paiement',httpOnly:true,sameSite:'lax',secure:config.live,maxAge:4*3600000});
    res.json({url});
  });

  const guard=[auth.require,auth.admin];
  router.get('/admin/films',...guard,async(req,res)=>{
    const rows=await many(db,`select o.id,o.number,o.buyer_email,o.paid_at,f.first_name,f.delivered_at,f.expires_at
      ${joinOrders} where ${open} order by f.delivered_at nulls first,o.paid_at`);
    const cards=rows.map(o=>{
      const dest='/admin/films/'+o.id;
      const send=post(dest+'/livrer',
        '<label class="px-field">Film final MP4, 250 Mo maximum<input type="file" accept="video/mp4" name="movie" required></label>'+
        check('J’ai vérifié le film, son prénom, la qualité Full HD et le destinataire.','reviewed',false,'required')+
        submit('Envoyer le lien privé par e-mail'),'enctype="multipart/form-data"');
      return panel(e(ref(o))+' · '+e(o.first_name),`<p>${e(o.buyer_email)} · Paiement du ${e(time(o.paid_at))}</p>
        <p>${btn('Télécharger le dessin',dest+'/dessin',true)} ${btn('Détails de la commande','/admin/commandes/'+o.id,true)}</p>
        ${o.delivered_at?'<p>Lien mis en file le '+e(time(o.delivered_at))+'. Expiration le '+e(time(o.expires_at))+'.</p>':
        '<p>À livrer avant le '+e(time(new Date(+new Date(o.paid_at)+72*3600000)))+'</p>'+send}`);
    }).join('');
    res.send(page('Films 3D',btn('Toutes les commandes','/admin/commandes',true)+(cards||'<p>Aucune commande de film en cours.</p>'),{user:req.user}));
  });
  router.get('/admin/films/:id/dessin',...guard,async(req,res)=>{
    const row=assert(await one(db,`select f.drawing ${joinOrders} where ${open} and o.id=$1`,[uuid(req.params.id)]),404,'Dessin introuvable.');
    return sendPrivateFile(res,storage,{id:row.drawing,name:'dessin.jpg',media_type:'image/jpeg'});
  });

  // Stream the final MP4 directly to the private volume, never through an in-memory upload.
  const movieUpload=multer({storage:multer.diskStorage({destination:config.storageDir,filename:(_req,_file,cb)=>cb(null,randomUUID())}),
    limits:{fileSize:250*MB,files:1,fields:1,fieldSize:32,parts:4}}).single('movie');
  router.post('/admin/films/:id/livrer',...guard,movieUpload,async(req,res)=>{
    assert(req.file,400,'Ajoutez le film prêt à livrer.');
    try{
      await chmod(req.file.path,0o600);
      assert(checked(req.body.reviewed)&&(await fileTypeFromFile(req.file.path))?.mime==='video/mp4',400,'Vérifiez votre film et utilisez un fichier MP4.');
      const key=token();
      await db.transaction(async tx=>{
        const order=assert(await one(tx,`select o.* ${joinOrders} where ${open} and o.id=$1 and f.movie is null for update of o,f`,
          [uuid(req.params.id)]),409,'Vérifiez le paiement et la livraison de cette commande.');
        await tx.query(`update film_orders set movie=$1,link_digest=$2,delivered_at=now(),expires_at=now()+interval '30 days' where order_id=$3`,
          [req.file.filename,digest(key),order.id]);
        await queueMail(tx,order.buyer_email,'film',{title:'Votre dessin animé est prêt · '+ref(order),
          message:'Téléchargez et conservez votre film en Full HD. Ce lien privé est valable 30 jours. Toute personne disposant de ce lien peut accéder au film.',
          link:config.origin+'/films/voir#'+key,button:'Découvrir mon film'},order.id,'film.'+order.id);
        await tx.query("update projects set status='finalized',updated_at=now() where order_id=$1",[order.id]);
        await addHistory(tx,order.id,'film_ready','Film prêt. Lien privé mis en file d’envoi pour 30 jours.',req.user.id);
      });
    }catch(error){await storage.remove(req.file.filename);throw error;}
    res.redirect(303,'/admin/films');
  });
  router.get('/films/voir',(_req,res)=>{
    privatePage(res);
    res.send(page('Votre dessin animé est prêt',panel('Film 3D · Full HD',
      '<p data-film-status>Enregistrez votre vidéo avant l’expiration de votre lien privé.</p>'+
      post('/films/telecharger','<input type="hidden" name="token" data-film-token><button class="button button--pink" disabled>Télécharger mon film</button>')+
      '<script defer src="/assets/film-download.js"></script><noscript>Activez JavaScript pour ouvrir le lien privé.</noscript>'),{compact:true}));
  });
  router.post('/films/telecharger',async(req,res)=>{
    await limited(db,req,config,'film_download',80,3600);
    assert(validToken(req.body.token),404,'Ouvrez votre lien privé complet.');
    const movie=assert(await one(db,`select f.movie ${joinOrders} where ${open} and f.link_digest=$1 and f.expires_at>now()`,
      [digest(req.body.token)]),404,'Lien invalide ou expiré. Contactez MakeYourStory.');
    return sendPrivateFile(res,storage,{id:movie.movie,name:'MakeYourStory.mp4',media_type:'video/mp4'});
  });
}

export async function pruneFilms({db,config,storage}){
  if(!config.filmSchema)return;
  await db.transaction(async tx=>{
    const rows=await many(tx,`select f.* ${joinOrders} where f.expires_at<=now() or o.payment_status='refunded'
      or (o.created_at<now()-interval '24 hours' and o.paid_at is null and (o.payment_status='abandoned' or o.stripe_session_id is null))
      limit 25 for update of o,f skip locked`);
    for(const row of rows){
      await storage.remove(row.drawing);
      if(row.movie)await storage.remove(row.movie);
      await tx.query("delete from notifications where order_id=$1 and kind='film'",[row.order_id]);
      await tx.query('delete from film_orders where order_id=$1',[row.order_id]);
    }
  });
}
