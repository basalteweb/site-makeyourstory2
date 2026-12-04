import assert from 'node:assert/strict';
import sharp from 'sharp';
const origin='http://127.0.0.1:3000';
const cookies=new Map();
async function request(path,body,studio=false){
  const headers={Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')};
  if(body)headers.Origin=origin;
  if(studio)headers['X-Studio']='1';
  if(typeof body==='string')headers['Content-Type']='application/json';
  const r=await fetch(origin+path,{method:body?'POST':'GET',headers,body,redirect:'manual'});
  for(const entry of r.headers.getSetCookie()){const [k,v]=entry.split(';')[0].split('=');cookies.set(k,v);}
  assert.ok(r.ok||r.status===303,path.split('/').at(-1)+' HTTP '+r.status);
  return r;
}
assert.equal(process.env.APP_MODE,'test');assert.equal(process.env.CHECKOUT_ENABLED,'false');
const testStories={
  confettis:{
    opening:'Je fête mes trente ans en boîte de nuit au club Orion avec mes amis. Ma sœur vient aussi, c’est elle qui m’a appris à danser.',
    follow:'Ma sœur m’a appris à danser dans notre cuisine. Elle lançait toujours la chanson « Minuit sur Mars ». Je tiens à garder ce titre dans le texte. Écrivez maintenant l’invitation pour le 22 mai 2027, à 19 h au club Orion.',
    firstDetail:/Orion/i,secondDetail:/Minuit sur Mars/i
  },
  'premiers-jours':{
    opening:'Notre petite Lison est née. Son frère lui a plié un bateau en papier, il voulait le poser à côté du berceau. On aimerait annoncer la nouvelle à la famille.',
    follow:'Nous gardons ce bateau pour Lison. Écrivez notre annonce avec son prénom et cette petite embarcation.',
    firstDetail:/Lison/i,secondDetail:/bateau|papier|barque|embarcation|voilier/i
  },
  eternite:{
    opening:'Nous sommes Noé et Lila et nous nous marions. C’est dans la roseraie de Belrive que Noé a fait sa demande, tôt le matin. On aimerait raconter ça à nos invités.',
    follow:'Nous invitons nos proches le 18 septembre 2027. Nous voulons garder le nom de Belrive dans l’invitation. Écrivez-la maintenant.',
    firstDetail:/Belrive/i,secondDetail:/Noé|Noe|Lila|rose|jardin/i
  },
  'a-table':{
    opening:'Invitons les voisins au repas de notre cour des Tisserands. On sort une grande table avec des bougies. Le soir du 15 juin 2027, chacun apportera une assiette de sa couleur préférée. Écrivez les mots de l’invitation.',
    follow:'Oui, gardez les assiettes de couleur et le nom de la cour des Tisserands. Rédigez le mot pour les voisins.',
    firstDetail:/Tisserands/i,secondDetail:/assiette|vaisselle|couleur/i
  }
};
let illustratedDrafts=0;
function visibleText(html){
  return html.replace(/<[^>]+>/g,' ').replaceAll('&#39;',"'").replaceAll('&amp;','&')
    .replaceAll('&quot;','"').replace(/\s+/g,' ').trim();
}
function revisionFrom(editor){
  const revision=editor.match(/name="revision" value="(\d+)"/)?.[1];
  assert.ok(revision,'Révision absente de l’éditeur');
  return revision;
}
async function storyRoundTrip(draft,editor,slug,scenario){
  const history=[];
  const state=new URLSearchParams({title:'Création de recette',revision:revisionFrom(editor)});
  async function turn(step,message,extra={}){
    const answer=await (await request(draft+'/conversation',JSON.stringify({step,message,history,...extra}),true)).json();
    assert.equal(answer.mode,'openai','Le test exige un échange réel');
    assert.equal(typeof answer.reply,'string');
    assert.ok(answer.reply.trim());
    history.push({role:'user',text:message},{role:'assistant',text:answer.reply});
    for(const [key,value] of Object.entries(answer.patch||{}))state.set(key,value);
    const saved=await (await request(draft+'/enregistrer',state,true)).json();
    assert.ok(saved.revision>Number(state.get('revision')));
    state.set('revision',String(saved.revision));
    return answer;
  }
  const first=await turn('opening',scenario.opening);
  if(slug==='confettis'){
    assert.equal(first.next,'detail','L’auteur veut encore confier son souvenir');
    assert.ok(first.patch.message||first.patch.story,'La première scène doit déjà produire un passage de carte');
    assert.doesNotMatch(first.reply,/très beau point de départ|sans alourdir|faire apparaître|quel lien précis/i);
    console.log('ANNIVERSAIRE_RELANCE_FICTIVE',JSON.stringify(first.reply));
  }
  if(first.next!=='review'||(!state.get('message')&&!state.get('story'))){
    await turn('detail',scenario.follow);
  }
  const eligible=['title','story','message'].filter(k=>state.get(k)&&state.get(k)!=='Création de recette');
  assert.ok(eligible.includes('message')||eligible.includes('story'),slug+' : aucune rédaction');
  await turn('finale','Composer la carte',{eligible});
  const preview=await (await request(draft+'/apercu')).text();
  const article=preview.match(/<article\b[^>]*data-birthday-book[^>]*>([\s\S]*?)<\/article>/)?.[0];
  assert.ok(article,slug+' : album privé absent');
  const copy=visibleText(article);
  assert.match(copy,scenario.firstDetail,slug+' : le premier fait n’est pas repris');
  assert.match(copy,scenario.secondDetail,slug+' : le détail personnel est absent');
  assert.doesNotMatch(copy,/vous avez envie d.une fête|le client souhaite|le créateur souhaite|glisser (?:un|ce) souvenir dans (?:mon|cette|l[’'])invitation/i);
  let customDirection=false;
  for(const [field,prefix] of [['artScene','art-scene-'],['artLight','art-light-']]){
    const value=state.get(field);
    if(value&&value!=='signature'){
      assert.ok(article.includes(prefix+value),slug+' : choix artistique perdu au rendu');
      customDirection=true;
    }
  }
  if(customDirection&&state.get('artScene')&&state.get('artScene')!=='signature'&&state.get('artLight')&&state.get('artLight')!=='signature')illustratedDrafts++;
  assert.match(preview,/Me proposer un nouveau texte/);
  if(slug==='confettis'){
    const opening=state.get('message')||state.get('story');
    console.log('ANNIVERSAIRE_OUVERTURE_FICTIVE',JSON.stringify(opening));
    assert.ok(article.includes('2027-05-22'));
  }
  console.log('DIALOGUE_ENREGISTRE_ET_RELU',slug);
  return state.get('revision');
}
const home=await (await request('/')).text();
const artSheet=await (await request('/assets/mys-direction.css')).text();
const backgrounds=new Set([...artSheet.matchAll(/url\(['"]?(\/assets\/[\w.-]+\.webp)['"]?\)/g)].map(match=>match[1]));
assert.ok(backgrounds.size>=6,'Les illustrations attendues ne sont pas déclarées dans la feuille de style');
for(const asset of backgrounds){
  const res=await request(asset);
  assert.match(res.headers.get('content-type')||'',/^image\/webp/);
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.toString('ascii',0,4),'RIFF',asset);
  assert.equal(bytes.toString('ascii',8,12),'WEBP',asset);
}
for(const slug of ['eternite','joyeuses-fetes','premiers-jours','confettis','billet-doux','a-table']){
  assert.ok(home.includes('/creer/modeles/'+slug));
  const html=await (await request('/creer/modeles/'+slug)).text();
  assert.ok(html.includes('Personnaliser gratuitement'));
  const r=await request('/creer/brouillons',new URLSearchParams({modele:slug}));
  const draft=r.headers.get('location');
  assert.match(draft,/^\/creer\/brouillons\/[\da-f-]+$/);
  const editor=await (await request(draft)).text();
  assert.ok(editor.includes('data-mys-guide-form'));
  const story=testStories[slug];
  const revision=story?await storyRoundTrip(draft,editor,slug,story):revisionFrom(editor);
  if(slug==='confettis'){
    assert.ok(html.includes('data-birthday-book'));
    await request('/assets/mys-confettis-nuit.webp');
    const original=new URLSearchParams({title:'La fête de Zoé',message:'Vous avez envie d’une fête chaleureuse pour les quarante ans de Zoé.',story:'Zoé fête ses quarante ans à 18 h au jardin avec ses amis.',location:'Le jardin',date:'2027-05-22',revision});
    const saved=await (await request(draft+'/enregistrer',original,true)).json();
    const proposal=await(await request(draft+'/reecrire',new URLSearchParams({revision:saved.revision}))).text();
    const params=new URLSearchParams();
    for(const field of ['revision','proposition','preuve']){
      const value=proposal.match(new RegExp('name="'+field+'" value="([^"]*)"'))?.[1];
      assert.ok(value);params.set(field,value.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
    }
    const before=await(await request(draft+'/apercu')).text();
    assert.ok(before.includes('Vous avez envie'));
    const accepted=await request(draft+'/accepter-texte',params);
    assert.equal(accepted.status,303);
    const after=await(await request(accepted.headers.get('location'))).text();
    assert.ok(!after.includes('Vous avez envie'));
    assert.ok(after.includes('birthday-scene--rendezvous'));
    assert.ok(after.includes('2027-05-22'));
    console.log('ANNIVERSAIRE_PROPOSITION_ACCEPTEE');
  }
  if(slug==='joyeuses-fetes'){
    assert.ok(html.includes('class="mf-album"'));
    assert.ok(html.includes('id="noel-page-famille"'));
    assert.ok(html.includes('href="#noel-page-dernier-mot"'));
    const response=await(await request(draft+'/conversation',JSON.stringify({step:'family',message:'Nous avons décoré le sapin avec nos enfants Hugo et Lou. Hugo a six ans et Lou a un an.',history:[]}),true)).json();
    assert.ok(response.patch.familyStory);
    assert.doesNotMatch(response.patch.familyStory,/premier Noël/i);
    const save=new URLSearchParams({title:'Joyeuses fêtes',revision,...response.patch});
    await request(draft+'/enregistrer',save,true);
    const preview=await(await request(draft+'/apercu')).text();
    assert.match(visibleText(preview),/Hugo|Lou|sapin/i);
    assert.ok(preview.includes('class="mf-album"'));
    console.log('NOEL_RECIT_VERIFIE');
  }
  if(slug!=='billet-doux')continue;
  const post=async(path,body)=>(await request(draft+path,JSON.stringify(body),true)).json();
  const opening='Pour mon amour, notre banc bleu près du lac. Je veux lui dire que je choisirais encore de m’asseoir à côté de lui.';
  let turn=await post('/conversation',{step:'opening',message:opening,history:[]});
  if(!turn.patch.message&&!turn.patch.story){
    assert.equal(turn.next,'detail');
    assert.ok(turn.reply);
    turn=await post('/conversation',{step:turn.next,message:'Je veux que tu écrives maintenant ma déclaration à partir de ce banc bleu au bord du lac.',history:[{role:'user',text:opening},{role:'assistant',text:turn.reply}]});
  }
  assert.ok(turn.patch.message||turn.patch.story);
  const save=new FormData();
  save.set('revision',editor.match(/name="revision" value="(\d+)"/)[1]);
  save.set('title','Notre banc');for(const [k,v] of Object.entries(turn.patch))save.set(k,v);
  const artwork=await sharp({create:{width:256,height:256,channels:3,background:'#17479a'}}).png().toBuffer();
  save.set('photo',new Blob([artwork],{type:'image/png'}),'bleu.png');
  const saved=await (await request(draft+'/enregistrer',save,true)).json();
  assert.equal(saved.hasPhoto,true);
  const direction=await post('/direction-photo',{slot:'photo',revision:saved.revision,consent:true});
  assert.ok(direction.caption);assert.ok(['ouverture','chapitre'].includes(direction.placement));
  save.delete('photo');save.set('revision',saved.revision);save.set('photoCaption',direction.caption);save.set('photoPlacement',direction.placement);
  await request(draft+'/enregistrer',save,true);
  const preview=await (await request(draft+'/apercu')).text();
  assert.ok(preview.includes('mys-photo-caption'));assert.ok(preview.includes('oc-billet-doux'));
}
assert.ok(illustratedDrafts>0,'Aucun choix IA de tableau et de lumière simultanément sauvegardé et visible sur les quatre créations');
console.log('SIX_MODELES_DIALOGUE_IMAGE_APERCU_VALIDES');
