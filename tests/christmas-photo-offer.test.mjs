import test from 'node:test';
import assert from 'node:assert/strict';
import { storyTurn, storyTurnInput } from '../server/story-dialogue.mjs';
import { christmasSceneQuestion, declinesChristmasPhoto } from '../server/christmas-photo-offer.mjs';

const scene='Nous avons fait le sapin avec nos enfants, Liam et Charlie.';
const draft={message:'À tous ceux qui nous manquent.',familyStory:scene};
const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
const noCall=async()=>assert.fail('Une demande ou un refus de photo ne doit pas faire appel au modèle.');
const respond=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({
  patch:{familyStory:'Le sapin a poussé entre les petites mains de Liam et Charlie.'},
  next:'decor',reply:'Avez-vous un autre souvenir à partager ?',photoQuestion:'Avez-vous une photo de votre sapin ?'
})}]}]})});
const send=(raw,state=draft,media={},fetchImpl=noCall)=>storyTurn(storyTurnInput(raw,state,media),{env,fetchImpl});

test('les enfants autour du sapin priment sur une proposition de décor plus vague',async()=>{
  const raw={step:'family',message:scene};
  const turn=await send(raw,{}, {},respond);
  assert.equal(turn.photoOffer.slot,'photo');
  assert.match(turn.photoOffer.question,/enfants autour du sapin/);
  for(const [options,media] of [[{photoDecisions:['photo']},{}],[{},{photo:true}]])
    assert.equal((await send({...raw,...options},{},media,respond)).photoOffer,undefined);
  for(const text of ['Le sapin attend les enfants, qui seront là demain.','J’ai fait le sapin sans les enfants.','Le sapin est pour mes enfants.']){
    assert.equal(christmasSceneQuestion(text,'','Ce sapin ?'),'Ce sapin ?');
  }
});

test('un refus ne devient pas un souvenir, et le client peut revenir sur le même emplacement',async()=>{
  for(const message of ['Je n’ai pas de photo.','Je ne veux pas mettre de photos.','Sans image.']){
    assert.equal(declinesChristmasPhoto(message),true,message);
    const turn=await send({step:'decor',message,photoDecisions:['photo']});
    assert.deepEqual(turn.patch,{});
    assert.equal(turn.photoAction,'dismiss');
    assert.equal(turn.photoOffer,undefined);
  }
  const raw={step:'decor',message:'Finalement, je veux ajouter une photo.',photoDecisions:['photo']};
  const again=await send(raw);
  assert.equal(again.photoOffer.explicit,true);
  assert.equal(again.photoOffer.slot,'photo');
  assert.match(again.photoOffer.question,/enfants autour du sapin/);
  const correction=await send({...raw,message:'Plutôt le sapin seul, sans les enfants.'});
  assert.equal(correction.photoOffer.slot,'photo');
  assert.match(correction.photoOffer.question,/sapin seul/);
  assert.deepEqual(correction.patch,{});
});

test('remplacer une photo ouvre un emplacement occupé uniquement à la demande du client',async()=>{
  const raw={step:'review',message:'Je veux remplacer la deuxième photo.',photoDecisions:['photo','venue_photo']};
  const full={photo:true,secondPhoto:true};
  const turn=await send(raw,draft,full);
  assert.equal(turn.photoOffer?.replace,true);
  assert.equal(turn.photoOffer?.slot,'venue_photo');
  assert.equal((await send({...raw,message:'Je veux ajouter une photo.'},draft,full)).photoOffer,undefined);
});
