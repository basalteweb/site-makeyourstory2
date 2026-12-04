import assert from 'node:assert/strict';
import {parse} from 'parse5';
import sharp from 'sharp';

// This scenario creates its own guest draft in the disposable test container.
assert.equal(process.env.APP_MODE,'test','Cette recette utilise uniquement le studio de test.');
assert.equal(process.env.CHECKOUT_ENABLED,'false','Le paiement doit être désactivé dans la recette.');
const origin='http://127.0.0.1:3000';
const cookies=new Map();
function issueCode(payload){
  const value=payload?.issueCode??payload?.error?.issueCode;
  return typeof value==='string'&&/^[a-z][a-z0-9_.-]{0,59}$/iu.test(value)?value:'';
}
async function errorDetail(res){
  const payload=await res.json().catch(()=>null);
  const message=payload?.error?.message??payload?.error??payload?.message;
  const code=issueCode(payload);
  if(typeof message!=='string'||!message.trim())return {code,detail:'aucun message d’erreur JSON'};
  const detail=message.replace(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[\w-]+|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\bsk-[\w-]+|\b(?:Bearer\s+|(?:cookie|token|key|password)\s*[:=]\s*)[^\s;]+|\b[\w-]{32,}\b/giu,'[masqué]')
    .replace(/\s+/gu,' ').trim().slice(0,200);
  return {code,detail};
}
async function request(path,body,studio=false,step=''){
  const headers={Cookie:[...cookies].map(([key,value])=>key+'='+value).join('; ')};
  if(body)headers.Origin=origin;
  if(studio)headers['X-Studio']='1';
  if(typeof body==='string')headers['Content-Type']='application/json';
  const res=await fetch(origin+path,{method:body?'POST':'GET',headers,body,redirect:'manual'});
  for(const entry of res.headers.getSetCookie()){
    const pair=entry.split(';')[0],equals=pair.indexOf('=');
    cookies.set(pair.slice(0,equals),pair.slice(equals+1));
  }
  if(!res.ok&&res.status!==303){
    const endpoint=path.split('/').at(-1).replace(/^[\da-f-]{36}$/iu,'éditeur');
    const {code,detail}=await errorDetail(res);
    const error=new Error([step,endpoint,'HTTP '+res.status,detail].filter(Boolean).join(' · '));
    error.issueCode=code||'HTTP_'+res.status;
    throw error;
  }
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
function privateNotes(controls){
  const field=controls.find(n=>attr(n,'name')==='winterNotes'&&attr(n,'type')==='hidden');
  assert.ok(field,'Le champ privé pour reprendre les souvenirs est absent du studio.');
  const result=JSON.parse(attr(field,'value')||'{}');
  assert.ok(result&&typeof result==='object'&&!Array.isArray(result),'Les notes privées sont illisibles.');
  return result;
}
const chapterKeys=['familyStory','decorStory'];
const narrative=['title','message','familyHeading','familyStory','decorHeading','decorStory','ending'];
const artFields=['artWorld','artLayout','artPace','artOrder'];
function readCard(html){
  const dom=descendants(parse(html));
  const card=dom.find(n=>hasClass(n,'mf-card'));
  assert.ok(card,'Carte de Noël absente de l’aperçu privé.');
  const nodes=descendants(card);
  assert.ok(!nodes.some(n=>['winterNotes','winterOriginalEdit','winterOriginals'].includes(attr(n,'name'))),'Les champs privés ne doivent jamais être inclus dans la carte.');
  const opening=content(nodes.find(n=>attr(n,'data-mys-label')==='Message de fêtes')).trim();
  const chapters=nodes.filter(n=>hasClass(n,'mf-memory-text')).map(n=>content(n).trim()).filter(Boolean);
  return {nodes,opening,chapters};
}
async function newStudio({legacy=false}={}){
  const created=await request('/creer/brouillons',new URLSearchParams({modele:'joyeuses-fetes',nouvelle:'1'}));
  assert.equal(created.status,303);
  const draft=created.headers.get('location');
  assert.match(draft,/^\/creer\/brouillons\/[\da-f-]+$/);
  const editor=descendants(parse(await(await request(draft)).text()));
  const fields=new URLSearchParams({title:'Joyeuses fêtes',revision:attr(editor.find(n=>attr(n,'name')==='revision'),'value')});
  assert.match(fields.get('revision'),/^\d+$/);
  const history=[],photoDecisions=new Set(),written=new Map(),notes=privateNotes(editor);
  fields.set('winterNotes',JSON.stringify(notes));
  if(!legacy){
    const originalEdit=editor.find(n=>attr(n,'name')==='winterOriginalEdit'&&attr(n,'type')==='hidden');
    assert.equal(attr(originalEdit,'value'),'{}','Le studio doit fournir un champ de modification vide pour les sources privées.');
    fields.set('winterOriginalEdit','{}');
  }
  const fieldValue=key=>(fields.get(key)||'').trim();
  const guideMayWrite=key=>written.has(key)?written.get(key)===fieldValue(key):!fieldValue(key);
  function eligibleForComposition(){
    const allowed=new Set(narrative.filter(key=>written.has(key)&&guideMayWrite(key)));
    if(fieldValue('title')==='Joyeuses fêtes')allowed.add('title');
    for(const key of ['message','ending'])if(!fieldValue(key)&&guideMayWrite(key))allowed.add(key);
    for(const key of chapterKeys){
      if(notes[key]&&guideMayWrite(key))allowed.add(key);
      const heading=key.replace('Story','Heading');
      if((fieldValue(key)||allowed.has(key))&&!fieldValue(heading)&&guideMayWrite(heading))allowed.add(heading);
    }
    return [...allowed];
  }
  async function save(form=fields,step='photo'){
    const saved=await(await request(draft+'/enregistrer',form,true,step)).json();
    assert.ok(saved.revision>Number(fields.get('revision')),'Le brouillon doit être enregistré.');
    fields.set('revision',String(saved.revision));
    if(!legacy)fields.set('winterOriginalEdit','{}');
    return saved;
  }
  async function turn(step,message,extra={}){
    const before=new Map(fields);
    const input={step,message,history:history.slice(-6),deferredStories:{...notes},photoDecisions:[...photoDecisions],...extra};
    const answer=await(await request(draft+'/conversation',JSON.stringify(input),true,step)).json();
    assert.equal(answer.mode,'openai','La recette doit interroger le guide réel.');
    assert.ok(answer.reply?.trim(),'Réponse du guide absente.');
    const sourceField=answer.originalField;
    if(!legacy&&sourceField){
      assert.ok(['message',...chapterKeys].includes(sourceField),'Emplacement de la source privée inconnu.');
      if((fields.get(sourceField)||'')===(before.get(sourceField)||''))
        fields.set('winterOriginalEdit',JSON.stringify({add:{field:sourceField,text:message},clear:[]}));
    }
    for(const [key,value] of Object.entries(answer.patch||{})){
      if(typeof value!=='string'||(fields.get(key)||'')!==(before.get(key)||''))continue;
      if(step==='finale'&&!input.eligible.includes(key)&&!artFields.includes(key))continue;
      if(chapterKeys.includes(key)&&value.trim())delete notes[key];
      fields.set(key,value);
      if(narrative.includes(key))written.set(key,value);
    }
    if(answer.deferredStory){
      const {field,source}=answer.deferredStory;
      assert.ok(chapterKeys.includes(field)&&typeof source==='string'&&source.trim(),'La note différée ne désigne pas un chapitre valide.');
      if(fieldValue(field)===(before.get(field)||'').trim()&&guideMayWrite(field))notes[field]=source.trim();
    }
    fields.set('winterNotes',JSON.stringify(notes));
    await save(fields,step);
    history.push({role:'user',text:message,step},{role:'assistant',text:answer.reply,step,needsDetail:Boolean(answer.needsDetail)});
    return answer;
  }
  async function compose({freshSession=false}={}){
    const reloadedEditor=descendants(parse(await(await request(draft)).text()));
    const persisted=privateNotes(reloadedEditor);
    assert.ok(Object.keys(notes).length===Object.keys(persisted).length&&Object.keys(notes).every(key=>notes[key]===persisted[key]),
      'La note privée doit survivre au rechargement de l’atelier.');
    const finalInput={eligible:eligibleForComposition(),history:history.filter(x=>x.role==='user'&&x.step!=='letters').slice(-6)};
    if(freshSession){
      const revision=attr(reloadedEditor.find(n=>attr(n,'name')==='revision'),'value');
      assert.equal(revision,fields.get('revision'),'La nouvelle session doit reprendre la dernière sauvegarde.');
      const originalEdit=reloadedEditor.find(n=>attr(n,'name')==='winterOriginalEdit');
      assert.equal(attr(originalEdit,'value'),'{}','Le serveur a réexposé une commande privée déjà traitée.');
      // No client copy of the account accompanies this request. The server
      // must recover the original even when an initial draft already exists.
      finalInput.history=[];
      finalInput.deferredStories={};
    }
    const composed=await turn('finale','Composer la carte',finalInput);
    const pendingError=new Error('Le guide a gardé une composition en attente.');
    pendingError.issueCode=issueCode(composed)||'COMPOSITION_EN_ATTENTE';
    assert.ok(!composed.compositionPending,pendingError);
    assert.ok(!Object.keys(notes).length,'Il reste un souvenir qui n’a pas été rédigé.');
    const finishedEditor=descendants(parse(await(await request(draft)).text()));
    assert.ok(!Object.keys(privateNotes(finishedEditor)).length,'La note du chapitre composé doit être retirée du brouillon.');
    return readCard(await(await request(draft+'/apercu')).text());
  }
  return {draft,editor,fields,photoDecisions,turn,save,compose};
}

const brief='Cette année, nous avons fait le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an.';
const normalized=text=>words(text).join(' ');
const ageExpressions=[
  ['six ans',/\bsix (?:ans?|printemps)\b|\bsix(?= et un (?:an|printemps)\b)/gu],
  ['un an',/\bun (?:petit |seul )?(?:an|printemps)\b|\b(?:douze|12) mois\b|\bun(?= et six (?:ans|printemps)\b)|\bune annee de vie\b/gu]
];

// These assertions apply to the two synthetic briefs here. Only the people
// making the card are identified; the size of its readership is unknown.
function assertAudience(prose){
  const count='(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|[0-9]+)';
  const numberedFriends=new RegExp('\\b(?:mes|nos|chers|cheres) '+count+' (?:amis|amies|invites|lecteurs)\\b','u');
  const directReaders=new RegExp('\\b(?:vous (?:tous les |toutes les |etes )?|(?:a|pour) tou(?:s|tes) les )'+count+'\\b(?! (?:etoiles?|voeux|vœux|pensees?|saisons?|coins|souhaits?|mots|baisers?)\\b)','u');
  assert.ok(!directReaders.test(normalized(prose))&&!numberedFriends.test(normalized(prose)),'La carte attribue aux destinataires un nombre qui n’a pas été confié.');
  for(const sentence of prose.split(/[.!?;…\n]+/u)){
    assert.doesNotMatch(normalized(sentence),/^(?:pour mes amis|pour nos amis|pour ma famille|pour notre famille)$/u,'La consigne de destinataire est imprimée comme une phrase du récit.');
  }
}
function factualPassages(prose){
  return prose.split(/[.!?;…\n]+|,\s*(?=mais |pourtant |en revanche )/iu).map(normalized)
    .map(text=>text.split(/\bcomme si\b/u)[0].trim()).filter(text=>text&&!/^(?:et )?(?:on dirait|j imagine|imaginons|je souhaite|nous souhaitons|pourvu que|j espere|puiss(?:e|ez|ent)|si seulement|je voudrais|nous voudrions)\b/u.test(text));
}
function assertGroundedBakingScene(prose){
  assertAudience(prose);
  for(const clause of factualPassages(prose)){
    assert.doesNotMatch(clause,/\b(?:tiroir (?:du|de notre|de son|d un|de la) (?:buffet|cuisine|vaisselier|commode|placard)|(?:dans|depuis|hors|au fond) (?:le|la|un|une|du|des|d un|de la|de son|de notre) (?:tiroir|buffet|placard|commode|grenier|vaisselier))\b/u,'Un lieu de rangement a été inventé pour le moule.');
    assert.doesNotMatch(clause,/\b(?:bords?|rebords?|contours?|metal|fer) (?:etaient |etait |sont |encore |un peu |legerement |deja |bien |tout |tres ){0,3}(?:terni|patine|cabosse|raye|rouille|noirci|ebreche)[es]*\b/u,'L’état physique du moule n’a pas été décrit.');
    assert.doesNotMatch(clause,/\b(?:me|nous) (?:l (?:a|avait) |a |avait )(?:alors |aussitot |simplement )?(?:tendu|passe|remis|donne)\b|\b(?:mon frere|il|elle) (?:me |nous )?(?:tendit|tendait|a tendu|a passe|passait|passa) (?:le|ce|son|notre) (?:moule|vieil emporte piece|vieux moule)\b/u,'Le frère et la narratrice n’ont décrit aucun geste de transmission du moule.');
  }
}

function assertGroundedTreeScene(prose){
  const scene=normalized(prose);
  assert.doesNotMatch(scene,/\bgestes? (?:n )?attrapent? pas (?:le )?meme morceau de (?:branches?|sapin)\b/u);
  assert.doesNotMatch(scene,/\b(?:ce contraste|cette difference)(?: la)? (?:qui |nous |la |nous a |qui nous a |m a |qui m a ){1,3}(?:touche|emu|bouleverse)[es]*\b/u);
  // Reject concrete, past actions with physical props. A thought, wish, or
  // image of the tree need not carry the factual burden of a reported gesture.
  assertAudience(prose);
  for(const clause of factualPassages(prose)){
    if(/\b(?:comme si|on dirait|j imagine|imaginons|je souhaite|nous souhaitons|pourvu que|j espere|puiss(?:e|ez|ent)|aurait|auraient|etoiles? (?:dans|plein) (?:nos|les|vos) yeux)\b/u.test(clause))continue;
    const action=/\b(?:a|ont|avons|avait|avaient|avions) (?:deja |doucement |soigneusement |fi[eè]rement )?(?:accroche|suspendu|attrape|pose|place|tendu|passe|saisi|choisi|decroche|casse|fait tomber|hisse|souleve|noue|deplace|mis|remis|touche|montre|pointe|installe)\b/u;
    const actor=/\b(?:je|j|il|ils|on|nous|garcons?|fils|aine|dernier|benjamin|cadet|enfants?|petit|petits|grand|grands|l un|l autre)\b/u;
    const present=/\b(?:il|ils|l aine|le grand|le plus petit|le cadet|le dernier|le benjamin|l un|l autre) (?:accroche|suspend|attrape|saisit|tend|hisse|pointe|pose|noue)\b/u;
    const child=/\b(?:grand|petit|aine|dernier|cadet|benjamin|fils|garcon|garcons|enfants?|il|ils|l un|l autre)\b/u;
    if(child.test(clause)){
      assert.doesNotMatch(clause,/\b(?:choisissai(?:t|ent)|choisit|choisissent|selectionnai(?:t|ent)|accrochai(?:t|ent)|suspendai(?:t|ent)|installai(?:t|ent)) (?:deja |soigneusement |l une apres l autre )?(?:les|ses|leurs|des|la|une|l) (?:boules?|etoiles?|guirlandes?|decorations?)\b/u,'Le choix et la pose des décorations ne sont pas attribués à un enfant dans le brief.');
      assert.doesNotMatch(clause,/\b(?:tendai(?:t|ent)|tend(?:ent)?|tendit|a tendu|ont tendu|avancai(?:t|ent)) (?:deja |tout doucement |doucement |en riant )?(?:les|ses|leurs|la|sa) (?:mains?|bras) (?:vers|pour (?:attraper|toucher))\b/u,'Un mouvement de l’enfant vers le sapin a été inventé.');
    }
    assert.doesNotMatch(clause,/\b(?:se passer|nous passer|nous passions|se passaient|nous sommes passe|se sont passe) (?:chacun |ensemble |l un a l autre )?(?:les|nos|leurs|des) (?:decorations?|ornements?|boules?|guirlandes?)\b/u,'Le passage des décorations de main en main n’a pas été confié.');
    const prop=/\b(?:boules?|etoiles?|guirlandes?|branches?|rubans?|ornements?|suspensions?|decoration|tabouret|escabeau)\b/u;
    assert.ok(!(prop.test(clause)&&(actor.test(clause)&&action.test(clause)||present.test(clause))),'Un geste matériel précis a été attribué au souvenir sans avoir été confié.');
    assert.doesNotMatch(clause,/\b(?:a|ont|avons|avait|avaient|avions) (?:tendu les bras|pointe du doigt|tape (?:dans|des) (?:les )?mains|grimp[eé] sur la chaise|hausse (?:sur )?la pointe des pieds)\b/u);
  }
}

async function checkTree(context){
  const {draft,editor,fields,photoDecisions,turn,save,compose}=await newStudio();
  context.treeDraft=draft;
  const recipient=await turn('opening','Pour mes amis.');
  assert.equal(recipient.next,'family');
  const memory=await turn(recipient.next,brief);
  assert.equal(memory.originalField,'familyStory','Le guide doit attacher le témoignage au souvenir familial.');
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

  const {nodes,opening,chapters}=await compose();
  console.log('NOEL_OUVERTURE_FICTIVE',JSON.stringify(opening));
  console.log('NOEL_SOUVENIR_FICTIF',JSON.stringify(chapters.join('\n\n')));
  assert.ok(opening&&chapters.length,'Il faut des vœux et au moins un souvenir distinct.');
  const ending=nodes.filter(n=>hasClass(n,'mf-ending')).map(n=>content(n).trim()).filter(Boolean);
  const headings=nodes.filter(n=>['h1','h2'].includes(n.tagName)).map(content);
  const captions=nodes.filter(n=>hasClass(n,'mys-photo-caption')).map(content);
  const parts=[opening,...chapters,...ending];
  const chapterText=normalized(chapters.join(' '));
  const openingText=normalized(opening);
  const allCardCopy=[...parts,...headings,...captions].map(normalized);
  // Count concrete age expressions, including a shared unit (“six et un an”).
  // Wishes referring to the coming years contain no such age.

  for(const [age,expression] of ageExpressions){
    const count=text=>[...text.matchAll(expression)].length;
    for(const field of ['message','ending']){
      assert.equal(count(normalized(fields.get(field)||'')),0,age+' est déjà écrit dans le champ enregistré '+field+'.');
    }
    assert.equal(count(chapterText),1,age+' doit être dit une fois dans le souvenir.');
    assert.equal(allCardCopy.reduce((total,part)=>total+count(part),0),1,age+' doit rester dans le souvenir, y compris à la dernière page.');
  }
  assert.match(chapterText,/\b(?:sapin|arbre)\b/,'Le sapin a disparu du souvenir.');
  for(const section of [...parts,...headings])assertGroundedTreeScene(section);
  assert.match(openingText,/\b(?:vous|vos|votre|votres|votre famille|mes amis|nos amis|chers amis|les amis|a tous|a chacun|joyeux noel|bonnes fetes|belles fetes)\b/u,'Les vœux doivent s’adresser aux amis.');
  assert.doesNotMatch(openingText,/\b(?:nos|mes|les) (?:deux|2) (?:fils|garcons?|enfants?|petits)\b|\b(?:aine|grand)\b.{0,90}\b(?:cadet|benjamin|plus jeune|petit dernier)\b/u,'L’ouverture énumère déjà les enfants du chapitre.');
  const tree=/\b(?:sapin|arbre|branches?|guirlandes?)\b/u;
  const retellsScene=/\b(?:nous (?:avons|avions) fait|on a fait|reunis|rassembles|installe|decore|orne|prepare|fait le sapin|accroch[a-z]*|notre aine|notre cadet|nos fils|nos garcons)\b/u;
  assert.ok(!(tree.test(openingText)&&retellsScene.test(openingText)),'Les vœux recommencent le récit du sapin.');
  assert.ok([...chapterText.matchAll(/\bau milieu de nous\b/gu)].length<2,'Le chapitre répète « au milieu de nous ».');
  assert.doesNotMatch(chapterText,/\bsans en faire trop\b/u);
  assert.doesNotMatch(chapterText,/\b(?:dans (?:cette|la|une) annexe|(?:ce chapitre|ce passage|cette annexe) (?:raconte|explique|illustre|montre)|comme (?:nous l avons|on l a) (?:deja )?(?:dit|raconte) (?:plus haut|avant|sur la page precedente)|sur (?:la|cette) (?:photo|image) (?:jointe )?(?:on (?:voit|retrouve)|vous (?:voyez|retrouvez)))\b/u,'Le souvenir doit être raconté directement au lecteur.');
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
}

async function checkBaking(context){
  const bakingBrief='À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.';
  const baking=await newStudio();
  assert.notEqual(baking.draft,context.treeDraft,'Les deux familles doivent avoir des brouillons distincts.');
  const family=await baking.turn('opening','Pour ma famille.');
  assert.equal(family.next,'family');
  const bakingTurn=await baking.turn(family.next,bakingBrief);
  assert.equal(bakingTurn.originalField,'familyStory','Le témoignage doit être mémorisé avant la fermeture du studio.');
  if(bakingTurn.photoOffer?.slot)baking.photoDecisions.add(bakingTurn.photoOffer.slot);
  const otherCard=await baking.compose({freshSession:true});
  assert.ok(otherCard.opening&&otherCard.chapters.some(Boolean),'La deuxième carte a besoin de vœux et d’un récit.');
  const otherText=otherCard.chapters.join(' ');
  console.log('NOEL_MOULE_OUVERTURE_FICTIVE',JSON.stringify(otherCard.opening));
  console.log('NOEL_MOULE_SOUVENIR_FICTIF',JSON.stringify(otherText));
  const bakingStory=normalized(otherText);
  assert.match(bakingStory,/\b(?:moule|emporte piece|decoupoir)s?\b/u,'Le moule à biscuits doit rester dans le souvenir.');
  assert.match(bakingStory,/\b(?:lune|lunaire)s?\b/u,'La forme de lune doit rester dans le souvenir.');
  assert.match(bakingStory,/\b(?:grand mere|grand maman|mamie|mamy|aieule)\b/u,'La grand-mère doit rester dans le souvenir.');
  const otherEnding=otherCard.nodes.filter(n=>hasClass(n,'mf-ending')).map(content);
  const otherTitle=otherCard.nodes.filter(n=>['h1','h2'].includes(n.tagName)).map(content);
  for(const part of [otherCard.opening,...otherCard.chapters,...otherEnding,...otherTitle]){
    assertGroundedBakingScene(part);
    assert.doesNotMatch(normalized(part),/\bsapin\b|\b(?:deux|2) (?:fils|garcons)\b/u,'La deuxième carte a récupéré une scène étrangère.');
    assert.ok(!normalized(part).includes(normalized(bakingBrief).replace(/^a noel /u,'')),'Une phrase entière du brief a été recopiée, avec son sujet et son verbe.');
  }
}

async function checkOldDraft(){
  const old=await newStudio({legacy:true});
  const oldOpening='Autour du sapin, nous avons pris notre place avec nos deux fils, et déjà la maison semblait tenir ensemble. Mes amis, que cette image vous accompagne comme une lumière partagée, au milieu des branches et des gestes que l’on fait à plusieurs mains.\n\n'+brief+
    '\n\nRien de plus, et pourtant tout est là : le temps de se retrouver, de préparer ensemble, de voir Noël commencer avant la fin des guirlandes. L’arbre garde cette trace comme une page qu’on relit du bout des doigts.';
  for(const [field,value] of Object.entries({title:'Sapin en famille',audience:'mes amis',message:oldOpening,familyHeading:'Ceux qui comptent',familyStory:brief}))old.fields.set(field,value);
  const oldSaved=await old.save(old.fields,'ancien brouillon');
  function controlValue(controls,name){
    const control=controls.find(n=>attr(n,'name')===name);
    return attr(control,'value')??content(control);
  }
  const before=descendants(parse(await(await request(old.draft)).text()));
  assert.ok(controlValue(before,'message')===oldOpening&&controlValue(before,'familyStory')===brief,'Le brouillon doit contenir l’ancien texte redondant.');
  const proposal=descendants(parse(await(await request(old.draft+'/reecrire',new URLSearchParams({revision:String(oldSaved.revision)}),true,'ancien brouillon')).text()));
  const accept=proposal.find(n=>n.tagName==='form'&&attr(n,'action')===old.draft+'/accepter-texte');
  assert.ok(accept,'La réécriture doit présenter une proposition à accepter.');
  const approved=new URLSearchParams();
  for(const name of ['revision','proposition','preuve']){
    const value=controlValue(descendants(accept),name);
    assert.ok(value,'Champ absent de la proposition de réécriture : '+name);
    approved.set(name,value);
  }
  const waiting=descendants(parse(await(await request(old.draft)).text()));
  assert.ok(controlValue(waiting,'message')===oldOpening&&controlValue(waiting,'familyStory')===brief,'La préparation de la proposition a modifié le brouillon.');
  const accepted=await request(old.draft+'/accepter-texte',approved,true,'ancien brouillon');
  assert.equal(accepted.status,303);
  assert.equal(accepted.headers.get('location'),old.draft+'/apercu');
  const revised=readCard(await(await request(old.draft+'/apercu')).text());
  const rewrittenEditor=descendants(parse(await(await request(old.draft)).text()));
  const revisedFields=['message','familyStory','decorStory','ending','title','familyHeading','decorHeading'].map(key=>normalized(controlValue(rewrittenEditor,key)));
  const revisedChapters=normalized(revised.chapters.join(' '));
  const revisedEnding=revised.nodes.filter(n=>hasClass(n,'mf-ending')).map(content);
  const revisedParts=[revised.opening,...revised.chapters,...revisedEnding].map(normalized);
  assert.ok(revised.opening&&revised.chapters.length,'La nouvelle version doit avoir une ouverture et un souvenir.');
  for(const [age,expression] of ageExpressions){
    const occurrences=text=>[...text.matchAll(expression)].length;
    assert.equal(occurrences(revisedChapters),1,age+' doit être dit une fois dans le souvenir réécrit.');
    for(const values of [revisedFields,revisedParts])assert.equal(values.reduce((total,t)=>total+occurrences(t),0),1,'Double mention ou perte de '+age+' après acceptation.');
  }
  for(const text of [...revisedFields,...revisedParts])assert.ok(!text.includes(normalized(brief)),'La phrase brute est revenue dans l’ancien brouillon après acceptation.');
  for(const key of ['message','familyStory','decorStory','ending','title','familyHeading','decorHeading'])assertGroundedTreeScene(controlValue(rewrittenEditor,key));
  for(const part of [revised.opening,...revised.chapters,...revisedEnding])assertGroundedTreeScene(part);
}

const scenarios=[['sapin',checkTree],['moule',checkBaking],['ancien-brouillon',checkOldDraft]];
const failures=[];
const context={};
for(const [name,run] of scenarios){
  try{
    await run(context);
  }catch(error){
    const code=issueCode(error)||error?.code||'ERREUR';
    const message=String(error?.message||error).split('\n',1)[0].slice(0,250);
    failures.push({name,code,message});
  }
}
console.log('NOEL_BILAN',scenarios.length-failures.length+'/'+scenarios.length,
  scenarios.map(([name])=>name+' '+(failures.some(f=>f.name===name)?'ÉCHEC':'OK')).join(' · '));
for(const {name,code,message} of failures)console.error('NOEL_ECHEC',name,'['+code+']',message);
if(failures.length)process.exitCode=1;
