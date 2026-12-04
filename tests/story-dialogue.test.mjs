import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanWinterNotes,storyMode,storyTurn as composeTurn,storyTurnInput} from '../server/story-dialogue.mjs';
const storyTurn=(data,options)=>composeTurn(data,{reviewFidelity:async()=>({}),chooseScene:null,...options});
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
   if(calls){
     const contract=body.text.format.schema.properties.patch;
     assert.deepEqual(contract.required,['familyStory']);
     assert.equal(contract.properties.familyStory.type,'string');
     const material=JSON.parse(body.input);
     assert.equal(material.sourcesConfiees.familyStory,source);
     assert.equal(Object.hasOwn(material,'current'),false);
   }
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
 const story='Cette année, l’étoile nous attend dans sa boîte à biscuits.\n\nToute l’année, il suffit de savoir qu’elle est là. Pour Noël, c’est elle qu’on ira chercher. Notre trésor à nous se contente de fer blanc.';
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
 const data=storyTurnInput({step:'decor',message},{});
 const turn=await storyTurn(data,{env,fetchImpl});
 assert.deepEqual(turn.deferredStory,{field:'decorStory',source:message});
 assert.equal(turn.patch.decorStory,undefined);
 assert.equal(turn.patch.decorHeading,undefined);
 assert.equal(turn.photoOffer.slot,'venue_photo');
 assert.equal(data.message,message);
 assert.deepEqual(data.current,{});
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
   return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{message:'À tous mes amis, vivement nos prochaines soirées ensemble !',familyStory:'Le dernier métro est parti sans nous. En y repensant, c’est le « nous » que je garde.'}})}]}]})};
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
 const preserved=await storyTurn(storyTurnInput({step:'family',message:plan},{}),{env,fetchImpl:fetchWith('On a partagé le dessert de Mamie au réveillon.')});
 assert.deepEqual(preserved.deferredStory,{field:'familyStory',source:plan});
 assert.equal(preserved.patch.familyStory,undefined);assert.equal(preserved.photoOffer,undefined);
 const better='Au réveillon, on gardera une petite place pour le dessert de Mamie. Vivement qu’on se passe les parts !';
 const right=await storyTurn(storyTurnInput({step:'family',message:plan},{}),{env,fetchImpl:fetchWith(better)});
 assert.equal(right.patch.familyStory,better);
 const memory='On a partagé le dessert de Mamie l’an dernier.';
 const afterCopy='L’an dernier, le dessert était de Mamie. Et c’est ensemble qu’on l’a partagé.';
 const after=await storyTurn(storyTurnInput({step:'family',message:memory},{}),{env,fetchImpl:fetchWith(afterCopy)});
 assert.equal(after.patch.familyStory,afterCopy);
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
    {reply:personal,next:'decor',patch:{familyStory:'Notre vieille radio, on la garde pour Noël.'}});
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
  const safe='Cette année, nos deux petits lutins s’appellent Liam et Charlie. Un an pour Charlie, six ans pour Liam. Avec eux, faire le sapin était déjà un peu Noël.';
  const dubious='C’est le premier Noël de Charlie.';
  const first=await ask({step:'family',message},{audience:'mes amis'},
    {patch:{familyStory:safe,familyHeading:'Nos deux lutins'},reply:'Est-ce le premier Noël de Charlie ?',next:'family'});
  assert.equal(first.next,'family');assert.equal(first.needsDetail,true);assert.equal(first.patch.familyStory,safe);
  const history=[{role:'user',text:message},{role:'assistant',text:first.reply}];
  const no=await ask({step:'family',message:'Non, c’est son deuxième.',history},first.patch,
    {patch:{familyStory:dubious},reply:'Puis-je préciser son premier Noël ?',next:'family'});
  assert.equal(no.next,'decor');assert.equal(no.patch.familyStory,undefined);
  const yes=await ask({step:'family',message:'Oui, tout à fait.',history},first.patch,
    {patch:{familyStory:safe+' '+dubious},next:'decor'});
  assert.equal(yes.patch.familyStory,safe+' '+dubious);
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

const treeNote='Cette année, nous avons fait le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an.';
const treeOpening='On vous envoie un petit bout de notre Noël. À vous qui ouvrez ces pages, nous aimerions pouvoir tendre la main.';
const treeChapter='Six ans pour l’un, un an pour l’autre. Le même sapin pour nos deux garçons, mais deux façons de le regarder. Cette année, quand on pensera à Noël, on le reverra à leurs deux hauteurs.';
const otherScene='Sur la place, notre grand-mère reconnaît le carillon dès la première note.';
function christmasModel(proposals,inspect=()=>{}){
  let calls=0;
  return {get calls(){return calls;},env:{MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'test'},fetchImpl:async(_url,req)=>{
    const body=JSON.parse(req.body);
    inspect(JSON.parse(body.input),calls);
    const payload=proposals[Math.min(calls++,proposals.length-1)];
    return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(payload)}]}]})};
  }};
}
test('une phrase brute noyée dans l’ouverture ne devient pas également le chapitre du sapin',async()=>{
  for(const step of ['opening','family']){
    const bad={next:'family',reply:'Quelle décoration compte pour vous ?',patch:{
      message:'À vous qui ouvrez ces pages. '+treeNote+' Rien de plus, et pourtant tout est là.',familyStory:treeNote
    }};
    const good={next:'decor',reply:'Y a-t-il un autre moment que vous aimeriez raconter ?',patch:{message:treeOpening,familyStory:treeChapter,familyHeading:'À deux hauteurs'}};
    const options=christmasModel([bad,good],(input,attempt)=>{
      if(attempt){assert.match(input.pointsAReprendre.join(' '),/brief/);assert.match(input.pointsAReprendre.join(' '),/répète/);}
    });
    const data=storyTurnInput({step,message:treeNote},{decorStory:otherScene});
    const result=await storyTurn(data,options);
    assert.equal(options.calls,2);
    assert.equal(result.patch.message,treeOpening);
    assert.equal(result.patch.familyStory,treeChapter);
    assert.equal(result.patch.decorStory,undefined);
    assert.doesNotMatch(Object.values(result.patch).join(' '),/cette année, nous avons fait le sapin|premier Noël|Liam|Charlie/i);
  }
});
test('la relecture sans historique garde les deux âges, le second souvenir et les champs protégés',async()=>{
  const rich='Les amis, nous pensons à vous au moment de vous écrire.';
  const current={message:rich,familyStory:treeNote,decorStory:otherScene,signature:'Les parents'};
  const raw={step:'finale',message:'Proposez une nouvelle rédaction complète',eligible:['familyStory','familyHeading']};
  const proposed=[
    {patch:{familyStory:'Le sapin était à la mesure de nos deux garçons.',familyHeading:'À deux hauteurs'}},
    {patch:{familyStory:treeChapter,familyHeading:'À deux hauteurs',message:'Changement interdit',decorStory:'Changement interdit'}}
  ];
  const options=christmasModel(proposed,(input,attempt)=>{if(attempt)assert.match(input.pointsAReprendre.join(' '),/âges/);});
  const result=await storyTurn(storyTurnInput(raw,current),options);
  assert.equal(options.calls,2);assert.equal(result.patch.familyStory,treeChapter);
  assert.equal(result.patch.familyHeading,'À deux hauteurs');
  assert.equal(result.patch.message,undefined);assert.equal(result.patch.decorStory,undefined);assert.equal(result.patch.signature,undefined);
});
test('la finale répare les anciens doublons, même si le modèle laisse le chapitre intact au premier essai',async()=>{
  const current={message:'Mes amis ! '+treeNote,familyStory:treeNote,decorStory:otherScene};
  const raw={step:'finale',message:'Composer la carte',eligible:['message','familyStory','ending']};
  const good={patch:{message:treeOpening,familyStory:treeChapter,ending:'De nous tous, un très joyeux Noël à vous.'}};
  const options=christmasModel([{patch:{ending:'De nous tous, joyeux Noël !'}},good]);
  const final=await storyTurn(storyTurnInput(raw,current),options);
  assert.equal(options.calls,2);assert.equal(final.patch.message,treeOpening);assert.equal(final.patch.familyStory,treeChapter);
  assert.equal(final.patch.decorStory,undefined);
});
test('la relecture conserve le vœu, puis diffère un chapitre dont même la réparation ciblée répète ou invente des faits',async()=>{
  const current={message:treeNote,familyStory:treeNote};
  for(const invalid of [
    treeNote,'Nos deux enfants s’appellent René et Ambre. Six ans et un an, réunis pour le sapin.',
    'Six ans pour le grand, un an pour le petit. L’aîné a accroché la première boule.',
    'Six ans pour le grand, un an pour le petit. Une carte comme une page qu’on relit du bout des doigts.'
  ]){
    const options=christmasModel([{patch:{message:treeOpening,familyStory:invalid}}]);
    const raw={step:'finale',message:'Proposez une nouvelle rédaction complète',eligible:['message','familyStory']};
    const result=await storyTurn(storyTurnInput(raw,current),options);
    assert.equal(options.calls,3);assert.equal(current.familyStory,treeNote);
    assert.equal(result.compositionPending,true);assert.equal(result.patch.message,treeOpening);
    assert.deepEqual(result.deferredStory,{field:'familyStory',source:treeNote});
    assert.equal(result.patch.familyStory,undefined);
    assert.doesNotMatch(Object.values(result.patch).join(' '),/s’appellent René|première boule|du bout des doigts/);
  }
});

test('les âges sont conservés dès la première écriture et la finale récupère ceux du dialogue',async()=>{
  for(const step of ['opening','family','finale']){
    const lost={patch:{message:treeOpening,familyStory:'Notre Noël tient entre deux regards posés sur le sapin.'}};
    const correct={patch:{message:treeOpening,familyStory:treeChapter}};
    const options=christmasModel([lost,correct],(input,attempt)=>{if(attempt)assert.match(input.pointsAReprendre.join(' '),/âges/);});
    const raw=step==='finale'?{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:treeNote}]}:{step,message:treeNote};
    const current=step==='finale'?{familyStory:lost.patch.familyStory}:{};
    const result=await storyTurn(storyTurnInput(raw,current),options);
    assert.equal(options.calls,2);assert.equal(result.patch.familyStory,treeChapter);
  }
});
test('un âge corrigé remplace le précédent, les autres enfants gardent le leur, y compris à la finale',async()=>{
  const past={familyStory:treeChapter};
  const source='Petite correction : le plus jeune a deux ans maintenant.';
  const corrected='Six ans pour le grand, deux ans pour le petit. Ensemble devant notre sapin, ils nous donnent une bien jolie idée de Noël.';
  for(const step of ['family','finale']){
    const raw=step==='family'?{step,message:source,history:[{role:'user',text:treeNote}]}:
      {step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:treeNote},{role:'user',text:source}]};
    const options=christmasModel([{patch:{familyStory:treeChapter}},{patch:{familyStory:corrected}}]);
    const result=await storyTurn(storyTurnInput(raw,past),options);
    assert.equal(options.calls,2);assert.equal(result.patch.familyStory,corrected);
  }
});
test('demander de retirer les âges autorise une rédaction sans eux',async()=>{
  const without='Pour nos deux garçons, le sapin est une forêt en miniature. C’est autour de cet arbre que commence notre Noël.';
  const options=christmasModel([{patch:{familyStory:treeChapter}},{patch:{familyStory:without}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:'Finalement, ne mentionnez pas leurs âges.',history:[{role:'user',text:treeNote}]},{familyStory:treeChapter}),options);
  assert.equal(options.calls,2);assert.equal(result.patch.familyStory,without);
});
test('une nouvelle précision nominative remplace l’âge de cet enfant uniquement',async()=>{
  const past={familyStory:'Nos enfants autour du sapin. Lucie a six ans, Oscar a un an.'};
  const text='Oscar a deux ans.';
  const corrected='Notre sapin a deux tailles cette année. Six ans pour Lucie, deux ans pour Oscar.';
  const options=christmasModel([{patch:{familyStory:corrected}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:text},past),options);
  assert.equal(options.calls,1);assert.equal(result.patch.familyStory,corrected);
});

test('la finale sépare réellement le vœu, le souvenir parental et la chute dans la réponse observée',async()=>{
  const wish='À vous, mes amis, je souhaite des fêtes qui laissent le temps s’étirer et les retrouvailles durer encore un peu.';
  const mixed='Dans la maison, le sapin a pris place au milieu de nous, avec nos deux fils autour : l’un a 6 ans, l’autre 1 an. '+wish;
  const abstract='Le sapin a trouvé sa place au milieu de nous, et ce geste en famille dit déjà Noël. Avec nos deux fils autour, l’un de 6 ans, l’autre de 1 an, il devient plus qu’un arbre : un rendez-vous simple, au milieu de nous, qui annonce la fête sans en faire trop.';
  const parental='Six ans pour notre grand, un an pour son petit frère. Si nous pouvions garder une décoration pour les Noëls à venir, ce serait celle-là : nos garçons à cet âge précis, autour du sapin avec nous.';
  const ending='Les amis, on vous embrasse bien fort.';
  const bad={patch:{message:mixed,familyStory:abstract,ending:'Un an et six ans autour du sapin. '+ending}};
  const corrected={patch:{message:mixed,familyStory:parental,ending:'Un an et six ans autour du sapin. '+ending}};
  const options=christmasModel([bad,corrected],(input,attempt)=>{
    if(attempt)assert.match(input.pointsAReprendre.join(' '),/symbolise|répète une expression/);
  });
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['message','familyStory','ending']},{audience:'mes amis',familyStory:treeNote}),options);
  assert.equal(options.calls,2);
  assert.equal(result.patch.message,wish);assert.equal(result.patch.familyStory,parental);assert.equal(result.patch.ending,ending);
  assert.doesNotMatch(result.patch.message+' '+result.patch.ending,/sapin|\bans?\b/i);
});

test('la composition garde une dédicace déjà écrite si la nouvelle ouverture est seulement un résumé',async()=>{
  const dedication='Pour les amis qui nous manquent, un peu de tendresse à glisser dans la poche.';
  const summary='Un an pour notre petit et six ans pour notre grand. Le sapin se dresse entre nos deux garçons.';
  const options=christmasModel([{patch:{message:summary,familyStory:treeChapter}}]);
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['message','familyStory']},{message:dedication,familyStory:treeNote}),options);
  assert.equal(options.calls,1);assert.equal(result.patch.message,dedication);assert.equal(result.patch.familyStory,treeChapter);
});
test('les choix manuels de l’ouverture restent intacts quand seul le chapitre est rédigé',async()=>{
  const fixed='À six ans, les histoires n’ont pas de fin. À toi cette lettre.';
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['familyStory']},{message:fixed,familyStory:treeNote}),
    christmasModel([{patch:{message:'Tentative de retouche.',familyStory:treeChapter}}]));
  assert.equal(result.patch.message,undefined);assert.equal(result.patch.familyStory,treeChapter);
});
test('les titres et intertitres proposent un angle sans annoncer à nouveau les âges du chapitre',async()=>{
  for(const key of ['title','familyHeading','decorHeading']){
    const options=christmasModel([{patch:{[key]:'Un et six ans à Noël'}},{patch:{[key]:'À leur hauteur'}}],(input,attempt)=>{
      if(attempt)assert.match(input.pointsAReprendre.join(' '),/titre.*âges/);
    });
    const data=storyTurnInput({step:'finale',message:'Composer la carte',eligible:[key]},
      {familyStory:treeChapter,decorStory:otherScene});
    const result=await storyTurn(data,options);
    assert.equal(options.calls,2);assert.equal(result.patch[key],'À leur hauteur');assert.equal(result.patch.familyStory,undefined);
  }
});

test('un souvenir de pâtisserie conserve son vœu et sa relance pendant la réparation ciblée du chapitre',async()=>{
  const source='Nous avons préparé des sablés en forme de lune avec notre fille de huit ans.';
  const wish='Les amis, je vous souhaite un Noël qui se prolonge bien après le dernier soir de décembre.';
  const chapter='À huit ans, notre fille a fait la lune. Une lune en sablé, préparée ensemble. Si je pouvais vous glisser quelque chose dans cette enveloppe, ce serait elle.';
  const question='Et ces lunes, vous les avez faites pour qui ?';
  const wrong={patch:{message:wish,familyHeading:'Nos huit ans de Noël',familyStory:source},reply:question,next:'family'};
  const data=storyTurnInput({step:'family',message:source},{audience:'mes amis'});
  const calls=[];
  const options=christmasModel([wrong,wrong,{patch:{familyStory:chapter,message:'Écrasement interdit'}}],(input,attempt)=>{
    if(attempt)calls.push(input);
  });
  const result=await storyTurn(data,options);
  assert.equal(options.calls,3);
  assert.deepEqual(calls[0].champsAReprendre,['familyHeading','familyStory']);
  assert.deepEqual(calls[1].champsAReprendre,['familyStory']);
  assert.equal(calls[1].sourcesConfiees.familyStory,source);
  assert.match(calls[1].pointsAReprendre.join(' '),/phrase du brief/);
  assert.equal(result.patch.message,wish);assert.equal(result.patch.familyHeading,undefined);
  assert.equal(result.patch.familyStory,chapter);assert.equal(result.reply,question);
});
test('les notes privées rejoignent une scène différée, après rechargement et jusqu’à sa composition',async()=>{
  const source='On a fait un tour de grande roue avec ma sœur.';
  const addition='Elle avait choisi la cabine bleue.';
  const narrative='Tout en haut, il n’y avait que nous deux. De notre tour de grande roue, je garde la couleur choisie par ma sœur : le bleu de notre cabine.';
  const wrong={patch:{decorStory:'La roue évoque un moment simple.'}};
  const state={audience:'mes amis',winterNotes:JSON.stringify({decorStory:source}),message:'Joyeux Noël, les amis !'};
  const raw={step:'decor',message:addition};
  const turn=await storyTurn(storyTurnInput(raw,state),christmasModel([wrong]));
  assert.deepEqual(turn.deferredStory,{field:'decorStory',source:source+'\n'+addition});
  assert.equal(turn.patch.decorStory,undefined);
  const reopened={...state,winterNotes:JSON.stringify({decorStory:turn.deferredStory.source})};
  const model=christmasModel([{patch:{decorStory:narrative}}],input=>{
    assert.equal(input.deferredStories.decorStory,source+'\n'+addition);
    assert.deepEqual(input.eligible,['decorStory']);
  });
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['decorStory']},reopened),model);
  assert.equal(model.calls,1);assert.equal(result.patch.decorStory,narrative);
  assert.equal(result.compositionPending,undefined);
  assert.deepEqual(storyTurnInput({...raw,deferredStories:{}},reopened).deferredStories,{});
  const bounded=cleanWinterNotes(JSON.stringify({familyStory:'🎄'.repeat(2600),decorStory:'  Des lumières  ',unexpected:'élément privé'}));
  assert.equal(Array.from(bounded.familyStory).length,2000);
  assert.equal(bounded.decorStory,'Des lumières');assert.deepEqual(Object.keys(bounded),['familyStory','decorStory']);
});
test('l’échec HTTP du fournisseur ne journalise que son statut, dans la recette isolée',async t=>{
  const log=t.mock.method(console,'info',()=>{});
  const data=storyTurnInput({step:'family',message:'On a partagé les biscuits avec ma sœur.'},{});
  for(const mode of ['production','test']){
    const env={APP_MODE:mode,MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'synthetic-fixture',MYS_DIALOGUE_MODEL:'test',MYS_DIALOGUE_PUBLIC_ENABLED:'true'};
    await assert.rejects(storyTurn(data,{env,fetchImpl:async()=>({ok:false,status:429})}),{status:503});
    assert.equal(log.mock.callCount(),mode==='test'?1:0);
  }
  assert.equal(log.mock.calls[0].arguments[0],'RECETTE_REDACTION_NOEL');
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[1]),{stage:'provider',step:'family',status:429});
});
test('une confirmation privée de premier Noël et un destinataire sont repris après rechargement',async()=>{
  const source='Nous avons pris le bateau avec notre fille pour son premier Noël.';
  const wish='Joyeux Noël, les amis !';
  const narrative='Son premier Noël aura le goût du large. Notre fille était avec nous sur ce bateau.';
  const state={audience:'mes amis',winterNotes:JSON.stringify({decorStory:source})};
  const raw={step:'finale',message:'Composer la carte',eligible:['message','decorStory']};
  const result=await storyTurn(storyTurnInput(raw,state),christmasModel([{patch:{decorStory:narrative}}]));
  assert.equal(result.patch.decorStory,narrative);assert.ok(result.patch.message.startsWith(wish));
  assert.equal(result.compositionPending,undefined);
});
test('un âge manquant au deuxième souvenir ne déclenche pas la réécriture du premier',async()=>{
  const field='decorStory';
  const state={familyStory:otherScene,decorStory:'Notre fils de neuf ans connaît déjà ce morceau de violon.'};
  const raw={step:'finale',message:'Composer la carte',eligible:['familyStory','decorStory']};
  const first={patch:{familyStory:otherScene,decorStory:'Notre garçon connaît le violon de chez nous.'}};
  const revision={patch:{decorStory:'Neuf ans, et déjà ce morceau de violon si familier à notre fils.'}};
  const requests=[];
  const opts=christmasModel([first,revision],(input,attempt)=>{if(attempt)requests.push(input.champsAReprendre);});
  const result=await storyTurn(storyTurnInput(raw,state),opts);
  assert.deepEqual(requests,[[field]]);assert.equal(result.patch.familyStory,otherScene);
  assert.equal(result.patch.decorStory,revision.patch.decorStory);
});
test('le guide garde un long nom d’objet dans une phrase nouvelle et retravaille une proposition source copiée',async()=>{
  for(const name of ['le vieux moule à biscuits en forme de lune de notre grand-mère','la petite boîte à musique en bois de notre grand-mère']){
    const source='À Noël mon frère et moi avons ressorti '+name+'.';
    const story='Cette année, '+name+' est de retour. Mon frère et moi l’avons sorti ensemble. J’aimerais pouvoir vous le glisser dans cette enveloppe.';
    for(const step of ['family','finale']){
      const current={familyStory:story,message:'Nous vous souhaitons de belles fêtes.'};
      const raw=step==='family'?{step,message:source}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:source}]};
      const model=christmasModel([{patch:{familyStory:story}}]);
      const result=await storyTurn(storyTurnInput(raw,current),model);
      assert.equal(model.calls,1);assert.equal(result.patch.familyStory,story);assert.equal(result.compositionPending,undefined);
    }
    const copied='Un mot pour vous. '+source+' Et voilà notre Noël.';
    const model=christmasModel([{patch:{familyStory:copied}},{patch:{familyStory:story}}]);
    const repaired=await storyTurn(storyTurnInput({step:'family',message:source},{}),model);
    assert.equal(model.calls,2);assert.equal(repaired.patch.familyStory,story);
    const exact=await storyTurn(storyTurnInput({step:'family',message:'Gardez ces mots tels quels : '+source},{}),christmasModel([{patch:{familyStory:source}}]));
    assert.equal(exact.patch.familyStory,source);
  }
});
test('la relecture conserve une phrase déjà composée quand il ne reste aucun brief original',async()=>{
  const existing='Notre grand-mère reconnaît le carillon dès la première note. Ce Noël, j’aimerais vous l’envoyer dans une enveloppe.';
  const improved='Notre grand-mère reconnaît le carillon dès la première note. Pour Noël, j’aimerais que vous puissiez l’entendre avec nous.';
  for(const message of ['Composer la carte','Proposez une nouvelle rédaction complète']){
    const current={familyStory:existing,message:'Les amis, je vous embrasse.'};
    const options=christmasModel([{patch:{familyStory:improved}}]);
    const result=await storyTurn(storyTurnInput({step:'finale',message,eligible:['familyStory']},current),options);
    assert.equal(options.calls,1);assert.equal(result.patch.familyStory,improved);
    assert.equal(result.compositionPending,undefined);
  }
});
test('le récit écarte un geste inventé exprimé au pluriel et le commentaire abstrait de la recette',async()=>{
  const invented='À deux hauteurs, leurs gestes n’attrapent pas le même morceau de branches, mais ils occupent le même arbre.';
  const abstract='C’est ce contraste-là qui nous a touchés. En les regardant, j’ai eu l’impression de voir la fête tenir dans cette différence même.';
  const opening='À vous, les amis, nous envoyons nos vœux et toute notre affection.';
  const good='Cette année, six ans pour notre grand et un an pour notre petit. J’aimerais pouvoir accrocher ce Noël à une branche et le ressortir l’an prochain. Parce que l’an prochain, ils auront tous les deux grandi.';
  for(const [flaw,reason] of [[invented,/geste à un enfant/],[abstract,/explique ce que symbolise/]]){
    const diagnostics=[];
    const options=christmasModel([{patch:{message:opening,familyStory:'Nos deux enfants ont six ans et un an. '+flaw}},{patch:{familyStory:good}}],(input,attempt)=>{
      if(attempt)diagnostics.push(...input.pointsAReprendre);
    });
    const output=await storyTurn(storyTurnInput({step:'family',message:treeNote},{audience:'mes amis'}),options);
    assert.equal(options.calls,2);assert.match(diagnostics.join(' '),reason);
    assert.equal(output.patch.familyStory,good);assert.equal(output.patch.message,opening);
  }
  const supplied='Mes enfants ont attrapé les rubans en décorant le sapin.';
  const observed='Les rubans ? Ils les ont attrapés pendant que nous décorions le sapin. Je voudrais vous en nouer un autour de ces quelques mots.';
  const model=christmasModel([{patch:{familyStory:observed}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:supplied},{}),model);
  assert.equal(model.calls,1);assert.equal(result.patch.familyStory,observed);
});
test('une nouvelle attaque devant les trois quarts du brief ne passe ni au premier tour ni à la lecture',async()=>{
  const copied='Cette année, je fais le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an. Je garde ce moment simple, autour de notre arbre, avec eux dans la maison pendant qu’on prépare Noël.';
  for(const step of ['family','finale']){
    const raw=step==='family'?{step,message:treeNote}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:treeNote}]};
    const initial=step==='family'?{}:{familyStory:copied};
    // A null during composition means « leave the saved field as it is ».
    const options=christmasModel([{patch:{familyStory:step==='family'?copied:null}},{patch:{familyStory:treeChapter}}]);
    const result=await storyTurn(storyTurnInput(raw,initial),options);
    assert.equal(options.calls,2);assert.equal(result.patch.familyStory,treeChapter);assert.equal(result.compositionPending,undefined);
    const stuck=await storyTurn(storyTurnInput(raw,initial),christmasModel([{patch:{familyStory:copied}}]));
    assert.equal(stuck.patch.familyStory,undefined);
    if(step==='finale')assert.equal(stuck.compositionPending,true);
    assert.equal(stuck.deferredStory.source,treeNote);
  }
});
test('changer seulement le verbe entre deux longues parties reprises appelle une réécriture',async()=>{
  const source='Pendant les vacances ma tante et moi avons retrouvé la petite boîte à musique en bois de mon enfance.';
  const partial='Pendant les vacances ma tante et moi ressortons la petite boîte à musique en bois de mon enfance.';
  const revised='La petite boîte à musique en bois de mon enfance est de retour. J’ai eu ces vacances avec ma tante pour la retrouver.';
  const options=christmasModel([{patch:{familyStory:partial}},{patch:{familyStory:revised}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:source},{}),options);
  assert.equal(options.calls,2);assert.equal(result.patch.familyStory,revised);
});
test('une nouvelle phrase peut garder le verbe de l’objet si elle lui donne un autre sujet',async()=>{
  const source='À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.';
  const novel='La lune de ma grand-mère, mon frère la connaît aussi bien que moi. Nous avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère. Pour Noël, j’ai envie de vous envoyer cette lune-là.';
  for(const step of ['family','finale']){
    const raw=step==='family'?{step,message:source}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:source}]};
    const options=christmasModel([{patch:{familyStory:novel}}]);
    const result=await storyTurn(storyTurnInput(raw,step==='family'?{}:{familyStory:source}),options);
    assert.equal(options.calls,1);assert.equal(result.patch.familyStory,novel);
  }
});
test('dans un ancien brouillon dupliqué, une proposition factuelle peut survivre au changement de toute la scène',async()=>{
  const old={message:'À vous, les amis. '+treeNote,familyStory:treeNote};
  const revised='Je voudrais pouvoir ranger cette année entre deux décorations. Nos garçons auraient toujours l’âge de ce Noël : le premier a 6 ans et le dernier 1 an. Et nous serions encore juste là, devant le sapin.';
  const options=christmasModel([{patch:{message:treeOpening,familyStory:revised}}]);
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Proposez une nouvelle rédaction complète',eligible:['message','familyStory']},old),options);
  assert.equal(options.calls,1);assert.equal(result.patch.familyStory,revised);
});
test('la voix du parent peut souhaiter garder un souvenir sans imprimer une consigne éditoriale',async()=>{
  const source='Nous sommes retournés voir le bateau bleu de notre père.';
  const good='Ce bleu-là, j’aimerais le garder longtemps. Notre père avait un bateau de cette couleur. Cette année, nous sommes retournés le voir.';
  const leaked='Le bateau bleu de notre père était là. Je garde ce moment de famille que j’ai voulu garder tel qu’il s’est déroulé, sans l’étirer ni le refaire.';
  for(const step of ['family','finale']){
    const current={familyStory:leaked,message:'À vous qui nous lisez, joyeux Noël !'};
    const raw=step==='family'?{step,message:source}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:source}]};
    const diagnostics=[];
    const opts=christmasModel([{patch:{familyStory:leaked}},{patch:{familyStory:good}}],(input,attempt)=>{
      if(attempt)diagnostics.push(...input.pointsAReprendre);
    });
    const output=await storyTurn(storyTurnInput(raw,current),opts);
    assert.equal(opts.calls,2);assert.match(diagnostics.join(' '),/consigne de rédaction/);
    assert.equal(output.patch.familyStory,good);
  }
});
test('des gens dans le souvenir ne donnent pas le nombre des lecteurs',async()=>{
  for(const [count,recipients] of [['quatre','Pour mes 4 amis.'],['douze','C’est pour mes douze collègues.'],['vingt-trois','Les destinataires seront 23.']]){
    const greeting='Joyeuses fêtes à vous '+count+' !';
    const good='Joyeuses fêtes à vous qui ouvrez cette carte !';
    for(const known of [false,true]){
      const raw={step:'finale',message:'Composer la carte',eligible:['message'],history:[{role:'user',text:known?recipients:'Pour mes amis.'},{role:'user',text:'Pour préparer la fête nous étions quatre.'}]};
      const current={familyStory:'La veille, nous avons préparé la fête à quatre.'};
      const options=christmasModel([{patch:{message:greeting}},{patch:{message:good}}]);
      const result=await storyTurn(storyTurnInput(raw,current),options);
      assert.equal(options.calls,known?1:2);assert.equal(result.patch.message,known?greeting:good);
    }
  }
  const words='Nous gardons pour vous deux places à notre table.';
  const opts=christmasModel([{patch:{message:words}}]);
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['message']},{message:words}),opts);
  assert.equal(opts.calls,1);assert.equal(result.patch.message,words);
});
test('le choix de destinataire ne termine pas le récit comme une réplique collée',async()=>{
  const prose='Le vieux moule de notre grand-mère est une lune. Mon frère et moi le retrouvons pour Noël.';
  const current={familyStory:prose,audience:'mes amis'};
  const raw={step:'finale',message:'Composer la carte',eligible:['familyStory']};
  const options=christmasModel([{patch:{familyStory:prose+' Pour mes amis.'}},{patch:{familyStory:prose}}]);
  const result=await storyTurn(storyTurnInput(raw,current),options);
  assert.equal(options.calls,2);assert.equal(result.patch.familyStory,prose);
  const dedication='Pour mes amis, je voudrais une enveloppe assez grande pour une étreinte.';
  const keep=christmasModel([{patch:{message:dedication}}]);
  const greeting=await storyTurn(storyTurnInput({...raw,eligible:['message']},current),keep);
  assert.equal(keep.calls,1);assert.equal(greeting.patch.message,dedication);
});
test('les gestes restent liés au témoignage malgré les incises d’âge et les pronoms',async()=>{
  const source='À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.';
  const baking='Les croissants de lune, chez nous, ont une histoire. Le moule vient de notre grand-mère et mon frère et moi l’avons ressorti.';
  const examples=[
    [treeNote,'Le grand, 6 ans, choisissait les boules comme un chef et le petit, 1 an, tendait déjà les mains vers les branches en riant.',treeChapter],
    [source,'Mon frère l’a pris dans sa main, puis il me l’a tendu sans un mot.',baking],
    [source,'Mon frère et moi avons ouvert le tiroir du buffet.',baking]
  ];
  for(const [note,bad,good] of examples){
    for(const step of ['family','finale']){
      const current={familyStory:bad,message:'À vous, les amis, joyeux Noël !'};
      const raw=step==='family'?{step,message:note}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:note}]};
      const diagnostics=[];
      const opts=christmasModel([{patch:{familyStory:bad}},{patch:{familyStory:good}}],(input,attempt)=>{
        if(attempt)diagnostics.push(...input.pointsAReprendre);
      });
      const result=await storyTurn(storyTurnInput(raw,current),opts);
      assert.equal(opts.calls,2);assert.match(diagnostics.join(' '),/geste à un enfant ou à un proche/);assert.equal(result.patch.familyStory,good);
    }
  }
  const trueStory='Mon frère m’a tendu le moule. C’est tout un Noël que j’avais alors entre les mains.';
  const trueSource='Mon frère me tend le moule de Mamie au moment de préparer les biscuits.';
  const accepted=christmasModel([{patch:{familyStory:trueStory}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:trueSource},{}),accepted);
  assert.equal(accepted.calls,1);assert.equal(result.patch.familyStory,trueStory);
});
test('une demi-phrase attestée autour d’un nom précis peut rester dans un souvenir nouvellement construit',async()=>{
  const source='À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.';
  const transformed='C’est sa lune à elle. À nous deux, mon frère et moi avons ressorti le vieux moule à biscuits. Sa forme est celle que nous connaissons par notre grand-mère.';
  for(const step of ['family','finale']){
    const raw=step==='family'?{step,message:source}:{step,message:'Composer la carte',eligible:['familyStory'],history:[{role:'user',text:source}]};
    const options=christmasModel([{patch:{familyStory:transformed}}]);
    const result=await storyTurn(storyTurnInput(raw,{familyStory:source}),options);
    assert.equal(options.calls,1);assert.equal(result.patch.familyStory,transformed);
  }
});
test('une proposition complète reste repérée au milieu d’un long paragraphe',async()=>{
  const clause='nous avons ressorti le moule de cuivre de notre grand-mère après le repas';
  const source='Mon frère est venu plus tôt que prévu ; '+clause+'.';
  const tooClose='Mon frère était en avance, et je repense à ce jour : '+clause+'. Il y avait une histoire dans ce cuivre.';
  const revised='Mon frère est arrivé avant l’heure. Le repas terminé, nous avons retrouvé un peu de notre grand-mère dans le cuivre de son vieux moule.';
  const options=christmasModel([{patch:{familyStory:tooClose}},{patch:{familyStory:revised}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:source},{}),options);
  assert.equal(options.calls,2);assert.equal(result.patch.familyStory,revised);
});
test('le nombre des personnes qui racontent peut figurer au chapitre sans compter les destinataires',async()=>{
  const source='Pour cette promenade en famille, nous sommes partis à quatre.';
  const revised='Nous étions tous les quatre. Pour Noël, c’est cette promenade que j’ai envie de partager avec vous.';
  const model=christmasModel([{patch:{familyStory:revised}}]);
  const result=await storyTurn(storyTurnInput({step:'family',message:source},{audience:'mes amis'}),model);
  assert.equal(model.calls,1);assert.equal(result.patch.familyStory,revised);
});

test('la reprise par variantes reste fondée sur le témoignage si la première composition est indisponible',async()=>{
  const source='Pour la première fois cet hiver, nous avons plié ensemble le plan du quartier sur la table.';
  const chapter='Il tient sur un coin de table, notre quartier. Cet hiver, pour la première fois, nous en avons plié le plan ensemble.';
  const state={audience:'mes amis',familyStory:source,winterOriginals:{familyStory:[source]}};
  const turn=storyTurnInput({step:'finale',message:'Composer la carte',eligible:['message','familyStory','ending']},state);
  let choices=0;
  const result=await storyTurn(turn,{
    env:{MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'},
    fetchImpl:async()=>{throw new Error('test réseau');},
    chooseScene:async(material,{accept})=>{choices++;assert.equal(material.source,source);assert.equal(accept(source),false);assert.equal(accept(chapter),true);return chapter;}
  });
  assert.equal(choices,1);
  assert.equal(result.patch.familyStory,chapter);
  assert.match(result.patch.message,/amis/);
  assert.ok(!result.compositionPending);
});
test('un chapitre déjà enregistré rouvre la scène si les gestes avec incises ou le vocatif contredisent la relecture',async()=>{
  const body='Le grand, qui a 6 ans, a choisi les boules une à une. Le dernier, qui a 1 an, tendait déjà les bras vers les branches.';
  const scenarios=[
    [body+' Pour vous, mes amis.',/geste à un enfant/,/choix du destinataire/],
    [treeChapter+' Pour vous, mes amis.',/choix du destinataire/],
    ['Six ans pour le grand. La dernière, qui a un an, tendait les bras vers les branches.',/geste à un enfant/]
  ];
  for(const [saved,...reasons] of scenarios){
    const state={audience:'mes amis',message:treeOpening,familyStory:saved,winterOriginals:{familyStory:[treeNote]}};
    const input=storyTurnInput({step:'finale',message:'Composer la carte',eligible:['familyStory'],
      history:[{role:'assistant',text:saved}]},state);
    const requests=[];
    const model=christmasModel([{patch:{familyStory:null}},{patch:{familyStory:treeChapter}}],req=>requests.push(req));
    const result=await storyTurn(input,model);
    assert.deepEqual(requests[0].eligible,['familyStory'],'Un chapitre inventé doit quitter les passages terminés.');
    assert.equal(model.calls,2);assert.equal(result.patch.familyStory,treeChapter);
    for(const pattern of reasons)assert.match(requests[1].pointsAReprendre.join(' '),pattern);
  }
});
test('même un témoignage court prime sur la version produite et une ancienne note différée',async()=>{
  const source='Notre sapin familial.';
  const saved='La dernière tendait ses bras vers les branches.';
  const corrected='Le sapin a quelque chose de nous. Il est notre façon de raconter la famille.';
  for(const hasStoredOriginal of [true,false]){
    const state={familyStory:saved,winterNotes:{familyStory:saved},winterOriginals:hasStoredOriginal?{familyStory:[source]}:{}};
    const raw={step:'finale',message:'Composer la carte',eligible:['familyStory'],history:hasStoredOriginal?[]:[{role:'user',text:source}]};
    const requests=[];
    const model=christmasModel([{patch:{familyStory:saved}},{patch:{familyStory:corrected}}],req=>requests.push(req));
    const result=await storyTurn(storyTurnInput(raw,state),model);
    assert.match(requests[1].pointsAReprendre.join(' '),/geste à un enfant/);
    assert.equal(result.patch.familyStory,corrected);
  }
});
test('les mêmes gestes confirmés restent dans un chapitre déjà relu',async()=>{
  const notes=['Nos enfants ont décoré le sapin. Il a six ans, elle a un an.',
    'Notre grand a choisi les boules et sa petite sœur tendait les bras vers le sapin.'];
  const saved='Le grand, qui a six ans, a choisi les boules une à une. La dernière, qui a un an, tendait les bras vers les branches.';
  const requests=[];
  const opts=christmasModel([{patch:{familyStory:'Version sans rapport.'}}],req=>requests.push(req));
  const result=await storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['familyStory']},
    {familyStory:saved,winterOriginals:{familyStory:notes}}),opts);
  assert.deepEqual(requests[0].eligible,[]);
  assert.equal(result.patch.familyStory,undefined);
});

test('la reprise d’un souvenir bref reste lisible même si la relecture renvoie les mots bruts',async()=>{
  const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
  for(const source of ['Cette année, nous avons fait le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an.','À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.']){
    const data=storyTurnInput({step:'family',message:source},{audience:'mes amis'});
    const result=await composeTurn(data,{env,reviewFidelity:async()=>({familyStory:source}),fetchImpl:async(_url,req)=>{
      const schema=JSON.parse(req.body).text.format.name;
      assert.equal(schema,'story_turn');
      return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({patch:{familyStory:source},reply:'Avez-vous une photo ?',next:'decor'})}]}]})};
    }});
    assert.ok(result.patch.familyStory);
    assert.notEqual(result.patch.familyStory,source);
    assert.equal(result.deferredStory,undefined);
    assert.ok(result.photoOffer);
  }
});
