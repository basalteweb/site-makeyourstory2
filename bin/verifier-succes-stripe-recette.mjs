import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import Stripe from 'stripe';
import {configFrom} from '../server/common.mjs';
import {openDatabase,one} from '../server/db.mjs';

const cfg=configFrom();
assert.equal(cfg.mode,'test','Ce contrôleur ne peut pas fonctionner en production.');
assert.equal(cfg.mailMode,'outbox','Aucun e-mail externe ne doit partir.');
assert.equal(cfg.selfserveEnabled,true);
assert.equal(cfg.legacyCheckout,false);
assert.equal(cfg.publicCheckout,true);
assert.match(cfg.stripeKey,/^(?:[sr]k|rkcs)_test_/);
assert.equal(new URL(cfg.origin).hostname,'127.0.0.1');
cfg.migrate=false;
const db=await openDatabase(cfg);
const stripe=new Stripe(cfg.stripeKey,{timeout:15000,maxNetworkRetries:1});
assert.equal(cfg.stripeWebhookSecret?.startsWith('whsec_'),true);
const command=process.argv[2];
assert.ok(['ouvrir','verifier','annuler','afficher','retour'].includes(command));
const file='/tmp/mys-recette-success.json';
let draft, stripeSession, preserve=false;
const jar=new Map();
const request=async(path,body)=>{
  const headers={Cookie:[...jar].map(a=>a.join('=')).join('; ')};
  if(body!==undefined)headers.Origin=cfg.origin;
  const r=await fetch(cfg.origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers,body:body===undefined?undefined:new URLSearchParams(body)});
  for(const c of r.headers.getSetCookie()){const pos=c.indexOf('=');jar.set(c.slice(0,pos),c.slice(pos+1).split(';')[0]);}
  return r;
};
const status=async(r,expected)=>{assert.equal(r.status,expected,new URL(r.url).pathname);return r;};
try {
  if(command !== 'ouvrir') {
    const saved=JSON.parse(await readFile(file,'utf8'));
    ({draft,stripeSession}=saved);
    preserve=true;
    assert.match(stripeSession,/^cs_test_/);
    for(const [k,v] of saved.cookies)jar.set(k,v);
    if(command==='afficher'){
      const session=await stripe.checkout.sessions.retrieve(stripeSession);
      assert.equal(session.livemode,false);
      assert.ok(session.url);
      const hex=Buffer.from(session.url).toString('hex').toUpperCase();
      for(const row of process.argv.slice(3).map(Number))console.log('L'+row+' '+hex.slice(row*48,(row+1)*48).match(/.{1,8}/g)?.join(' '));
    } else if(command==='annuler'){
      const s=await stripe.checkout.sessions.retrieve(stripeSession);
      if(s.status==='open')await status(await request(draft+'/annuler',{}),303);
      else assert.equal(s.status,'expired','La session ne doit pas être expirée après un paiement réussi.');
      await unlink(file);
      console.log('Session de test expirée.');
    } else {
      const session=await stripe.checkout.sessions.retrieve(stripeSession);
      assert.equal(session.livemode,false);
      assert.equal(session.status,'complete');
      assert.equal(session.payment_status,'paid');
      assert.equal(session.amount_total,990);
      if(command==='retour') {
        await status(await request(draft+'/verifier-paiement',{}),303);
        await status(await request(draft+'/verifier-paiement',{}),303);
      } else {
      let event;
      for await (const e of stripe.events.list({type:'checkout.session.completed',created:{gte:session.created},limit:20}))
        if(e.data.object.id===stripeSession){event=e;break;}
      assert.ok(event,'Stripe ne renvoie pas encore la confirmation associée.');
      assert.equal(event.livemode,false);
      const body=JSON.stringify(event);
      // The staging site is private. Replay the authentic event from Stripe's
      // API under the test listener's signature, not into the live endpoint.
      const sig=stripe.webhooks.generateTestHeaderString({payload:body,secret:cfg.stripeWebhookSecret});
      for(let i=0;i<2;i++)await status(await fetch(cfg.origin+'/webhooks/stripe',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':sig},body}),200);
      }
      const screen=await (await status(await request(draft),200)).text();
      assert.match(screen,/Votre création est publiée/);
      const publicLink=screen.match(/value="([^"]+)" data-mys-public-link/)?.[1];
      assert.ok(publicLink);
      assert.equal(new URL(publicLink).origin,cfg.origin);
      const qr=await status(await request(draft+'/qr.png?afficher=1'),200);
      assert.equal(qr.headers.get('content-type'),'image/png');
      assert.ok((await qr.arrayBuffer()).byteLength>512);
      const published=await (await status(await fetch(publicLink),200)).text();
      assert.ok(published.includes(saved.personal));
      assert.ok(!published.includes('Aperçu privé · MakeYourStory'));
      await unlink(file);
      console.log('STRIPE_SUCCES_RECETTE : paiement confirmé en mode test, lien public sans compte et QR disponibles.');
    }
  } else {
  const personal='Recette interne '+randomUUID().slice(0,8);
  const email='noel-'+randomUUID().slice(0,12)+'@example.test';
  draft=(await status(await request('/creer/brouillons',{modele:'joyeuses-fetes'}),303)).headers.get('location');
  assert.match(draft,/^\/creer\/brouillons\/[0-9a-f-]{36}$/);
  await status(await request(draft+'/enregistrer',{title:personal,message:'Carte de vérification',revision:'0'}),303);
  assert.match(await (await status(await request(draft+'/apercu'),200)).text(),new RegExp(personal));
  await status(await request(draft+'/identification',{email}),200);
  const msg=await one(db,"select content from notifications where recipient=$1 and kind='login'",[email]);
  const token=new URL(msg.content.link).hash.slice(1);
  assert.equal((await status(await request('/espace/ouvrir',{token}),303)).headers.get('location'),draft+'/apercu');
  const html=await (await status(await request(draft+'/apercu'),200)).text();
  const stamp=html.match(/name="validation" value="([^"]+)"/)?.[1];
  assert.ok(stamp);
  const pay=await status(await request(draft+'/payer',{terms:'on',validation:stamp}),303);
  const location=new URL(pay.headers.get('location'));
  assert.equal(location.origin,'https://checkout.stripe.com');
  const order=await one(db,'select o.stripe_session_id from selfserve_drafts d join orders o on o.id=d.current_order_id where d.id=$1',[draft.split('/').pop()]);
  stripeSession=order.stripe_session_id;
  assert.match(stripeSession,/^cs_test_/);
  const session=await stripe.checkout.sessions.retrieve(stripeSession);
  assert.equal(session.livemode,false);
  assert.equal(session.status,'open');
  assert.equal(session.payment_status,'unpaid');
  assert.equal(session.amount_total,990);
  assert.equal(session.currency,'eur');
  await writeFile(file,JSON.stringify({draft,stripeSession,cookies:[...jar],personal}),{mode:0o600,flag:'wx'});
  preserve=true;
  console.log('URL_STRIPE_TEST :');
  for(const s of location.href.match(/.{1,55}/g)??[])console.log(s);
  }
} finally {
  if(stripeSession&&!preserve) try { await stripe.checkout.sessions.expire(stripeSession); } catch {}
  await db.close();
}
