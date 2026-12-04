import test from 'node:test';
import assert from 'node:assert/strict';
import {occasionTurn,photoDirection} from '../server/occasion-guide.mjs';
import {occasions,renderOccasion} from '../server/occasion-designs.mjs';
import {renderStudioVitrine} from '../server/public-studio.mjs';
const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
const fake=(result,inspect=()=>{})=>async(_,r)=>{
  const body=JSON.parse(r.body);
  assert.equal(body.store,false);inspect(body);
  return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})};
};
test('les occasions se découvrent depuis l’accueil et échappent le contenu de la carte',()=>{
  const home=renderStudioVitrine('index.html');
  for(const [slug,t] of Object.entries(occasions)){
    assert.ok(home.includes('/creer/modeles/'+slug));
    const rendered=renderOccasion(slug,{...t.sample,title:'<script>'});
    assert.ok(rendered.includes('&lt;script&gt;'));
    assert.ok(rendered.includes(t.sample.story));
  }
});
test('le dialogue peut proposer une photo puis composer uniquement le texte autorisé',async()=>{
  const result={reply:'Que voulez-vous ajouter ?',ready:true,photoQuestion:'Avez-vous une photo de ce banc ?',photoSlot:'photo',patch:{message:'Sur notre banc.',story:'On y retourne encore.'}};
  const r=await occasionTurn('billet-doux',{step:'opening',message:'Notre rencontre sur ce banc.'},{},{photo:false},{env,fetchImpl:fake(result)});
  assert.equal(r.photoOffer.slot,'photo');assert.equal(r.next,'review');
  const final=await occasionTurn('billet-doux',{step:'finale',message:'Composer',eligible:['story']},r.patch,{photo:true},{env,fetchImpl:fake(result)});
  assert.deepEqual(final.patch,{story:'On y retourne encore.'});
});
test('direction artistique reçoit une image et un contexte limité',async()=>{
  const r=await photoDirection(Buffer.from('test'),{occasion:'billet-doux'},{env,fetchImpl:fake({caption:'Le banc au bord du chemin.',placement:'chapitre'},b=>assert.equal(b.input[0].content[1].type,'input_image'))});
  assert.equal(r.placement,'chapitre');
});

test('une invitation résumée au créateur est réécrite pour ses destinataires',async()=>{
  const results=[
    {reply:'Voilà.',ready:true,patch:{story:'Vous avez envie d’une fête chic pour Marie.',date:'2025-12-13'}},
    {reply:'Quelle année souhaitez-vous indiquer ?',ready:false,patch:{message:'On fête les trente ans de Marie. Vous venez ?',program:'13 décembre à 17 h',location:'Chez Antoine'}}
  ];
  let count=0;
  const fetchImpl=async(...args)=>fake(results[count++],body=>{
    if(count===2)assert.match(body.input,/Année ou date non confirmée/);
  })(...args);
  const r=await occasionTurn('confettis',{step:'detail',message:'Marie aura 30 ans, le 13 décembre à 17 h chez Antoine.'},{},{},{env,fetchImpl});
  assert.equal(count,2);assert.equal(r.patch.date,undefined);assert.equal(r.patch.story,undefined);
  assert.match(r.patch.message,/Vous venez/);assert.equal(r.patch.program,'13 décembre à 17 h');
});
test('date civile confirmée en toutes lettres, aucun millésime inventé même après une relance',async()=>{
  for(const [text,iso,expected] of [
    ['Le 1er août 2027','2027-08-01','2027-08-01'],
    ['Rendez-vous le 13/12/2025','2025-12-13','2025-12-13'],
    ['Rendez-vous le 13 décembre','2025-12-13',undefined],
    ['Le 30 février 2027','2027-02-30',undefined]
  ]){
    const r=await occasionTurn('confettis',{step:'detail',message:text},{},{},{env,fetchImpl:fake({ready:false,patch:{date:iso}})});
    assert.equal(r.patch.date,expected);
  }
});
test('une proposition pour un ancien brouillon peut déplacer une heure sans effacer les faits validés',async()=>{
  const {proposeBirthdayRewrite}=await import('../server/occasion-guide.mjs');
  const current={title:'Fête',message:'Une fête élégante.',story:'Vous avez envie d’une fête chic pour les 30 ans de Marie. Chez Antoine, le 13 décembre 2025 à 17h00.',date:'2025-12-13',location:'Chez Antoine',details:'Stationnement dans la rue.'};
  const proposed={title:'Les 30 ans de Marie',message:'On se retrouve pour fêter Marie ?',story:'',program:'À 17 h',details:'autre',date:'2026-12-13'};
  const patch=await proposeBirthdayRewrite(current,{env,fetchImpl:fake({patch:proposed},b=>{
    assert.deepEqual(b.text.format.schema.properties.patch.required,['title','message','story','program']);
  })});
  assert.deepEqual(patch,{title:proposed.title,message:proposed.message,story:'',program:'À 17 h'});
  assert.match(current.story,/Vous avez envie/);
});
test('réécrire une ancienne invitation conserve un horaire enfoui dans le paragraphe',async()=>{
  const {proposeBirthdayRewrite}=await import('../server/occasion-guide.mjs');
  const current={message:'Vous avez envie de retrouver vos amis à 17h30.'};
  let calls=0;
  const fetchImpl=(...args)=>fake({patch:{message:'Retrouvons-nous entre amis.',program:++calls===1?'':'17 h 30'}},body=>{
    if(calls===2)assert.match(body.input,/horaire de la source a été perdu/);
  })(...args);
  const proposed=await proposeBirthdayRewrite(current,{env,fetchImpl});
  assert.equal(calls,2);assert.equal(proposed.program,'17 h 30');
});
