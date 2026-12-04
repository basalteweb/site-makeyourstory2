import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseChristmasScene} from '../server/christmas-scene-choices.mjs';

const env={MYS_DIALOGUE_MODEL:'synthetic-model',MYS_DIALOGUE_OPENAI_KEY:'synthetic-private-key'};
const source=['Avec ma tante, j’ai retrouvé le carnet de chansons de mon grand-père.'];
const material={source,audience:'mes amis',limit:250};
const draft=[
  'Au grenier, ma tante a tenu le carnet entre ses mains.',
  'Si ces pages savaient chanter, ce serait avec les mots de mon grand-père. Ma tante et moi avons retrouvé son carnet.',
  'Mon grand-père avait un carnet de chansons.\n\nJe l’ai retrouvé avec ma tante.'
];
const reply=value=>({ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]})});
function provider(responses){
  const calls=[];
  return {calls,fetchImpl:async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(request.body);
    assert.equal(body.store,false);assert.equal(body.model,env.MYS_DIALOGUE_MODEL);
    assert.equal(body.text.format.strict,true);assert.equal(body.text.format.type,'json_schema');
    assert.doesNotMatch(body.input,/synthetic-private-key/);
    calls.push({format:body.text.format,input:JSON.parse(body.input),instructions:body.instructions});
    const response=responses[calls.length-1];
    if(response instanceof Error)throw response;
    return response;
  }};
}

test('la plume livre trois textes ; le vote indépendant ne peut choisir que par index initial',async()=>{
  const mock=provider([reply({candidates:draft}),reply({ranking:[2,1]})]);
  const checked=[];
  const selected=await chooseChristmasScene(material,{env,fetchImpl:mock.fetchImpl,accept:async text=>{
    checked.push(text);return !text.includes('grenier');
  }});
  assert.deepEqual(checked,draft);
  assert.equal(selected,draft[2]);
  assert.equal(mock.calls.length,2);
  const [writer,judge]=mock.calls;
  assert.equal(writer.format.name,'christmas_scene_candidates');
  assert.equal(judge.format.name,'christmas_scene_vote');
  assert.deepEqual(writer.input,{temoignage:source,destinataires:'mes amis',limiteCaracteres:250});
  assert.deepEqual(judge.input,{temoignage:source,destinataires:'mes amis',versions:[{index:1,text:draft[1]},{index:2,text:draft[2]}]});
  assert.deepEqual(judge.format.schema.properties.ranking.items.enum,[1,2]);
  assert.deepEqual(judge.format.schema.required,['ranking']);
  assert.match(writer.instructions,/trois textes/);assert.match(judge.instructions,/Ne réécris/);
});

test('la note brute, les versions hors limite ou refusées ne peuvent jamais ressortir en secours',async()=>{
  const variants=['AVEC MA TANTE J’AI RETROUVÉ LE CARNET DE CHANSONS DE MON GRAND-PÈRE !','🎼'.repeat(251),draft[0]];
  const mock=provider([reply({candidates:variants})]);
  const assessed=[];
  const result=await chooseChristmasScene({...material,source:source[0]},{env,fetchImpl:mock.fetchImpl,accept:text=>{assessed.push(text);return false;}});
  assert.equal(result,undefined);assert.equal(mock.calls.length,1);assert.deepEqual(assessed,[draft[0]]);
  const empty=provider([]);
  assert.equal(await chooseChristmasScene({...material,source:'  '},{env,fetchImpl:empty.fetchImpl,accept:()=>true}),undefined);
  assert.equal(empty.calls.length,0);
});
test('le vote peut écarter chaque version et ne peut ni remplacer un passage ni désigner un index rejeté',async()=>{
  for(const candidateVote of [{ranking:[]},{ranking:[0]},{ranking:[2,2]},{ranking:['2']},{ranking:[1],text:'Texte créé par le juge'}]){
    const mock=provider([reply({candidates:draft}),reply(candidateVote)]);
    const result=await chooseChristmasScene(material,{env,fetchImpl:mock.fetchImpl,accept:text=>text!==draft[0]});
    assert.equal(result,undefined);assert.equal(mock.calls.length,2);
  }
  const exact=provider([reply({candidates:[draft[2],draft[2],source[0]]}),reply({ranking:[0]})]);
  assert.equal(await chooseChristmasScene(material,{env,fetchImpl:exact.fetchImpl,accept:()=>true}),draft[2]);
  assert.deepEqual(exact.calls[1].input.versions,[{index:0,text:draft[2]}]);
});
test('les pannes et sorties incomplètes de chaque requête rendent la main sans écrire de contenu privé dans les journaux',async t=>{
  const log=t.mock.method(console,'info',()=>{});
  const failures=[
    {ok:false,status:429},
    new Error('détail confidentiel du fournisseur'),
    {ok:true,json:async()=>({status:'incomplete',output:[]})},
    {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'not JSON'}]}]})}
  ];
  for(const failure of failures){
    for(const first of [true,false]){
      const mock=provider(first?[failure]:[reply({candidates:draft}),failure]);
      const result=await chooseChristmasScene(material,{env:{...env,APP_MODE:'test'},fetchImpl:mock.fetchImpl,accept:()=>true});
      assert.equal(result,undefined);assert.equal(mock.calls.length,first?1:2);
    }
  }
  const logs=log.mock.calls.map(call=>call.arguments);
  assert.ok(logs.every(([tag])=>tag==='RECETTE_REDACTION_NOEL'));
  assert.ok(logs.some(([,data])=>JSON.parse(data).status===429));
  assert.doesNotMatch(JSON.stringify(logs),/carnet|mes amis|confidentiel|synthetic-private-key|not JSON/i);
  const before=log.mock.callCount();
  const silent=provider([{ok:false,status:429}]);
  assert.equal(await chooseChristmasScene(material,{env:{...env,APP_MODE:'production'},fetchImpl:silent.fetchImpl,accept:()=>true}),undefined);
  assert.equal(log.mock.callCount(),before);
});
test('un schéma plume défectueux et un refus de réponse n’entraînent aucun vote',async()=>{
  const refus={ok:true,json:async()=>({status:'completed',output:[{content:[{type:'refusal',refusal:'non'}]}]})};
  for(const response of [refus,reply({candidates:[draft[0],draft[1]]}),reply({candidates:[draft[0],null,draft[2]]}),reply({candidates:draft,source:'autre'})]){
    const mock=provider([response]);
    assert.equal(await chooseChristmasScene(material,{env,fetchImpl:mock.fetchImpl,accept:()=>true}),undefined);
    assert.equal(mock.calls.length,1);
  }
});
