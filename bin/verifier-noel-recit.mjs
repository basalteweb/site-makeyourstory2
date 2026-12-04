import assert from 'node:assert/strict';
import {parse} from 'parse5';
import sharp from 'sharp';

// This scenario creates its own guest draft in the disposable test container.
assert.equal(process.env.APP_MODE,'test','Cette recette utilise uniquement le studio de test.');
assert.equal(process.env.CHECKOUT_ENABLED,'false','Le paiement doit être désactivé dans la recette.');
const origin='http://127.0.0.1:3000';
const cookies=new Map();
async function request(path,body,studio=false){
  const headers={Cookie:[...cookies].map(([key,value])=>key+'='+value).join('; ')};
  if(body)headers.Origin=origin;
  if(studio)headers['X-Studio']='1';
  if(typeof body==='string')headers['Content-Type']='application/json';
  const res=await fetch(origin+path,{method:body?'POST':'GET',headers,body,redirect:'manual'});
  for(const entry of res.headers.getSetCookie()){
    const pair=entry.split(';')[0],equals=pair.indexOf('=');
    cookies.set(pair.slice(0,equals),pair.slice(equals+1));
  }
  assert.ok(res.ok||res.status===303,path.split('/').at(-1)+' HTTP '+res.status);
  return res;
}
const attr=(node,name)=>node?.attrs?.find(item=>item.name===name)?.value;
const hasClass=(node,value)=>(attr(node,'class')||'').split(/\s+/).includes(value);
const descendants=node=>[node,...(node.childNodes||[]).flatMap(descendants)];
const content=node=>node?.nodeName==='#text'?node.value:(node?.childNodes||[]).map(content).join('');
function photoPage(picture){
  let node=picture?.parentNode;
  while(node&&!hasClass(node,'mf-album-page'))node=node.parentNode;
  return node;
}
function words(text){
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\b6\b/g,'six').replace(/\b1\b/g,'un').match(/[\p{L}\p{N}]+/gu)||[];
}
function sharedRun(a,b){
  const left=words(a),right=words(b);
  let best=0;
  let previous=new Array(right.length+1).fill(0);
  for(const word of left){
    const row=[0];
    for(let i=0;i<right.length;i++){
      const n=word===right[i]?previous[i]+1:0;
      row.push(n);best=Math.max(best,n);
    }
    previous=row;
  }
  return best;
}
const brief='Cette année, nous avons fait le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an.';
const created=await request('/creer/brouillons',new URLSearchParams({modele:'joyeuses-fetes',nouvelle:'1'}));
assert.equal(created.status,303);
const draft=created.headers.get('location');
assert.match(draft,/^\/creer\/brouillons\/[\da-f-]+$/);
const editor=descendants(parse(await(await request(draft)).text()));
const fields=new URLSearchParams({title:'Joyeuses fêtes',revision:attr(editor.find(n=>attr(n,'name')==='revision'),'value')});
assert.match(fields.get('revision'),/^\d+$/);
const history=[],photoDecisions=new Set(),written=new Set();
async function save(form=fields){
  const saved=await(await request(draft+'/enregistrer',form,true)).json();
  assert.ok(saved.revision>Number(fields.get('revision')),'Le brouillon doit être enregistré.');
  fields.set('revision',String(saved.revision));
  return saved;
}
async function turn(step,message,extra={}){
  const input={step,message,history,photoDecisions:[...photoDecisions],...extra};
  const answer=await(await request(draft+'/conversation',JSON.stringify(input),true)).json();
  assert.equal(answer.mode,'openai','La recette doit interroger le guide réel.');
  assert.ok(answer.reply?.trim(),'Réponse du guide absente.');
  for(const [key,value] of Object.entries(answer.patch||{})){
    fields.set(key,value);written.add(key);
  }
  await save();
  history.push({role:'user',text:message,step},{role:'assistant',text:answer.reply,step,needsDetail:Boolean(answer.needsDetail)});
  return answer;
}
const recipient=await turn('opening','Pour mes amis.');
assert.equal(recipient.next,'family');
const memory=await turn(recipient.next,brief);
const offer=memory.photoOffer;
assert.ok(offer?.question,'Une scène vécue avec le sapin appelle une proposition de photo.');
assert.ok(['photo','venue_photo'].includes(offer.slot),'Emplacement photographique inconnu.');
assert.match(words(offer.question).join(' '),/sapin|arbre|deco|ornement|famille|enfants?|fils|gar[çc]ons?|tous (?:les )?(?:deux|quatre|4)|ensemble/u,
  'La proposition doit désigner ce souvenir ou les personnes présentes.');
const slot=offer.slot;
photoDecisions.add(slot);
assert.ok(editor.some(n=>n.tagName==='input'&&attr(n,'type')==='file'&&attr(n,'name')===slot));

const treeSvg='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="420" viewBox="0 0 360 420">'+
  '<rect width="360" height="420" fill="#efe9dc"/><rect x="163" y="338" width="34" height="45" fill="#825a3f"/>'+
  '<path fill="#185749" d="M180 48l-69 99h32l-62 94h34L52 344h256l-63-103h34l-62-94h32z"/>'+
  '<path fill="#e5b243" d="m180 28 5 13 14 1-11 9 4 14-12-8-12 8 4-14-11-9 14-1z"/>'+
  '<g fill="#e2af45"><circle cx="160" cy="145" r="8"/><circle cx="205" cy="190" r="9"/><circle cx="131" cy="251" r="9"/><circle cx="231" cy="285" r="9"/></g></svg>';
const photo=await sharp(Buffer.from(treeSvg)).png().toBuffer();
const upload=new FormData();
for(const [key,value] of fields)upload.set(key,value);
upload.set('christmasPhotoChapter',slot);
upload.set(slot,new Blob([photo],{type:'image/png'}),'sapin-de-recette.png');
const saved=await save(upload);
assert.equal(saved[slot==='photo'?'hasPhoto':'hasVenuePhoto'],true);
const photoUrl=draft+(slot==='photo'?'/photo.webp':'/decor.webp');
const receivedPhoto=descendants(parse(saved.html)).find(n=>n.tagName==='img'&&attr(n,'src')===photoUrl);
assert.ok(photoPage(receivedPhoto),'Dès la réception, le sapin doit illustrer le souvenir, avant toute analyse facultative.');
const response=await request(photoUrl);
assert.match(response.headers.get('content-type')||'',/^image\/webp/);
const metadata=await sharp(Buffer.from(await response.arrayBuffer())).metadata();
assert.deepEqual([metadata.format,metadata.width,metadata.height],['webp',360,420]);
const direction=await(await request(draft+'/direction-photo',JSON.stringify({slot,revision:saved.revision,consent:true,placement:'chapitre'}),true)).json();
assert.equal(direction.placement,'chapitre','La demande du guide associait cette photo au souvenir.');
assert.match(words(direction.caption).join(' '),/sapin|arbre|conifere|etoile|boules?|ornements?|decorations?/,'La légende décrit la scène synthétique.');
const prefix=slot==='photo'?'photo':'venue';
fields.set(prefix+'Caption',direction.caption);fields.set(prefix+'Placement',direction.placement);
await save();

const narrative=['title','message','familyHeading','familyStory','decorHeading','decorStory','ending'];
const eligible=narrative.filter(key=>written.has(key)||['title','message','ending'].includes(key)||
  (key==='familyHeading'&&fields.get('familyStory'))||(key==='decorHeading'&&fields.get('decorStory')));
await turn('finale','Composer la carte',{eligible,history:history.filter(x=>x.role==='user'&&x.step!=='letters').slice(-6)});
const dom=descendants(parse(await(await request(draft+'/apercu')).text()));
const card=dom.find(n=>hasClass(n,'mf-card'));
assert.ok(card,'Carte de Noël absente de l’aperçu privé.');
const nodes=descendants(card);
const opening=content(nodes.find(n=>attr(n,'data-mys-label')==='Message de fêtes')).trim();
const chapters=nodes.filter(n=>hasClass(n,'mf-memory-text')).map(n=>content(n).trim()).filter(Boolean);
console.log('NOEL_OUVERTURE_FICTIVE',JSON.stringify(opening));
console.log('NOEL_SOUVENIR_FICTIF',JSON.stringify(chapters.join('\n\n')));
assert.ok(opening&&chapters.length,'Il faut des vœux et au moins un souvenir distinct.');
const ages=words(chapters.join(' ')).join(' ');
assert.match(ages,/\bsix (?:ans|et (?:un|une))\b/,'Les six ans du fils aîné sont absents du souvenir.');
assert.match(ages,/\bun (?:petit |seul )?an\b|\bune (?:annee|bougie)\b/,'L’âge du plus jeune est absent du souvenir.');
assert.match(ages,/\bsapin\b|\barbre\b/,'Le sapin a disparu du souvenir.');
assert.match(words(opening).join(' '),/\b(?:vous|vos|votre|amis|amitie|joyeux|joyeuses|heureux|belles fetes|bonnes fetes|tendres fetes)\b/,'Les vœux doivent s’adresser aux amis.');
const parts=[opening,...chapters];
for(let i=0;i<parts.length;i++){
  assert.ok(sharedRun(parts[i],brief)<12,'Une page recycle une longue suite du brief brut.');
  for(let j=0;j<i;j++)assert.ok(sharedRun(parts[i],parts[j])<9,'Deux pages réutilisent le même passage.');
}
const cardProse=parts.join('\n');
assert.doesNotMatch(words(cardProse).join(' '),/\b(?:premier|1er) noel\b/,'Un enfant de 1 an ne vit pas nécessairement son premier Noël.');
assert.doesNotMatch(cardProse,/\b(?:s’appelle(?:nt)?|s'appelle(?:nt)?|prénommé(?:s|e|es)?)\b/iu);
const knownCapitals=new Set(['Noël','Joyeux','Joyeuses','Bonnes','Fêtes','Décembre','Amis','Chers']);
for(const match of cardProse.matchAll(/(?<=[\p{Ll}\p{N}])\s+([\p{Lu}][\p{Ll}]{2,})\b/gu)){
  assert.ok(knownCapitals.has(match[1]),'Nom propre non fourni dans la carte de recette : '+match[1]);
}
assert.doesNotMatch(cardProse,/(?:^|[.!?]\s+)[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,}\s*,\s*(?:(?:du haut de ses|âgé de)\s+)?(?:six|6|un|1)\s+ans?\b/u,'Un prénom ne doit pas être inventé devant un âge.');
const pictures=nodes.filter(n=>n.tagName==='img'&&attr(n,'src')===photoUrl);
assert.equal(pictures.length,1,'Le sapin doit apparaître une seule fois dans la carte.');
assert.equal(attr(pictures[0],'alt'),direction.caption);
const page=photoPage(pictures[0]);
assert.ok(page,'La photo du sapin doit se trouver dans un feuillet de souvenir.');
const pageNodes=descendants(page);
const photoStory=content(pageNodes.find(n=>hasClass(n,'mf-memory-text')));
assert.match(words(photoStory).join(' '),/\b(?:sapin|arbre)\b/,'La photo doit accompagner le passage qui évoque le sapin.');
assert.ok(pageNodes.some(n=>hasClass(n,'mys-photo-caption')&&content(n)===direction.caption),'La légende doit être lisible auprès de la photo.');
console.log('NOEL_RECIT_REECRIT_DEUX_AGES_VOEUX_SOUVENIR_ET_PHOTO_VALIDES');
