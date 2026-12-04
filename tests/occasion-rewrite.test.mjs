import assert from 'node:assert/strict';
import test from 'node:test';
import {hasDraftRewriteText,proposeDraftRewrite as rewrite} from '../server/occasion-rewrite.mjs';
const proposeDraftRewrite=(slug,state,options)=>rewrite(slug,state,{reviewFidelity:async()=>({}),chooseScene:null,...options});

const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
const withPatch=patch=>({env,fetchImpl:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({reply:'',next:'review',ready:true,patch})}]}]})})});

test('la réécriture de chaque occasion conserve les champs pratiques, les légendes et la direction',async()=>{
  const state={title:'Notre table',message:'Nous vous invitons.',location:'Le jardin',date:'2027-06-22',photoCaption:'Le banc bleu',artScene:'roses'};
  const rewritten='À notre table, on a gardé une place pour vous.';
  const fixture={title:'Une place pour vous',message:rewritten,date:'2031-01-01',location:'Ailleurs',photoCaption:'Autre',artScene:'danse'};
  for(const slug of ['eternite','a-table','premiers-jours','billet-doux']){
    const patch=await proposeDraftRewrite(slug,state,withPatch(fixture));
    assert.deepEqual(patch,{title:fixture.title,message:rewritten});
    assert.equal(state.message,'Nous vous invitons.');
  }
  assert.equal(hasDraftRewriteText('joyeuses-fetes',{familyStory:'Le sapin.'}),true);
  assert.equal(hasDraftRewriteText('eternite',{date:'2027-02-01'}),false);
});

test('le courrier de Noël et les chapitres absents restent hors proposition',async()=>{
  const state={title:'Joyeuses fêtes',familyStory:'Nous avons fait le sapin.',elvesNote:'Une lettre privée.',signature:'La famille'};
  const proposal={familyStory:'Ce sapin, nous l’avons fait ensemble.',elvesNote:'Une nouvelle lettre',decorStory:'La neige !',signature:'Autre'};
  assert.deepEqual(await proposeDraftRewrite('joyeuses-fetes',state,withPatch(proposal)),{familyStory:proposal.familyStory});
});

test('une nouvelle rédaction de Noël peut titrer le souvenir déjà présent dans un ancien brouillon',async()=>{
  const state={title:'Sapin en famille',message:'Nous vous souhaitons un très joyeux Noël.',familyStory:'Nous avons confectionné un sapin en carton avec nos garçons.'};
  const draft={...state};
  const proposal={familyHeading:'Un sapin en carton',familyStory:'Notre sapin est en carton cette année. Et ce sont nos garçons qui nous ont aidés à le fabriquer.'};
  assert.deepEqual(await proposeDraftRewrite('joyeuses-fetes',state,withPatch(proposal)),proposal);
  assert.deepEqual(state,draft);
});

test('les détails enfouis dans le récit restent présents même si la forme de la date ou de l’heure change',async()=>{
  const state={message:'Rendez-vous chez Antoine, le 13 décembre 2027 à 17h30.'};
  const intact='On vous attend chez Antoine le 13/12/2027 à 17 h 30.';
  assert.deepEqual(await proposeDraftRewrite('a-table',state,withPatch({message:intact})),{message:intact});
  for(const missing of [intact.replace(' chez Antoine',''),intact.replace(' à 17 h 30',''),intact.replace('13/12/2027','12/12/2027')]){
    await assert.rejects(proposeDraftRewrite('a-table',state,withPatch({message:missing})),error=>error.status===503);
  }
});

test('l’anniversaire conserve son ancienne réécriture et les renseignements retrouvés',async()=>{
  const state={title:'Les 30 ans',message:'Vous avez envie d’une fête à 17h30 chez Antoine.'};
  const proposal={message:'On se retrouve chez Antoine ?',program:'17 h 30'};
  assert.deepEqual(await proposeDraftRewrite('confettis',state,withPatch(proposal)),proposal);
});

test('une réécriture toujours incomplète conserve tout le brouillon, même si les autres champs sont exploitables',async()=>{
  const state={title:'Une soirée pour mes trente ans',message:'Retrouvons-nous sur la piste pour mes trente ans.',story:'On a appris à danser dans la cuisine.'};
  const original=structuredClone(state);
  for(const slug of ['confettis','a-table']){
    for(const field of ['title','message','story']){
      let calls=0;
      const rewrite={title:'Tous sur la piste',message:'Retrouvons-nous pour danser ensemble.',story:'Nos premiers pas, on les a faits dans la cuisine.'};
      const fetchImpl=(...args)=>{
        calls++;
        return withPatch({...rewrite,[field]:rewrite[field]+' [Prénom]'}).fetchImpl(...args);
      };
      await assert.rejects(proposeDraftRewrite(slug,state,{env,fetchImpl}),error=>error.status===503,slug+'/'+field);
      assert.equal(calls,2,slug+'/'+field+' : la proposition défectueuse est réessayée une fois');
      assert.deepEqual(state,original);
    }
  }
});

test('une réécriture réparée au deuxième essai propose les mots aboutis et préserve l’original',async()=>{
  const state={title:'Notre soirée',message:'On se retrouve au club Orion.'};
  const corrected={title:'Une nuit au club Orion',message:'On vous attend sur la piste du club Orion.'};
  const attempts=[{...corrected,message:'[Prénom] vous attend sur la piste du club Orion.'},corrected];
  for(const slug of ['a-table','confettis']){
    let calls=0;
    const fetchImpl=(...args)=>withPatch(attempts[calls++]).fetchImpl(...args);
    assert.deepEqual(await proposeDraftRewrite(slug,state,{env,fetchImpl}),corrected);
    assert.equal(calls,2);
    assert.deepEqual(state,{title:'Notre soirée',message:'On se retrouve au club Orion.'});
  }
});
