import test from 'node:test';
import assert from 'node:assert/strict';
import {applyOccasionPhotoOffer} from '../server/occasion-photo-offer.mjs';

function run(slug,message,{photos={},raw={},result={},current={}}={}){
  return applyOccasionPhotoOffer(slug,{step:'opening',message,...raw},current,photos,{next:'detail',patch:{},...result}).photoOffer;
}
test('une soirée de Noël entre amis reçoit une proposition concrète au tout premier tour',()=>{
  for(const slug of ['a-table','confettis','eternite','premiers-jours','billet-doux']){
    const offer=run(slug,'On organise une soirée de Noël avec mes amis.');
    assert.equal(offer.slot,'photo');
    assert.match(offer.question,/groupe d’amis/);
  }
  assert.equal(run('joyeuses-fetes','Une soirée de Noël avec mes amis'),undefined);
});
test('les personnes, les objets confiés et les lieux guident le choix',()=>{
  assert.match(run('a-table','On ouvre le carnet de recettes de Paulette.').question,/recette/);
  assert.match(run('billet-doux','Notre premier rendez-vous sur ce banc.').question,/vous deux/);
  assert.match(run('billet-doux','Notre premier rendez-vous sur ce banc.',{photos:{photo:true}}).question,/ce banc/);
  assert.match(run('premiers-jours','Ses doigts serrent mon pouce.').question,/ses doigts/);
  assert.match(run('eternite','Nous fêterons notre mariage au jardin.',{photos:{photo:true}}).question,/ce jardin/);
});
test('le modèle peut reconnaître un détail inédit, y compris au premier tour',()=>{
  const question='Avez-vous une photo de cet origami ?';
  assert.deepEqual(run('a-table','J’ai gardé le petit origami violet.',{result:{photoOffer:{slot:'venue_photo',question}}}),{slot:'venue_photo',question});
  assert.equal(run('a-table','J’ai gardé le petit origami violet.',{result:{photoOffer:{slot:'venue_photo',question:'Avez-vous une photo de la Tour Eiffel ?'}}}),undefined);
});
test('le guide respecte les refus, confirmations et tours de contrôle',()=>{
  const text='On fête Noël entre amis.';
  for(const state of [{photos:{photo:true}},{raw:{photoDecisions:['photo']}},{raw:{step:'finale'}},{raw:{step:'review'}},{result:{next:'review'}},{result:{suppressPhoto:true}},{raw:{history:[{role:'user',text:'Je ne veux pas ajouter de photo.'}]}}]){
    assert.equal(run('a-table',text,state),undefined);
  }
  assert.equal(run('a-table','On fête Noël sans amis.'),undefined);
  assert.equal(run('a-table','Je préfère sans photo, même avec mes amis à Noël.'),undefined);
  assert.equal(run('a-table','On célèbre Noël avec mes amis.',{photos:{photo:true},result:{photoOffer:{slot:'venue_photo',question:'Une photo de vos amis ?'}}}),undefined);
});
test('aucune photo pour une date, un simple destinataire ou un objet encore à fabriquer',()=>{
  for(const text of ['17 h','Pour ma famille','Anniversaire','Le 10/12/2027','Je passe','Je vais dessiner un sapin pour Noël.','Nous attendons un bébé.'])
    assert.equal(run('premiers-jours',text),undefined,text);
  assert.equal(run('billet-doux','Pour ma famille',{result:{photoOffer:{slot:'photo',question:'Avez-vous une photo de votre famille ?'}}}),undefined);
});
test('Soirée de Noël, puis « Nos amis » après un modèle répétitif : photo de groupe au bon moment',async()=>{
  const {occasionTurn}=await import('../server/occasion-guide.mjs');
  const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
  const fetchImpl=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({reply:'À qui voulez-vous envoyer votre invitation ?',patch:{},photoQuestion:null,ready:false})}]}]})});
  const first={step:'opening',message:'Soirée de Noël',history:[]};
  const turn1=await occasionTurn('a-table',first,{}, {},{env,fetchImpl});
  assert.equal(turn1.photoOffer,undefined);
  const history=[{role:'user',text:first.message},{role:'assistant',text:turn1.reply}];
  for(const answer of ['Nos amis','Nous souhaitons inviter nos amis']){
    const turn2=await occasionTurn('a-table',{step:'detail',message:answer,history},turn1.patch,{}, {env,fetchImpl});
    assert.equal(turn2.photoOffer?.slot,'photo',answer);
    assert.match(turn2.photoOffer.question,/groupe d’amis/);
  }
  assert.equal(run('a-table','19 h',{raw:{history}}),undefined);
  assert.equal(run('a-table','25 rue des Fleurs',{raw:{history}}),undefined);
  assert.equal(run('a-table','25 rue du Jardin',{raw:{history}}),undefined);
  assert.equal(run('a-table','Nos amis',{current:{occasionMemory:JSON.stringify({intent:'invitation'})}})?.slot,'photo');
});
test('une scène personnelle inattendue garde les mots de la personne si le modèle oublie l’image',()=>{
  const text='Ma sœur a réparé la vieille moto de notre oncle.';
  const offer=run('confettis',text);
  assert.equal(offer.slot,'venue_photo');
  assert.match(offer.question,/Ma sœur a réparé la vieille moto de notre oncle/);
  assert.equal(run('confettis','Je ne sais pas quoi raconter.'),undefined);
});
test('une nouvelle session se souvient du slot proposé et du refus dans le brouillon',()=>{
  const state={occasionMemory:JSON.stringify({intent:'invitation'})};
  const turn=message=>({step:'detail',message,history:[]});
  const first=applyOccasionPhotoOffer('a-table',turn('Nos amis'),state,{}, {next:'detail'});
  assert.deepEqual(JSON.parse(first.patch.occasionMemory).photoDecisions,['photo']);
  assert.equal(applyOccasionPhotoOffer('a-table',turn('On va fêter Noël avec nos amis.'),first.patch,{}, {next:'detail'}).photoOffer,undefined);
  const refused=applyOccasionPhotoOffer('a-table',turn('Je préfère ne pas mettre de photos.'),first.patch,{}, {next:'detail'});
  assert.deepEqual(JSON.parse(refused.patch.occasionMemory).photoDecisions,['photo','venue_photo']);
  assert.equal(applyOccasionPhotoOffer('a-table',turn('On ressort le carnet de recettes.'),refused.patch,{}, {next:'detail'}).photoOffer,undefined);
});
