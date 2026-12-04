import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Stripe from 'stripe';
import {configFrom} from '../server/common.mjs';
import {openDatabase,one} from '../server/db.mjs';
import {templates} from '../server/selfserve-catalogue.mjs';
import {euro} from '../server/ui.mjs';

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
let draft, stripeSession;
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
  for (const [modele,t] of Object.entries(templates)) {
  jar.clear();
  const personal='Recette interne '+randomUUID().slice(0,8);
  const email='noel-'+randomUUID().slice(0,12)+'@example.test';
  draft=(await status(await request('/creer/brouillons',{modele}),303)).headers.get('location');
  assert.match(draft,/^\/creer\/brouillons\/[0-9a-f-]{36}$/);
  await status(await request(draft+'/enregistrer',{title:personal,message:'Carte de vérification',revision:'0'}),303);
  assert.match(await (await status(await request(draft+'/apercu'),200)).text(),new RegExp(personal));
  await status(await request(draft+'/identification',{email}),200);
  const msg=await one(db,"select content from notifications where recipient=$1 and kind='login'",[email]);
  const token=new URL(msg.content.link).hash.slice(1);
  assert.equal((await status(await request('/espace/ouvrir',{token}),303)).headers.get('location'),draft+'/apercu');
  const html=await (await status(await request(draft+'/apercu'),200)).text();
  assert.ok(html.includes(euro(t.amount)), 'Le prix affiché doit correspondre au catalogue.');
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
  assert.equal(session.amount_total,t.amount);
  assert.equal(session.currency,'eur');
  await status(await request(draft+'/annuler',{}),303);
  assert.equal((await stripe.checkout.sessions.retrieve(stripeSession)).status,'expired');
  stripeSession=null;
  assert.match(await (await status(await request(draft+'/apercu'),200)).text(),new RegExp(personal));
  console.log(`STRIPE_TEST_OK : ${t.name} · ${euro(t.amount)} · session expirée, brouillon préservé, aucun débit.`);
  }
} finally {
  if(stripeSession) try { await stripe.checkout.sessions.expire(stripeSession); } catch {}
  await db.close();
}
