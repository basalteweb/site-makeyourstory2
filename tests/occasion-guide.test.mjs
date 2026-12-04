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
    let offset=0;
    for(const paragraph of t.sample.story.split(/\n+/)){
      const found=rendered.indexOf(paragraph,offset);
      assert.ok(found>=offset,slug+' missing '+paragraph);
      offset=found+paragraph.length;
    }
  }
});
test('le dialogue peut proposer une photo puis composer uniquement le texte autorisé',async()=>{
  const result={reply:'Qu’entendiez-vous autour du banc ?',ready:false,photoQuestion:'Avez-vous une photo de ce banc ?',photoSlot:'photo',patch:{message:'Sur notre banc.',story:'On y retourne encore.'}};
  const r=await occasionTurn('billet-doux',{step:'detail',message:'Notre rencontre sur ce banc.'},{},{photo:false},{env,fetchImpl:fake(result)});
  assert.equal(r.photoOffer.slot,'photo');assert.equal(r.next,'detail');
  const final=await occasionTurn('billet-doux',{step:'finale',message:'Composer',eligible:['story']},r.patch,{photo:true},{env,fetchImpl:fake(result)});
  assert.deepEqual(final.patch,{story:'On y retourne encore.'});assert.equal(final.photoOffer,undefined);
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
test('une première scène appelle un texte adressé, une question incarnée et un décor issu du client',async()=>{
  const text='Mon anniversaire en boîte de nuit avec mes amis.';
  const invitation='Pour mon anniversaire, j’ai envie de vous retrouver au milieu de la piste. Je vous garde une danse.';
  const result={sceneQuote:'en boîte de nuit',reply:'Quel morceau aimeriez-vous entendre avec vos amis ?',ready:true,
    direction:{scene:'danse',light:'velours',inspiration:'en boîte de nuit'},patch:{message:invitation}};
  const attempts=[{...result,reply:'Que voulez-vous ajouter ?',patch:{}},result];
  const r=await occasionTurn('confettis',{step:'opening',message:text},{},{},{env,fetchImpl:(...args)=>fake(attempts.shift(),body=>{
    assert.match(body.instructions,/petits paragraphes/);
    assert.ok(body.text.format.schema.properties.direction);
  })(...args)});
  assert.equal(attempts.length,0);assert.equal(r.patch.message,invitation);
  assert.equal(r.patch.artScene,'danse');assert.equal(r.next,'detail');assert.equal(r.reply,result.reply);
});
test('les premières scènes de toutes les collections gardent le dialogue ouvert',async()=>{
  for(const [slug,scene,question] of [
    ['eternite','au bord du lac','Qu’aimiez-vous faire ensemble au bord du lac ?'],
    ['billet-doux','à la gare','Quel mot aimeriez-vous lui dire aujourd’hui à la gare ?'],
    ['premiers-jours','sa petite main','Que vous rappelle sa petite main ?'],
    ['a-table','chez Mamie','Quel plat vous rappelle les dimanches chez Mamie ?']
  ]){
    const fakeReply={reply:question,ready:true,sceneQuote:scene,patch:{story:'Je pense à vous.'}};
    const r=await occasionTurn(slug,{step:'opening',message:scene},{},{},{env,fetchImpl:fake(fakeReply)});
    assert.equal(r.next,'detail');assert.equal(r.reply,question);
  }
  const done=await occasionTurn('confettis',{step:'opening',message:'Je souhaite un joyeux anniversaire à ma sœur. Compose ma carte.'},{},{},{env,fetchImpl:fake({ready:false,patch:{message:'Joyeux anniversaire, ma sœur !'}})});
  assert.equal(done.next,'review');
});
test('le guide quitte le commentaire de rédaction pour écrire et demander le détail vécu',async()=>{
  const text='Mon père me lisait le même album tous les soirs. Je voudrais glisser un souvenir de ces lectures pour notre faire-part.';
  const story='Ce livre, je le connaissais par cœur. Ce que j’avais envie de réentendre, c’était mon père qui le lisait.';
  const question='Est-ce qu’une phrase de cet album vous revient encore ?';
  const attempts=[
    {reply:'Très beau point de départ. Quel lien voulez-vous faire apparaître entre ce livre et votre enfant ?',patch:{story:'Dans ce faire-part, j’aimerais glisser un souvenir de ces lectures.'}},
    {reply:question,ready:false,patch:{story}}
  ];
  const result=await occasionTurn('premiers-jours',{step:'detail',message:text},{},{},{env,fetchImpl:(...args)=>fake(attempts.shift(),b=>{
    if(!attempts.length){assert.match(b.input,/relance sonne comme/);assert.match(b.input,/raconte le souvenir lui-même/);}
  })(...args)});
  assert.equal(attempts.length,0);assert.equal(result.reply,question);assert.equal(result.patch.story,story);
});
test('les souhaits naturels dans le récit et les questions concrètes restent possibles',async()=>{
  const story='Je veux glisser ma main dans la tienne quand nous sortirons.';const reply='Où aimeriez-vous retrouver vos proches ensuite ?';
  let calls=0;
  const r=await occasionTurn('eternite',{step:'detail',message:'Je veux lui prendre la main.'},{},{},{env,fetchImpl:(...args)=>{calls++;return fake({reply,ready:false,patch:{story}})(...args);}});
  assert.equal(calls,1);assert.equal(r.patch.story,story);assert.equal(r.reply,reply);
});

test('un prénom absent est omis dans le titre, le message et le chapitre après une nouvelle rédaction',async()=>{
  const text='Je fête mes trente ans en boîte de nuit avec mes amis. Ma sœur et moi avons appris à danser ensemble dans la cuisine.';
  const copy={title:'Trente ans sur la piste',message:'Pour mes trente ans, je vous garde une danse.',story:'Avec ma sœur, nos premiers pas de danse se sont faits dans la cuisine.'};
  for(const field of ['title','message','story']){
    const bad={...copy,[field]:copy[field]+' [Prénom]'};
    const outputs=[bad,copy];
    let calls=0;
    const fetchImpl=(...args)=>fake({reply:'Quelle chanson lanciez-vous dans la cuisine ?',ready:false,patch:outputs[calls++]},body=>{
      if(calls===2){
        const prompt=JSON.parse(body.input);
        assert.equal(prompt.propositionARevoir.patch[field],bad[field]);
        assert.ok(prompt.pointsAReprendre.length);
      }
    })(...args);
    const turn=await occasionTurn('confettis',{step:'detail',message:text},{},{},{env,fetchImpl});
    assert.equal(calls,2,field+' doit déclencher une nouvelle proposition');
    for(const key of Object.keys(copy))assert.equal(turn.patch[key],copy[key]);
    assert.doesNotMatch(renderOccasion('confettis',turn.patch),/\[\s*pr[ée]nom\s*\]/iu);
  }
});

test('le guide suit le souvenir de danse au lieu de redistribuer les places des proches sur la carte',async()=>{
  const text='Je fête mes trente ans en boîte de nuit au club Orion avec mes amis. Ma sœur vient aussi, c’est elle qui m’a appris à danser.';
  const casting='Qui aimeriez-vous faire apparaître aux premiers rangs de la carte, vos amis seuls ou aussi votre sœur ?';
  const song='Sur quel morceau votre sœur vous apprenait-elle à danser ?';
  const patch={message:'Ma sœur m’a appris à danser. Pour mes trente ans, retrouvez-moi sur la piste !'};
  for(const retry of [song,casting]){
    let attempts=0;
    const fetchImpl=(...args)=>fake({reply:attempts++?retry:casting,sceneQuote:'au club Orion',ready:false,patch},body=>{
      if(attempts===2)assert.match(JSON.parse(body.input).pointsAReprendre.join(' '),/morceau/);
    })(...args);
    const turn=await occasionTurn('confettis',{step:'opening',message:text},{},{},{env,fetchImpl});
    assert.equal(attempts,2);
    assert.equal(turn.patch.message,patch.message);
    assert.equal(turn.next,'detail');
    assert.match(turn.reply,/morceau/i);
    assert.doesNotMatch(turn.reply,/faire apparaître|premiers rangs|qui aimeriez-vous/i);
    if(retry===song)assert.equal(turn.reply,song);
  }
});
