import {test} from 'node:test';
import assert from 'node:assert/strict';
import {storyMode,storyTurn,storyTurnInput} from '../server/story-dialogue.mjs';
const demo={MYS_DIALOGUE_TRANSCRIPTION:'demo'};
test('mode démo : deux souvenirs distincts, reprise libre du second sans toucher au premier',async()=>{
  assert.equal(storyMode({}),null);
  const a=await storyTurn(storyTurnInput({step:'opening',message:'On a décoré le sapin avec mamie ; On a accroché les étoiles sur les vitres.'},{}),{env:demo});
  assert.equal(a.patch.familyStory,'On a décoré le sapin avec mamie');
  assert.match(a.patch.decorStory,/étoiles/);
  const b=await storyTurn(storyTurnInput({step:'letters',message:'Corrige le deuxième souvenir : les étoiles étaient au-dessus de la cheminée.'},a.patch),{env:demo});
  assert.deepEqual(b.patch,{decorStory:'les étoiles étaient au-dessus de la cheminée.'});
  assert.equal((await storyTurn(storyTurnInput({step:'letters',message:'Passer'},b.patch),{env:demo})).next,'review');
});
test('service IA : correctif de chapitre limité, sans média, sans stockage, clé côté serveur seulement',async()=>{
 const data=storyTurnInput({step:'decor',message:'Notre étoile était blanche',history:[]},{decorStory:'Une étoile',photoUrl:'/privé/photo.webp',venuePhoto:'private'});
 const result=await storyTurn(data,{env:{MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'synthetic-unit-fixture',MYS_DIALOGUE_MODEL:'test-model'},fetchImpl:async(url,request)=>{
   assert.equal(url,'https://api.openai.com/v1/responses');
   const body=JSON.parse(request.body);
   assert.equal(body.store,false);
   assert.equal(body.text.format.type,'json_schema');
   assert.doesNotMatch(body.input,/photo\.webp|venuePhoto|synthetic-unit-fixture/);
   assert.deepEqual(body.text.format.schema.properties.patch.required,['decorHeading','decorStory']);
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({reply:'Voilà ton étoile.',patch:{decorStory:'Notre étoile blanche',familyStory:'Modification interdite'},next:'letters'})}]}]})};
 }});
 assert.deepEqual(result.patch,{decorStory:'Notre étoile blanche'});
 assert.equal(result.mode,'openai');
});
test('plutôt festif et je ne sais pas donnent un message sans autre question de ton',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'synthetic-unit-fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const fetchImpl=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({reply:'Quel mot ou quelle ambiance festive voudriez-vous ?',patch:{message:null},next:'opening'})}]}]})});
 for(const message of ['plutôt festif','je ne sais pas','Pour ma famille.','Proposez-moi un message festif.']){
  const result=await storyTurn(storyTurnInput({step:'opening',message},{}),{env,fetchImpl});
  assert.ok(result.patch.message);
  assert.equal(result.next,'family');
  assert.match(result.reply,/Votre message est prêt/);
  assert.doesNotMatch(result.reply,/quel mot|quelle ambiance/i);
 }
});
test('une suggestion courte lance une seule relance concrète, sans appel ni texte générique',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const fetchImpl=async()=>assert.fail('Un choix de thème ne doit pas appeler le modèle');
 for(const [step,message,detail,next] of [
   ['family','Le sapin en famille',/Qui s’occupait du sapin/,'decor'],
   ['decor','Évoquez le sapin, sans inventer de détail.',/qu’on remarquerait en premier/,'letters']
 ]){
   const first=await storyTurn(storyTurnInput({step,message},{}),{env,fetchImpl});
   assert.equal(first.next,step);
   assert.match(first.reply,detail);
   assert.deepEqual(first.patch,{});
   assert.equal(first.needsDetail,true);
   const second=await storyTurn(storyTurnInput({step,message:'Je ne sais pas',history:[{role:'assistant',text:first.reply}]},{}),{env,fetchImpl});
   assert.equal(second.next,next);
   assert.deepEqual(second.patch,{});
 }
});
test('un souvenir concret survit à une sortie passe-partout et aux consignes recopiées',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const message='On a fait un tour de grande roue avec ma sœur.';
 const fetchImpl=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{decorStory:'Le sapin, sans autre détail.',decorHeading:'La maison s’illumine'}})}]}]})});
 const a=await storyTurn(storyTurnInput({step:'decor',message},{}),{env,fetchImpl});
 assert.deepEqual(a.patch,{decorStory:message});
 assert.equal(a.next,'letters');
});
