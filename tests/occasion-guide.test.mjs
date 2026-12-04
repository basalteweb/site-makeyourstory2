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
