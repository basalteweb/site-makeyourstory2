import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewChristmasFidelity} from '../server/christmas-fidelity.mjs';
import {storyTurn,storyTurnInput} from '../server/story-dialogue.mjs';
import {renderFetes} from '../server/template-joyeuses-fetes.mjs';

const env={MYS_DIALOGUE_OPENAI_KEY:'local-test-key',MYS_DIALOGUE_MODEL:'test-model'};
const fields={title:'Notre calendrier',familyStory:'Jules a crié de joie dans la cuisine.',ending:'À demain à Lyon !'};
const original='À mes parents. Jules a ouvert le calendrier.';
const draft={familyStory:'Brouillon antérieur qui dit autre chose.',ending:'Ancienne conclusion.',winterNotes:'privé'};
const material={fields,sources:{original:[original],draft},audience:'mes parents'};
const reply=result=>({ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]})});
const inspect=(input,result,check)=>reviewChristmasFidelity(input,{env,fetchImpl:async(url,request)=>{
  check?.(JSON.parse(request.body),url,request);
  return reply(result);
}});

test('requête indépendante à schéma strict et preuves limitées au témoignage',async t=>{
  const timeout=AbortSignal.timeout.bind(AbortSignal);
  const timeoutMock=t.mock.method(AbortSignal,'timeout',ms=>timeout(ms));
  const extra={artLayout:'privé',familyHeading:' ',photoUrl:'/privé/photo.webp'};
  const out=await inspect({...material,fields:{...fields,...extra}},{issues:[],patch:{title:'',familyStory:'',ending:''}},(body,url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    assert.equal(request.method,'POST');
    assert.equal(request.headers.Authorization,'Bearer '+env.MYS_DIALOGUE_OPENAI_KEY);
    assert.ok(request.signal instanceof AbortSignal);
    assert.equal(timeoutMock.mock.calls[0].arguments[0],45000);
    assert.equal(body.model,env.MYS_DIALOGUE_MODEL);
    assert.equal(body.store,false);
    assert.match(body.instructions,/point de vue/);
    assert.match(body.instructions,/Change la construction/);
    assert.match(body.instructions,/métaphore au conditionnel/);
    const format=body.text.format;
    assert.equal(format.name,'christmas_fidelity');
    assert.equal(format.type,'json_schema');assert.equal(format.strict,true);
    assert.deepEqual(format.schema.required,['issues','patch']);
    assert.equal(format.schema.additionalProperties,false);
    assert.deepEqual(format.schema.properties.issues.items.properties.field.enum,Object.keys(fields));
    assert.deepEqual(format.schema.properties.patch.required,Object.keys(fields));
    const input=JSON.parse(body.input);
    assert.deepEqual(input.texteCandidat,fields);
    assert.equal(input.destinataires,'mes parents');
    assert.deepEqual(input.preuves.textes,[original]);
    assert.doesNotMatch(body.input,/Brouillon antérieur qui|Ancienne conclusion|privé|local-test-key/);
  });
  assert.deepEqual(out,{});
});

test('le brouillon d’origine identifié sert seulement en l’absence de paroles originales',async()=>{
  const input={...material,sources:{original:[' '],draft}};
  await inspect(input,{issues:[],patch:{}},body=>{
    const evidence=JSON.parse(body.input).preuves;
    assert.match(evidence.origine,/brouillon/);
    assert.deepEqual(evidence.champs,{familyStory:draft.familyStory,ending:draft.ending});
  });
  await inspect({...material,sources:[original],descriptionsPhotos:['Un ruban vert sur le carnet.','']},{issues:[],patch:{}},body=>{
    const input=JSON.parse(body.input);
    assert.deepEqual(input.preuves.textes,[original]);
    assert.deepEqual(input.descriptionsPhotos,['Un ruban vert sur le carnet.']);
    assert.match(body.instructions,/aucune identité, parenté ni séquence/);
  });
  const ignored=await reviewChristmasFidelity({fields:{photoUrl:'/image',ending:''}},{env:{},fetchImpl:async()=>assert.fail()});
  assert.deepEqual(ignored,{});
});

test('corrections de plusieurs champs, dédoublonnage des affirmations et champs étrangers ignorés',async()=>{
  const fixed={familyStory:'Jules a ouvert le calendrier.',ending:'Joyeux Noël à vous deux !'};
  const issues=[
    {field:'familyStory',claim:'a crié de joie'},{field:'familyStory',claim:'dans la cuisine'},{field:'ending',claim:'à demain à Lyon'},
    {field:'decorStory',claim:'hors de cette carte'},{field:'photoPlacement',claim:'valeur étrangère'}
  ];
  assert.deepEqual(await inspect(material,{issues,patch:{...fixed,title:'',decorStory:'Autre scène',photoPlacement:'chapitre'}}),fixed);
});

test('une omission non justifiée, une rédaction vide ou invalide et des corrections sans diagnostic sont rejetées',async()=>{
  const issues=[{field:'familyStory',claim:'a crié'}];
  for(const payload of [
    {issues,patch:{}},{issues,patch:{familyStory:' '}},{issues,patch:{familyStory:fields.familyStory}},
    {issues,patch:{familyStory:'x'.repeat(601)}},{issues,patch:{familyStory:'<script>texte</script>'}},
    {issues:[{field:'familyStory',claim:''}],patch:{familyStory:'Une phrase valide.'}},
    {issues:[],patch:{title:'Nouveau titre sans motif'}},{patch:{}},{issues:[],patch:[]}
  ])await assert.rejects(inspect(material,payload),{status:503});
});

test('les erreurs de transport, du fournisseur et de lecture ne révèlent aucune donnée',async()=>{
  const cases=[
    async()=>{throw new Error('Détail privé transmis au fournisseur');},
    async()=>({ok:false,status:429}),
    async()=>({ok:true,json:async()=>({status:'incomplete',output:[]})}),
    async()=>({ok:true,json:async()=>({output:[{content:[{type:'refusal'}]}]})}),
    async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'invalide'}]}]})})
  ];
  for(const fetchImpl of cases)await assert.rejects(reviewChristmasFidelity(material,{env,fetchImpl}),error=>{
    assert.equal(error.status,503);assert.doesNotMatch(error.message,/Détail privé|local-test-key/);
    return true;
  });
});

test('un écho fidèle hors des champs signalés permet de garder les corrections valides',async()=>{
  const fixed='Dans notre calendrier, une case ouverte par Jules.';
  const candidate={...fields,title:'Réveillon en famille'};
  const result={issues:[{field:'familyStory',claim:'La pièce et la réaction ne figurent pas dans le témoignage.'}],
    patch:{title:'  Re\u0301veillon  en famille ',familyStory:fixed,ending:null}};
  const encoded=JSON.stringify(result);
  const response={ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[
    {type:'output_text',text:encoded.slice(0,39)},{type:'output_text',text:encoded.slice(39)}
  ]}]})};
  assert.deepEqual(await reviewChristmasFidelity({...material,fields:candidate},{env,fetchImpl:async()=>response}),{familyStory:fixed});
  const cosmetic={issues:[{field:'familyStory',claim:'Un détail inventé demeure.'}],patch:{familyStory:fields.familyStory.replaceAll(' ','  ')}};
  await assert.rejects(inspect(material,cosmetic),{status:503});
});

test('des intitulés trop longs reçoivent chacun leur intitulé de repli sans perdre les passages corrigés',async()=>{
  const heading='Un long récit des préparatifs de Noël qui détaille les souvenirs de chaque personne présente autour de la table';
  const fields={title:'À Lisbonne',familyHeading:'Un cri de joie',decorHeading:'Dans la cuisine',familyStory:'Jules a crié de joie dans la cuisine.'};
  const corrected='C’est à Jules que le calendrier a confié sa première case.';
  const issues=Object.keys(fields).map(field=>({field,claim:fields[field]}));
  const patch={title:heading,familyHeading:heading,decorHeading:heading,familyStory:corrected};
  assert.deepEqual(await inspect({...material,fields},{issues,patch}),
    {title:'Joyeuses fêtes',familyHeading:'Le souvenir',decorHeading:'Un autre souvenir',familyStory:corrected});
  patch.familyHeading='Notre calendrier';
  assert.equal((await inspect({...material,fields},{issues,patch})).familyHeading,'Notre calendrier');
  assert.deepEqual(await inspect({...material,fields:{familyHeading:'Notre calendrier'}},{issues:[],patch:{familyHeading:heading}}),{});
  assert.deepEqual(await inspect({...material,fields:{familyHeading:heading}},{issues:[],patch:{familyHeading:''}}),{familyHeading:'Le souvenir'});
});

test('une fin de phrase suffit à raccourcir le texte si les faits restent tous représentés',async()=>{
  const ending='Je te souhaite un Noël où tu pourras prendre le temps de relire les lettres, de revoir les gens qui te manquent et de leur parler comme autrefois.';
  const issues=[{field:'ending',claim:'Un détail ajouté'}];
  const attempt=proposed=>inspect({...material,fields:{ending:'Un détail ajouté.'}},{issues,patch:{ending:proposed}});
  assert.ok(Array.from(ending).length<=150);
  assert.deepEqual(await attempt(ending+' '+ending),{ending});
  assert.deepEqual(await attempt(ending+'\n\nJoyeux Noël !'),{ending});
  await assert.rejects(attempt(ending+' Le ruban a appartenu à Claire.'),{status:503});
  await assert.rejects(attempt(ending+' Ces derniers mots encore inachevés'),{status:503});
  await assert.rejects(attempt('Même à la fin de la carte, je voudrais'),{status:503});
  const quote='Je me rappelle encore la toute dernière phrase que notre grand-mère nous répétait chaque année au seuil de sa porte juste avant notre départ.';
  await assert.rejects(attempt(quote+'\n\nJoyeux Noël !'),{status:503});
});

test('la recette distingue les causes avec deux indicateurs et garde les contenus privés hors des traces',async t=>{
  const records=[];
  t.mock.method(console,'info',(tag,line)=>{assert.equal(tag,'RECETTE_REDACTION_NOEL');records.push(JSON.parse(line));});
  const trace={...env,APP_MODE:'test',MYS_RECETTE_DIAGNOSTIC_NOEL:'true'};
  const bad={ok:false,status:400,json:async()=>({error:{code:'invalid_json_schema',param:'text.format.schema',message:original}})};
  for(const options of [{...env,APP_MODE:'test'},{...env,APP_MODE:'production',MYS_RECETTE_DIAGNOSTIC_NOEL:'true'}])
    await assert.rejects(reviewChristmasFidelity(material,{env:options,fetchImpl:async()=>bad}),{status:503});
  assert.deepEqual(records,[]);
  const invalidPatch=(value)=>reply({issues:[{field:'familyStory',claim:'description privée du problème'}],patch:{familyStory:value}});
  const cases=[
    ['http',async()=>bad,{status:400,provider:'invalid_json_schema',param:'text.format.schema'}],
    ['timeout',async()=>{throw new DOMException(original,'TimeoutError');}],
    ['transport',async()=>{throw new Error(original);}],
    ['response-json',async()=>({ok:true,json:async()=>{throw new SyntaxError(original);}})],
    ['provider-status',async()=>({ok:true,json:async()=>({status:'failed'})}),{status:'failed'}],
    ['output-limit',async()=>({ok:true,json:async()=>({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}})})],
    ['refusal',async()=>({ok:true,json:async()=>({output:[{content:[{type:'refusal',refusal:original}]}]})})],
    ['output-json',async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:original}]}]})})],
    ['review-shape',async()=>reply({issues:[original],patch:[]})],
    ['patch-type',async()=>invalidPatch({message:original}),{field:'familyStory'}],
    ['field-limit',async()=>invalidPatch('é'.repeat(601)),{field:'familyStory',length:601,limit:600}],
    ['unchanged-fix',async()=>invalidPatch(fields.familyStory),{field:'familyStory'}]
  ];
  for(const [code,fetchImpl,detail={}] of cases){
    records.length=0;
    await assert.rejects(reviewChristmasFidelity(material,{env:trace,fetchImpl}),{status:503});
    assert.deepEqual(records,[{stage:'fact-check-start',fields:Object.keys(fields)},{stage:'fact-check-error',code,...detail}]);
    assert.doesNotMatch(JSON.stringify(records),/Jules|calendrier|local-test-key|privée/);
  }
  records.length=0;
  await assert.rejects(reviewChristmasFidelity({fields:42},{env:trace}),{status:503});
  assert.deepEqual(records,[{stage:'fact-check-error',code:'input'}]);
});

test('une nouvelle rédaction explicitement demandée après réouverture relit le chapitre et conserve les champs manuels',async()=>{
  const originals=['Cette année nous avons gardé le ruban vert de notre sapin.','Il nous vient de ma tante.'];
  const state={audience:'mes parents',title:'Un Noël de famille',message:'Maman, papa, cette carte est pour vous.',
    familyStory:'Dans une ancienne rédaction, ce ruban venait de Prague.',decorStory:'Notre autre souvenir, rédigé à la main.',
    winterOriginals:{familyStory:originals}};
  const candidate='Ce ruban vert a voyagé depuis Lisbonne jusque dans les branches de notre sapin.';
  const corrected='Dans les branches de notre sapin, il y a un peu de ma tante : son ruban vert.';
  const calls=[];
  const fetchImpl=async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(request.body),name=body.text.format.name;
    calls.push(name);
    if(name==='story_turn')return reply({patch:{familyStory:candidate,message:'Tentative de modifier la dédicace.'}});
    assert.equal(name,'christmas_fidelity');
    const data=JSON.parse(body.input);
    assert.deepEqual(data.texteCandidat,{familyStory:candidate});
    assert.deepEqual(data.preuves,{origine:'témoignages originaux',textes:originals});
    assert.equal(data.destinataires,state.audience);
    assert.deepEqual(body.text.format.schema.properties.patch.required,['familyStory']);
    assert.doesNotMatch(body.input,/Prague|dédicace|rédigé à la main/);
    return reply({issues:[{field:'familyStory',claim:'a voyagé depuis Lisbonne'}],patch:{familyStory:corrected}});
  };
  const input=storyTurnInput({step:'finale',message:'Proposez une nouvelle rédaction complète en conservant les faits.',eligible:['familyStory'],history:[]},state);
  const result=await storyTurn(input,{env:{...env,MYS_DIALOGUE_TRANSCRIPTION:'openai'},fetchImpl});
  assert.deepEqual(calls,['story_turn','christmas_fidelity']);
  assert.equal(result.patch.familyStory,corrected);
  assert.equal(result.patch.message,undefined);
  assert.equal(result.patch.decorStory,undefined);
  const html=renderFetes({...state,...result.patch,edition2026:true});
  assert.ok(html.includes(corrected));
  assert.ok(html.includes(state.message));
  assert.doesNotMatch(html,/Lisbonne|Prague|Tentative de modifier/);
});

test('la composition ordinaire conserve deux chapitres déjà rédigés et relit les nouveaux vœux',async()=>{
  const state={
    audience:'mes amis',title:'Notre calendrier',
    familyStory:'Dans les branches de notre sapin, il y a un peu de ma tante : son ruban vert.',
    decorStory:'Chaque matin de décembre commence au son du carillon de mon père.',
    winterOriginals:{familyStory:['Nous avons gardé le ruban vert de ma tante pour notre sapin.'],
      decorStory:['Mon père fait sonner le carillon chaque matin de décembre.']},
    winterNotes:{}
  };
  const inventedFamily='Un nouveau récit sans le ruban.',inventedDecor='Un autre passage sans le carillon.';
  const proposed={message:'À mes amis de Lisbonne, je souhaite de beaux moments ensemble.',ending:'Je vous embrasse et vous souhaite un délicieux Noël.'};
  const greeting='Les amis, je vous souhaite des journées que vous aurez envie de prolonger.';
  const calls=[];
  let reviewInput;
  const fetchImpl=async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(request.body),name=body.text.format.name;
    calls.push(name);
    if(name==='story_turn')return reply({patch:{...proposed,familyStory:inventedFamily,decorStory:inventedDecor}});
    assert.equal(name,'christmas_fidelity');
    reviewInput=JSON.parse(body.input);
    return reply({issues:[{field:'message',claim:'de Lisbonne'}],patch:{message:greeting,ending:''}});
  };
  const input=storyTurnInput({step:'finale',message:'Composer la carte',eligible:['message','familyStory','decorStory','ending'],history:[]},state);
  const turn=await storyTurn(input,{env:{...env,MYS_DIALOGUE_TRANSCRIPTION:'openai'},fetchImpl});
  assert.deepEqual(calls,['story_turn','christmas_fidelity']);
  assert.equal(reviewInput.texteCandidat.message,proposed.message);
  assert.equal(reviewInput.texteCandidat.ending,proposed.ending);
  assert.doesNotMatch(JSON.stringify(reviewInput.texteCandidat),/sans le ruban|sans le carillon/);
  assert.equal(turn.compositionPending,undefined);
  const saved={...state,...turn.patch};
  assert.equal(saved.familyStory,state.familyStory);
  assert.equal(saved.decorStory,state.decorStory);
  assert.equal(saved.message,greeting);
  assert.equal(saved.ending,proposed.ending);
  const html=renderFetes({...saved,edition2026:true,winterStoryEdition:true});
  for(const key of ['familyStory','decorStory','message','ending'])assert.ok(html.includes(saved[key]),key);
  assert.doesNotMatch(html,/sans le ruban|sans le carillon|Lisbonne/);
});

test('une panne de relecture et de ses variantes bloque la finale et reporte le souvenir avec sa photo facultative',async()=>{
  const source='Nous avons décoré le sapin avec nos enfants.';
  const candidate='Notre sapin se souviendra de ce Noël passé dans les montagnes.';
  const calls=[];
  const fetchImpl=async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const name=JSON.parse(request.body).text.format.name;
    calls.push(name);
    if(name==='story_turn')return reply({patch:{familyStory:candidate},next:'decor',reply:'Avez-vous un autre souvenir ?',photoQuestion:null});
    assert.ok(['christmas_fidelity','christmas_scene_candidates'].includes(name));
    return {ok:false,status:503};
  };
  const options={env:{...env,MYS_DIALOGUE_TRANSCRIPTION:'openai'},fetchImpl};
  const state={message:'Joyeux Noël à tous.',winterNotes:{familyStory:source},winterOriginals:{familyStory:[source]}};
  await assert.rejects(storyTurn(storyTurnInput({step:'finale',message:'Composer la carte',eligible:['familyStory'],history:[]},state),options),{status:503});
  assert.deepEqual(calls,['story_turn','christmas_fidelity','christmas_scene_candidates']);
  calls.length=0;
  const turn=await storyTurn(storyTurnInput({step:'family',message:source},{message:'Joyeux Noël à tous.'}),options);
  assert.deepEqual(calls,['story_turn','christmas_fidelity','christmas_scene_candidates']);
  assert.deepEqual(turn.deferredStory,{field:'familyStory',source});
  assert.equal(turn.patch.familyStory,undefined);
  assert.equal(turn.photoOffer?.slot,'photo');
  assert.match(turn.photoOffer.question,/enfants autour du sapin/);
  assert.doesNotMatch(JSON.stringify(turn),/montagnes/);
});

test('la relecture corrige le nombre de destinataires et le geste de l’enfant avant toute nouvelle rédaction',async()=>{
  const source='Nous avons décoré le sapin avec nos deux fils : le grand a six ans et le petit a un an.';
  const state={audience:'mes amis',winterNotes:{familyStory:source},winterOriginals:{familyStory:[source]}};
  const candidate={
    title:'Notre Noël',message:'À vous quatre, nos amis, nous souhaitons un très joyeux Noël.',
    familyHeading:'À hauteur de sapin',
    familyStory:'Le grand accroche la boule, le petit est près du sapin. Six ans pour l’un, un an pour l’autre.',
    ending:'Les amis, on vous embrasse bien fort.'
  };
  const corrected={
    message:'Les amis, on vous souhaite un Noël qui vous ressemble.',
    familyStory:'Six ans pour notre grand, un an pour son petit frère. Si nous pouvions garder une décoration pour les Noëls à venir, ce serait celle-là : nos garçons à cet âge précis, autour du sapin avec nous.'
  };
  const calls=[];
  const fetchImpl=async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(request.body);
    calls.push(body.text.format.name);
    if(calls.length===1){
      assert.equal(calls[0],'story_turn');
      return reply({patch:candidate});
    }
    assert.deepEqual(calls,['story_turn','christmas_fidelity']);
    const input=JSON.parse(body.input);
    assert.deepEqual(input.texteCandidat,candidate);
    assert.deepEqual(input.preuves.textes,[source]);
    return reply({issues:[
      {field:'message',claim:'À vous quatre'},
      {field:'familyStory',claim:'Le grand accroche la boule'}
    ],patch:{title:'',familyHeading:'',ending:'',...corrected}});
  };
  const input=storyTurnInput({step:'finale',message:'Composer la carte',eligible:Object.keys(candidate)},state);
  const turn=await storyTurn(input,{env:{...env,MYS_DIALOGUE_TRANSCRIPTION:'openai'},fetchImpl});
  assert.deepEqual(calls,['story_turn','christmas_fidelity']);
  assert.equal(turn.compositionPending,undefined);
  for(const [key,value] of Object.entries({...candidate,...corrected}))assert.equal(turn.patch[key],value,key);
  assert.match(turn.patch.familyStory,/six ans/i);
  assert.match(turn.patch.familyStory,/un an\b/i);
  for(const key of ['title','message','familyHeading','ending'])
    assert.doesNotMatch(turn.patch[key],/\b(?:six|6|un|1) an(?:s)?\b/i,key);
  assert.doesNotMatch(JSON.stringify(turn.patch),/vous quatre|accroche la boule/i);
});
