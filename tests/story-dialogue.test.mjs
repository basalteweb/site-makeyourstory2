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
 for(const message of ['plutôt festif','je ne sais pas','Proposez-moi un message festif.']){
  const result=await storyTurn(storyTurnInput({step:'opening',message},{}),{env,fetchImpl});
  assert.ok(result.patch.message);
  assert.equal(result.next,'family');
  assert.match(result.reply,/Qu’avez-vous envie de glisser/);
  assert.doesNotMatch(result.reply,/quel mot|quelle ambiance/i);
 }
});

test('une scène seulement répétée est retravaillée avant la prochaine question',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
 const source='On a posé notre vieille étoile dans la boîte à biscuits.';
 const prose='Cette année, notre vieille étoile a trouvé un drôle d’écrin. Une boîte à biscuits, et tout Noël tient dedans.';
 const question='Et cette boîte à biscuits, de qui vous vient-elle ?';
 let calls=0;
 const turn=await storyTurn(storyTurnInput({step:'family',message:source},{audience:'mes amis'}),{env,fetchImpl:async(_url,req)=>{
   const body=JSON.parse(req.body);
   if(calls)assert.match(body.instructions,/Reprends la rédaction/);
   const result={patch:{familyStory:calls++?prose:source},reply:question,next:'family'};
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})};
 }});
 assert.equal(calls,2);
 assert.equal(turn.patch.familyStory,prose);
 assert.equal(turn.reply,question);
 assert.equal(turn.needsDetail,true);
 const again=await storyTurn(storyTurnInput({step:'family',message:'Elle vient de ma tante.',history:[{role:'assistant',text:question,needsDetail:true}]},turn.patch),{env,fetchImpl:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{familyStory:prose+' C’est ma tante qui nous a donné la boîte.'},reply:question,next:'family'})}]}]})})});
 assert.equal(again.next,'decor');
 assert.notEqual(again.reply,question);
 assert.match(again.patch.familyStory,/tante/);
});

test('un souvenir confirmé nourrit une ouverture vide et des chapitres lisibles en paragraphes',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
 const scene='Ce Noël, nous irons chercher notre étoile dans la boîte à biscuits.';
 const raw={step:'finale',message:'Composer la carte',eligible:['message','familyHeading','familyStory','decorHeading','ending']};
 const story='Cette année, l’étoile nous attend dans sa boîte à biscuits.\n\n'+('Nous la gardons pour notre sapin. '.repeat(19));
 const answer={patch:{message:'Nous vous envoyons une étoile de notre sapin.',familyHeading:'La boîte à biscuits',familyStory:story,ending:'De notre sapin au vôtre, joyeux Noël !'}};
 const result=await storyTurn(storyTurnInput(raw,{familyStory:scene}),{env,fetchImpl:async(_url,req)=>{
   const body=JSON.parse(req.body);
   assert.ok(body.max_output_tokens>=1800);
   assert.match(body.instructions,/deux courts paragraphes/);
   assert.deepEqual(body.text.format.schema.properties.patch.required,['message','familyHeading','familyStory','ending']);
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]})};
 }});
 assert.match(result.patch.message,/envoyons/);
 assert.match(result.patch.familyStory,/\n\n/);
 assert.ok(result.patch.familyStory.length<=600);
 assert.match(result.patch.familyStory,/\.$/);
 assert.match(result.patch.ending,/sapin/);
 assert.equal(result.patch.decorStory,undefined);
});
test('une suggestion courte lance une seule relance concrète, sans appel ni texte générique',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const fetchImpl=async()=>assert.fail('Un choix de thème ne doit pas appeler le modèle');
 for(const [step,message,detail,next] of [
   ['family','Le sapin en famille',/rend votre sapin unique cette année/,'decor'],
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
test('choisir pour mes amis précise le destinataire, pas le contenu du message',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const noCall=async()=>assert.fail('Choisir un destinataire ne doit pas appeler le modèle');
 const answer=await storyTurn(storyTurnInput({step:'opening',message:'Pour mes amis.'},{}),{env,fetchImpl:noCall});
 assert.equal(answer.next,'family');
 assert.deepEqual(answer.patch,{audience:'mes amis'});
 assert.match(answer.reply,/Qu’aimeriez-vous leur souhaiter/);
 assert.doesNotMatch(answer.reply,/message est prêt/);
 const personal=await storyTurn(storyTurnInput({step:'opening',message:'C’est pour ma grand-mère.'},{}),{env,fetchImpl:noCall});
 assert.equal(personal.next,'family');
 assert.deepEqual(personal.patch,{});
 assert.match(personal.reply,/souvenir/);
 const skip=await storyTurn(storyTurnInput({step:'family',message:'Passer'},answer.patch),{env,fetchImpl:noCall});
 assert.match(skip.patch.message,/fêtes les amis/);
 assert.equal(skip.next,'decor');
 const details=await storyTurn(storyTurnInput({step:'family',message:'On a raté le dernier métro tous ensemble.'},answer.patch),{env,fetchImpl:async(_url,options)=>{
   assert.equal(JSON.parse(JSON.parse(options.body).input).current.audience,'mes amis');
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{message:'À tous mes amis, vivement nos prochaines soirées ensemble !',familyStory:'On a raté le dernier métro tous ensemble.'}})}]}]})};
 }});
 assert.match(details.patch.message,/amis/);
 assert.match(details.patch.familyStory,/dernier métro/);
});
test('avant Noël, un plan ne devient pas un souvenir ; un vrai souvenir reste racontable',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const question=await storyTurn(storyTurnInput({step:'family',message:'On prépare le réveillon'},{}),{env,fetchImpl:async()=>assert.fail('Pas d’appel pour une relance')});
 assert.equal(question.next,'family');
 assert.match(question.reply,/hâte de retrouver à table/);
 assert.deepEqual(question.patch,{});
 const plan='On va partager le dessert de Mamie au réveillon.';
 const fetchWith=(story)=>async(_url,options)=>{
   assert.match(JSON.parse(options.body).instructions,/un fait déjà vécu reste au passé seulement si le client l’indique/);
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{familyStory:story,familyHeading:'Le dessert de Mamie'}})}]}]})};
 };
 const wrong=await storyTurn(storyTurnInput({step:'family',message:plan},{}),{env,fetchImpl:fetchWith('On a partagé le dessert de Mamie au réveillon.')});
 assert.deepEqual(wrong.patch,{familyStory:plan});
 const better='Au réveillon, on gardera une petite place pour le dessert de Mamie. Vivement qu’on se passe les parts !';
 const right=await storyTurn(storyTurnInput({step:'family',message:plan},{}),{env,fetchImpl:fetchWith(better)});
 assert.equal(right.patch.familyStory,better);
 const memory='On a partagé le dessert de Mamie l’an dernier.';
 const after=await storyTurn(storyTurnInput({step:'family',message:memory},{}),{env,fetchImpl:fetchWith(memory)});
 assert.equal(after.patch.familyStory,memory);
});
test('le mot des lutins vise les lecteurs, pas les enfants de l’auteur',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const fetchImpl=async()=>assert.fail('Un mot standard ne doit pas transmettre les détails de la famille');
 const state={familyStory:'Nous avons décoré le sapin avec Clara et Léo, nos enfants.',audience:'ma famille'};
 const result=await storyTurn(storyTurnInput({step:'letters',message:'Oui un mot des lutins à destination des enfants'},state),{env,fetchImpl});
 assert.match(result.patch.elvesNote,/Psst, les enfants ! Ici les lutins/);
 assert.match(result.patch.elvesNote,/on plaide non coupables/);
 assert.doesNotMatch(result.patch.elvesNote,/Clara|Léo|vos deux enfants|ont entendu parler/);
 assert.equal((await storyTurn(storyTurnInput({step:'letters',message:'Pas de lutins'},state),{env,fetchImpl})).patch.elvesNote,undefined);
});
test('la composition finale reçoit ensemble les deux détails mais ne touche pas au courrier ni à la signature',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const current={title:'Joyeuses fêtes',message:'Bonnes fêtes !',familyStory:'Nous allons garder l’étoile pour Mamie.',decorStory:'Nous avons vu les lumières sur la place.',signature:'Texte manuel',elvesNote:'Lettre à ne pas envoyer au modèle'};
 const fetchImpl=async(_,req)=>{
   const body=JSON.parse(req.body);
   assert.match(body.instructions,/relie les détails validés à un fil rouge/);
   assert.match(body.input,/étoile pour Mamie/);
   assert.match(body.input,/lumières sur la place/);
   assert.doesNotMatch(body.input,/Texte manuel|ne pas envoyer/);
   assert.deepEqual(body.text.format.schema.properties.patch.required,['title','message','familyStory']);
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{title:'D’une étoile à l’autre',message:'Entre les lumières de la place et l’étoile qu’on garde pour Mamie, décembre nous rapproche.',familyStory:'Nous avons posé l’étoile.',elvesNote:'Modification interdite'}})}]}]})};
 };
 const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['title','message','familyStory','elvesNote','signature']},current),{env,fetchImpl});
 assert.equal(result.patch.title,'D’une étoile à l’autre');
 assert.match(result.patch.message,/décembre nous rapproche/);
 assert.equal(result.patch.familyStory,undefined);
 assert.equal(result.patch.elvesNote,undefined);
});
test('la direction choisit un monde, un placement de photo et un rythme sans demander d’image à OpenAI',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test-model'};
 const state={message:'Vivement nos prochaines sorties.',decorStory:'Nous avons vu les illuminations.',photoUrl:'/privé/image.webp'};
 const choice={artWorld:'lumieres',artLayout:'album',artPace:'intime',artOrder:'lumieres'};
 const fetchImpl=async(_,req)=>{
   const body=JSON.parse(req.body);
   assert.doesNotMatch(body.input,/privé|image.webp/);
   assert.match(body.input,/"photo":true/);
   assert.deepEqual(body.text.format.schema.properties.direction.properties.artWorld.enum,['reveillon','lumieres','atelier']);
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{},direction:choice})}]}]})};
 };
 const raw={step:'finale',message:'Composer la carte',eligible:[]};
 const result=await storyTurn(storyTurnInput(raw,state,{photo:true}),{env,fetchImpl});
 assert.deepEqual(result.patch,choice);
 const fallback=await storyTurn(storyTurnInput(raw,state),{env,fetchImpl:async()=>{throw new Error('test réseau');}});
 assert.deepEqual(fallback.patch,{artWorld:'lumieres',artLayout:'illustration',artPace:'intime',artOrder:'souvenirs'});
});

test('le guide pose une question liée aux mots du client et limite la relance à un tour', async()=>{
  const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
  const ask=(data,answer)=>storyTurn(storyTurnInput(data,{audience:'mes amis'}),{
    env,fetchImpl:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]})})
  });
  const reply='Quel clin d’œil ferait sourire vos amis ?';
  const vague={reply,next:'family',patch:{}};
  const turn=await ask({step:'family',message:'Un petit truc entre nous'},vague);
  assert.equal(turn.next,'family');
  assert.deepEqual(turn.patch,{});
  assert.ok(turn.reply.includes(reply));
  const history=[{role:'assistant',text:turn.reply}];
  const repeated=await ask({step:'family',message:'Une blague entre nous',history},vague);
  assert.equal(repeated.next,'decor');
  assert.equal(repeated.patch.familyStory,undefined);
  const personal='Voulez-vous ajouter un mot sur votre vieille radio ?';
  const concrete=await ask({step:'family',message:'On gardera notre vieille radio.',history},
    {reply:personal,next:'decor',patch:{familyStory:'On gardera notre vieille radio.'}});
  assert.ok(concrete.reply.includes(personal));
  assert.equal(concrete.next,'decor');
});

test('propose la photo liée au chapitre et tient compte des images déjà enregistrées',async()=>{
  const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
  const photoQuestion='Avez-vous une photo de l’étoile de Mamie ?';
  const fetchImpl=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({
    reply:'Souhaitez-vous un mot des lutins ?',next:'letters',patch:{decorStory:'Mamie garde notre étoile.'},photoQuestion
  })}]}]})});
  for(const present of [false,true]){
    const data=storyTurnInput({step:'decor',message:'Mamie garde notre étoile.'},{},{photo:true,secondPhoto:present});
    const result=await storyTurn(data,{env,fetchImpl});
    assert.deepEqual(result.photoOffer,present?undefined:{slot:'venue_photo',question:photoQuestion});
  }
});

test('une scène du sapin reste rédigée pendant la question facultative sur le premier Noël',async()=>{
  const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
  const ask=(raw,state,proposal)=>storyTurn(storyTurnInput(raw,state),{env,fetchImpl:async(_url,options)=>{
    const instructions=JSON.parse(options.body).instructions;
    assert.match(instructions,/une image affectueuse/);
    assert.match(instructions,/Ne transforme jamais un âge en jalon/);
    return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(proposal)}]}]})};
  }});
  const message='Nous avons fait le sapin avec nos enfants Liam, six ans, et Charlie, un an.';
  const safe='Cette année, nos deux petits lutins s’appellent Liam et Charlie. Faire le sapin avec eux, c’était déjà un peu Noël.';
  const dubious='C’est le premier Noël de Charlie.';
  const first=await ask({step:'family',message},{audience:'mes amis'},
    {patch:{familyStory:safe,familyHeading:'Nos deux lutins'},reply:'Est-ce le premier Noël de Charlie ?',next:'family'});
  assert.equal(first.next,'family');assert.equal(first.needsDetail,true);assert.equal(first.patch.familyStory,safe);
  const history=[{role:'user',text:message},{role:'assistant',text:first.reply}];
  const no=await ask({step:'family',message:'Non, c’est son deuxième.',history},first.patch,
    {patch:{familyStory:dubious},reply:'Puis-je préciser son premier Noël ?',next:'family'});
  assert.equal(no.next,'decor');assert.equal(no.patch.familyStory,undefined);
  const yes=await ask({step:'family',message:'Oui, tout à fait.',history},first.patch,
    {patch:{familyStory:dubious},next:'decor'});
  assert.equal(yes.patch.familyStory,dubious);
  const final=await ask({step:'finale',message:'Composer la carte',eligible:['familyStory'],history},first.patch,
    {patch:{familyStory:dubious}});
  assert.equal(final.patch.familyStory,undefined);
});

test('refuser un dernier détail termine le dialogue sans altérer la carte et sans solliciter le modèle',async()=>{
 const state={audience:'mes amis',familyStory:'Nous avons décoré le sapin ensemble.'};
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
 const ask=(message,question,step='decor')=>storyTurn(storyTurnInput({step,message,history:[{role:'assistant',text:question,needsDetail:true}]},state),{env,fetchImpl:async()=>assert.fail('Pas de rédaction pour une décision de dialogue')});
 for(const message of ['Non','Non merci','Rien d’autre','Je vous l’ai déjà dit','J’ai déjà répondu.']){
  const answer=await ask(message,'Voulez-vous ajouter un dernier détail ?');
  assert.equal(answer.next,'review');
  assert.equal(answer.complete,true);
  assert.deepEqual(answer.patch,{});
  assert.doesNotMatch(answer.reply,/[?]|lutins|courrier/i);
 }
 const confused=await ask('Je comprends pas la question','Quel détail précis caractérise votre sapin ?');
 assert.equal(confused.complete,true);
 assert.deepEqual(confused.patch,{});
 const fact=await ask('Non','Est-ce le premier Noël de Lucie ?','family');
 assert.equal(fact.next,'decor');
 assert.equal(fact.complete,undefined);
 assert.deepEqual(fact.patch,{});
 const refusedPhoto=await ask('Non','Avez-vous une photo de votre sapin ?','family');
 assert.equal(refusedPhoto.complete,undefined);
 assert.equal(refusedPhoto.photoOffer,undefined);
});

test('pour des adultes la scène se termine avec une photo pertinente plutôt qu’une proposition de courrier enfantin',async()=>{
 const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'};
 const patch={decorStory:'Notre sapin n’est plus seulement à nous. Il est plein des étoiles que vous nous avez offertes.'};
 const answer={patch,next:'letters',reply:'Voulez-vous un mot des lutins pour les enfants ?',photoQuestion:null};
 const msg='Nous avons décoré notre sapin avec les étoiles que vous nous avez offertes.';
 const fetchImpl=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]})});
 for(const [history,media,offer] of [[[],{},true],[[],{secondPhoto:true},false],[[{role:'user',text:'Je n’ai pas de photo.'}],{},false]]){
  const turn=await storyTurn(storyTurnInput({step:'decor',message:msg,history},{audience:'mes amis'},media),{env,fetchImpl});
  assert.equal(turn.next,'review');assert.deepEqual(turn.patch,patch);
  assert.doesNotMatch(turn.reply,/lutins|courrier|enfants/i);
  if(offer){assert.equal(turn.photoOffer.slot,'venue_photo');assert.match(turn.photoOffer.question,/sapin/);}
  else assert.equal(turn.photoOffer,undefined);
 }
 const requested=await storyTurn(storyTurnInput({step:'decor',message:'Quelle photo voulez-vous ?'},patch,{photo:true}),{env,fetchImpl:async()=>assert.fail('La question sur la photo ne doit pas devenir un souvenir')});
 assert.equal(requested.photoOffer.slot,'venue_photo');assert.match(requested.photoOffer.question,/sapin/);assert.deepEqual(requested.patch,{});
});
