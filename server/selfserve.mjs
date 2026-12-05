import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import multer from 'multer';
import sharp from 'sharp';
import { addHistory, customerByEmail, many, one } from './db.mjs';
import { assert, checked, cookies, dateValue, digest, emailAddress, integer, mac, privatePage, sameToken, token, uuid, validToken, value } from './common.mjs';
import { limited, loginMail } from './auth.mjs';
import { queueMail } from './mail.mjs';
import { cleanWinterNotes, storyMode, storySteps, storyTurnInput, storyTurn } from './story-dialogue.mjs';
import { area, btn, check, draftsPath, escapeHtml as e, euro, field, hidden, page, panel, post, submit, time } from './ui.mjs';

import { collectionCover, templates } from './selfserve-catalogue.mjs';
import {occasions,renderOccasion} from './occasion-designs.mjs';
import {occasionArtFields} from './occasion-art.mjs';
import {occasionTurn,photoDirection,detailSteps,initialQuestion} from './occasion-guide.mjs';
import {cleanOccasionMemory} from './occasion-conversation.mjs';
import {hasDraftRewriteText,proposeDraftRewrite} from './occasion-rewrite.mjs';
import {cleanArt, artFields} from './fetes-art.mjs';

const photoUpload=multer({ storage:multer.memoryStorage(),limits:{fileSize:8*1024*1024,files:2,fields:32,fieldSize:20*1024} }).fields([{name:'photo',maxCount:1},{name:'venue_photo',maxCount:1}]);
async function cleanPhoto(file) {
  if(!file) return null;
  let converted;
  try {
    const source=sharp(file.buffer,{limitInputPixels:40000000,failOn:'error'});
    const {format}=await source.metadata();
    if(['jpeg','png','webp','heif','avif'].includes(format)) {
      // Orientation is applied before the output is resized and re-encoded without EXIF.
      converted=await source.rotate().resize(1800,1800,{fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
    }
  } catch { /* Let the validation error explain unsupported content safely. */ }
  return assert(converted?.length>0&&converted,400,'Choisissez une photo JPG, PNG, WebP ou AVIF lisible de 8 Mo maximum. Si une photo iPhone ne s’ouvre pas, exportez-la en JPG.');
}
const productOf = (slug) => assert(Object.hasOwn(templates, slug) && templates[slug],404,'Ce modèle n’est pas disponible.');
const browserName = (config) => config.live ? '__Host-mys_drafts' : 'mys_drafts';
export const draftReturnName = (config) => config.live ? '__Host-mys_draft_return' : 'mys_draft_return';
const cookieOptions = (config) => ({ httpOnly:true, secure:config.live, sameSite:'lax', path:'/' });
const pathTo = (id) => `/creer/brouillons/${id}`;
const maxOpenDrafts = 8;
const publicTo = (key) => `/i/${key}`;
const photoTwoName = template => template==='joyeuses-fetes'?'decor.webp':'lieu.webp';
const originalFields=['message','familyStory','decorStory'];
const originalText=text=>typeof text==='string'?Array.from(text.trim().normalize('NFC')).slice(0,2000).join(''):'';
const originalWords=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const winterChoices=new Set(Object.values(storySteps).flatMap(step=>(step.choices||[]).flat().map(originalWords)));

function isWinterAccount(field,text){
  if(!originalFields.includes(field)||!text)return false;
  const words=originalWords(text);
  if(words.split(' ').length<3&&!/^(?:chez|avec) [\p{L}]+$/u.test(words)||winterChoices.has(words))return false;
  if(/^(?:oui|non|non merci|c est tout|c est bon|rien de plus|pas d autre (?:detail|souvenir)|aucun autre (?:detail|souvenir)|je (?:ne )?sais (?:pas|plus)|je n ai (?:plus )?(?:rien|pas d idee)|j ai fini|je passe|on (?:passe|continue)|pour (?:mes|nos|les) amis|pour (?:ma|notre) famille)$/.test(words))return false;
  if(/^(?:passer|terminer|composer|voir|ouvrir|reecrire|reformuler|proposez moi|je veux (?:voir|terminer)|je (?:te |vous |l )?ai deja dit)\b/.test(words)||
     /\b(?:prendre|ajouter|envoyer|remplacer|changer|retirer) (?:une |la |ma |cette |de |d )?(?:photo|image)\b/.test(words))return false;
  if(/^(?:c est (?:tout|bon)|non merci|je (?:ne )?sais pas|je n ai (?:aucun|aucune|pas d? ?autre|pas d idee)|pas (?:de photo|d autre detail)|j ai (?:fini|deja (?:dit|repondu))|d accord|je voudrais (?:voir|une carte)|fais (?:le|la) (?:carte|pour moi))\s*(?:merci|pour moi|c est tout|ca me va)?$/.test(words))return false;
  if(field==='message'){
    // At opening the guide also asks for the recipient and the preferred tone.
    // Neither a recipient alone nor a wish to delegate is a remembered scene.
    return /\b(?:avons|avions|sommes|allons|prepar\w*|decor\w*|accroch\w*|fabr\w*|chaque annee|cette annee|l an dernier|ce matin|hier|[0-9]+ ans?|est ne|s appelle|a choisi|ont choisi|j ai|on a|on va)\b/u.test(words);
  }
  return true;
}

function boundedOriginals(items){
  const distinct=[...new Set(items.map(originalText).filter(Boolean))];
  return distinct.length<=4?distinct:[distinct[0],...distinct.slice(-3)];
}

function updateWinterOriginals(before,after,change,fromStudio){
  const originals={};
  for(const field of originalFields){
    // Older drafts have no provenance for finished prose or deferred notes.
    const stored=before.winterOriginals?.[field];
    if(Array.isArray(stored)&&stored.length)originals[field]=boundedOriginals(stored);
  }
  let edit;
  if(fromStudio&&typeof change==='string'&&change.length<=12000){try{edit=JSON.parse(change);}catch{}}
  if(!edit||typeof edit!=='object'||Array.isArray(edit)){
    // Old clients and native form submissions have no guided-write metadata.
    for(const field of originalFields)if((before[field]||'')!==(after[field]||''))delete originals[field];
    return originals;
  }
  for(const field of originalFields)if(Array.isArray(edit.clear)&&edit.clear.includes(field))delete originals[field];
  const field=edit.add?.field;
  const text=originalText(edit.add?.text);
  if(isWinterAccount(field,text))originals[field]=boundedOriginals([...(originals[field]||[]),text]);
  return originals;
}

export const monthsFor = async (tx) => integer((await one(tx,"select value from settings where key='publication_months'"))?.value || '12',1,60);
const fields = (data, template) => ({
  title:value(data.title,76,true), message:value(data.message,650), signature:value(data.signature,72),
  date:dateValue(data.date), location:value(data.location,110),
  photoCaption:value(data.photoCaption,150),venueCaption:value(data.venueCaption,150),
  photoPlacement:['ouverture','chapitre'].includes(data.photoPlacement)?data.photoPlacement:'',
  venuePlacement:['ouverture','chapitre'].includes(data.venuePlacement)?data.venuePlacement:'',
  ...(template!=='joyeuses-fetes' ? {
    ...occasionArtFields(template,data),
    story:value(data.story,1600), program:value(data.program,1400), address:value(data.address,220), details:value(data.details,1200)
  } : template==='joyeuses-fetes'?{
    ...cleanArt(data), audience:['mes amis','ma famille'].includes(data.audience)?data.audience:'', familyHeading:value(data.familyHeading,64), familyStory:value(data.familyStory,600), decorHeading:value(data.decorHeading,64), decorStory:value(data.decorStory,550),
    elvesNote:value(data.elvesNote,700), santaNote:value(data.santaNote,850), ending:value(data.ending,150)
  } : {})
});
export function pruneSelfserveDrafts(db) {
  return db.query(`delete from selfserve_drafts d where d.updated_at < now() - interval '30 days'
    and not exists (select 1 from selfserve_purchases p where p.draft_id=d.id)`);
}

async function renderDesign(slug, c, classic = false) {
  if(c.winterOriginals){c={...c};delete c.winterOriginals;}
  const captions=new Map([[c.photoUrl,c.photoCaption],[c.venuePhotoUrl,c.venueCaption]].filter(([url,caption])=>url&&caption));
  const winterPages=slug==='joyeuses-fetes'&&c.winterStoryEdition===true;
  if(!winterPages&&(c.photoPlacement==='chapitre'&&c.venuePlacement!=='chapitre'||c.venuePlacement==='ouverture'&&c.photoPlacement!=='ouverture')){
    c={...c,photoUrl:c.venuePhotoUrl,venuePhotoUrl:c.photoUrl};
  }
  const renderer = Object.hasOwn(occasions,slug)?data=>renderOccasion(slug,data):slug === 'eternite'
    ? (await import('./template-eternite.mjs')).renderEternite
    : (await import(classic ? './template-joyeuses-fetes-classique.mjs' : './template-joyeuses-fetes.mjs')).renderFetes;
  const html=renderer(c);
  const captioned=new Set();
  return html.replace(/<img\b[^>]*>/gi,tag=>{
    const url=tag.match(/\bsrc="([^"]+)"/)?.[1];
    if(!captions.has(url)||captioned.has(url))return tag;
    captioned.add(url);
    return tag.replace(/ alt="[^"]*"/,' alt="'+e(captions.get(url))+'"')+'<span class="mys-photo-caption">'+e(captions.get(url))+'</span>';
  });
}
const previewBody = (markup, isPrivate) => isPrivate
  ? `<div class="mys-private-render"><div class="mys-private-render__body">${markup}</div><span class="mys-preview-imprint" aria-hidden="true"></span></div>`
  : markup;
const blankPreview = '<p>Ajoutez un titre pour voir apparaître votre création.</p>';
async function renderPreview(slug, c, photoUrl, isPrivate = true, venuePhotoUrl = null, inline = false, classic = false) {
  if(slug==='joyeuses-fetes'&&isPrivate)c={...c,decorHeading:c.decorHeading??'',festiveMoments:true,immersiveEdition:true};
  return c.title ? previewBody(await renderDesign(slug,{
    ...c,edition2026:c.edition2026 ?? (slug!=='joyeuses-fetes'||!classic),
    winterStoryEdition:c.winterStoryEdition ?? (slug==='joyeuses-fetes'&&isPrivate&&!classic),
    photoUrl,venuePhotoUrl,cinemaOpen:inline
  },classic),isPrivate) : blankPreview;
}
const editionSheets={
  eternite:'mariage',confettis:'fete','a-table':'fete','premiers-jours':'intime','billet-doux':'intime','joyeuses-fetes':'noel'
};
const editionStyles=slug=>['mys-edition','mys-edition-'+editionSheets[slug],'mys-edition-studio']
  .map(sheet=>`<link rel="stylesheet" href="/assets/${sheet}.css?v=${['mys-edition-noel','mys-edition-studio'].includes(sheet)?'2':'1'}">`).join('');
const shell = (title, body, slug, options={}) => page(title,body,options).replace('</head>',
  `<link rel="stylesheet" href="/assets/mys-selfserve.css?v=maison-1">${slug ? `<link rel="stylesheet" href="${productOf(slug).css}">` : ''}<link rel="stylesheet" href="/assets/mys-atelier.css?v=maison-1">${slug?editionStyles(slug):''}<script defer src="/assets/mys-selfserve.js?v=recit-noel-2"></script></head>`);

export function selfserveRoutes(router,{ db, config, stripe, auth }) {
  const pilotRequired = () => process.env.MYS_DIALOGUE_PILOT_REQUIRED === 'true';
  const pilotCode = () => process.env.MYS_DIALOGUE_PILOT_TOKEN || '';
  const pilotName = config.live ? '__Host-mys_atelier' : 'mys_atelier';
  const pilotProof = () => mac(config.secret,`mys-dialogue-pilot:${pilotCode()}`);
  const modeFor = req => !pilotRequired() || (validToken(pilotCode()) && sameToken(cookies(req)[pilotName],pilotProof())) ? storyMode() : null;
  const inPilot = req => pilotRequired() && Boolean(modeFor(req));
  const classicFor = req => pilotRequired() && !inPilot(req);
  const pilotPath='/creer/atelier-test';
  router.get(pilotPath,(req,res)=>{
    assert(pilotRequired()&&validToken(pilotCode())&&storyMode(),404,'Aperçu de test indisponible.');
    privatePage(res);
    res.send(shell('Accès privé à l’atelier',panel('Essayez le guide de Noël',`<p>Entrez le code de test MakeYourStory. Utilisez des souvenirs fictifs et arrêtez-vous à l’aperçu.</p>${post(pilotPath,field('Code de test','code','','password','required maxlength="100" autocomplete="off"')+submit('Ouvrir l’atelier'))}`),'joyeuses-fetes',{user:req.user,robots:'noindex,nofollow'}));
  });
  router.post(pilotPath,async(req,res)=>{
    assert(pilotRequired()&&validToken(pilotCode())&&storyMode(),404,'Aperçu de test indisponible.');
    await limited(db,req,config,'story-dialogue-pilot-attempt',8,900);
    assert(sameToken(req.body.code,pilotCode()),403,'Code de test non reconnu.');
    privatePage(res);
    res.cookie(pilotName,pilotProof(),{...cookieOptions(config),maxAge:4*3600000});
    res.redirect(303,'/creer/modeles/joyeuses-fetes');
  });
  const rawBrowser = (req) => cookies(req)[browserName(config)];
  const browserDigest = (req) => validToken(rawBrowser(req)) ? digest(rawBrowser(req)) : null;
  const anonymousBrowser = (req,res) => {
    const current=rawBrowser(req);
    if(validToken(current)) return digest(current);
    const fresh=token();
    res.cookie(browserName(config),fresh,{...cookieOptions(config),maxAge:30 * 86400000});
    return digest(fresh);
  };
  const guestCookieName = id => (config.live?'__Host-mys_guest_':'mys_guest_')+id.replaceAll('-','');
  const guestKey = (id,order) => mac(config.secret,`selfserve-guest-recovery:${id}:${order}`);
  const guestKeyMatches = (row,key) => Boolean(row&&!row.owner_id&&row.paid_at&&row.current_order_id
    &&sameToken(key,guestKey(row.id,row.current_order_id)));
  const setGuestCookie = (res,id,key) => res.cookie(guestCookieName(id),key,{...cookieOptions(config),maxAge:365*86400000});
  function owned(tx,req,id,lock=false) {
    id=uuid(id);
    const recovery=cookies(req)[guestCookieName(id)];
    if(validToken(recovery)) {
      return one(tx,`select d.id,d.owner_id,d.browser_digest,d.claim_email,d.template,d.contents,d.revision,d.photo is not null as has_photo,d.venue_photo is not null as has_venue_photo,d.current_order_id,
        o.payment_status,o.paid_at from selfserve_drafts d join orders o on o.id=d.current_order_id
        where d.id=$1 and d.owner_id is null and o.paid_at is not null
        ${lock?'for update of d':''}`,[id]).then(row=>guestKeyMatches(row,recovery)?row:ownedBrowser(tx,req,id,lock));
    }
    return ownedBrowser(tx,req,id,lock);
  }
  function ownedBrowser(tx,req,id,lock=false) {
    return one(tx,`select d.id,d.owner_id,d.browser_digest,d.claim_email,d.template,d.contents,d.revision,d.photo is not null as has_photo,d.venue_photo is not null as has_venue_photo,d.current_order_id,
      o.payment_status,o.paid_at from selfserve_drafts d left join orders o on o.id=d.current_order_id
      where d.id=$1 and (
      (d.owner_id is not null and d.owner_id=$2::uuid) or (d.owner_id is null and d.browser_digest=$3))
      and (d.owner_id is not null or o.paid_at is not null or d.updated_at > now() - interval '30 days')
      ${lock?'for update of d':''}`,[uuid(id),req.user?.id || null,browserDigest(req)])
      .then(row=>assert(row,404,'Brouillon introuvable.'));
  }
  async function claim(req, draft) {
    if(!draft.owner_id && req.user?.email === draft.claim_email && req.user?.id) {
      const updated=await one(db,`update selfserve_drafts set owner_id=$2,browser_digest=null,claim_email=null
        where id=$1 and owner_id is null and browser_digest=$3 and claim_email=$4 returning id`,
        [draft.id,req.user.id,browserDigest(req),req.user.email]);
      if(updated) return owned(db,req,draft.id);
    }
    return draft;
  }
  const mediaRemoval=(slot,name,label,has)=>`<div data-mys-media-remove="${slot}"${has?'':' hidden'}>${check(label,name,false,has?'':'disabled')}</div>`;
  const festiveLetters=(c)=>'<details class="mys-studio-sections"><summary>Courrier du pôle Nord (facultatif)</summary>'
    +'<p>Pour les enfants, par exemple. Une lettre vide n’apparaîtra pas. Personnalisez uniquement ce que vous souhaitez partager avec les personnes qui recevront le lien.</p>'
    +area('Le mot des lutins farceurs','elvesNote',c.elvesNote,'maxlength="700" spellcheck="true" rows="4"')
    +'<button type="button" class="button button--ghost" data-mys-letter-example="elvesNote" hidden>Essayer un mot des lutins</button>'
    +area('La lettre du Père Noël','santaNote',c.santaNote,'maxlength="850" spellcheck="true" rows="5"')
    +'<button type="button" class="button button--ghost" data-mys-letter-example="santaNote" hidden>Essayer une lettre du Père Noël</button>'
    +'</details>';
  function guideHtml(path,mode,draft) {
    const model=productOf(draft.template);
    const noel=draft.template==='joyeuses-fetes';
    const steps=noel?storySteps:detailSteps;
    const opening=noel?storySteps.opening.question:initialQuestion(draft.template);
    const resumed=Boolean(draft.contents?.message||draft.contents?.story||draft.contents?.familyStory);
    const photoTools=(slot,label,has)=>`<div class="mys-guide-photo-slot">
      <p>${label} <small data-mys-guide-photo-status="${slot}">${has?'Photo ajoutée':''}</small></p>
      <div class="mys-guide-actions">
        <button type="button" class="button button--ghost mys-guide-camera" data-mys-guide-photo="${slot}" data-mys-photo-camera>Prendre une photo</button>
        <button type="button" class="button button--ghost" data-mys-guide-photo="${slot}">Choisir dans ma galerie</button>
        ${mode==='openai'?`<button type="button" class="button button--ghost" data-mys-analyse="${slot}" ${has?'':'hidden'}>Confier cette photo à l’IA</button>`:''}
      </div></div>`;
    return `<section class="mys-guide" aria-labelledby="mys-guide-title" data-mys-guide data-initial-title="${e(model.name)}" data-occasion="${e(draft.template)}" data-resumed="${resumed}" data-mode="${e(mode)}" data-turn-endpoint="${path}/conversation">
      <header class="mys-guide-intro">
        <img class="mys-guide-art" src="${e(model.image)}" alt="">
        <p class="mys-guide-kicker">L’ATELIER · ${e(model.name)}</p>
        <h2 id="mys-guide-title">Votre histoire commence ici.</h2>
        <p>Racontez avec vos mots. Nous chercherons ensemble les détails et les photos qui comptent.</p>
      </header>
      ${mode==='demo'?'<p class="mys-guide-note">Démonstration avec des réponses simulées, sans appel à l’IA.</p>':''}
      <div class="mys-guide-conversation-heading"><span aria-hidden="true">✦</span> Votre échange avec le guide IA</div>
      <select id="mys-guide-step" data-mys-guide-step hidden aria-label="Étape du dialogue">
        ${Object.entries(steps).map(([k,v])=>`<option value="${k}" data-choices="${e(JSON.stringify(v.choices||[]))}">${e(v.label)}</option>`).join('')}</select>
      <details class="mys-guide-past" data-mys-guide-past hidden><summary>Relire notre échange</summary><div class="mys-guide-thread"></div></details>
      <div class="mys-guide-thread" role="log" aria-live="polite" aria-label="Conversation avec le guide">
        <p data-role="assistant">${e(resumed?'Votre création est enregistrée. Que souhaitez-vous retoucher ou ajouter ?':opening)}</p></div>
      <div class="mys-guide-reveal" data-mys-guide-reveal hidden>
        <a class="button button--pink" href="${path}/apercu" data-mys-guide-compose>Découvrir ma carte</a>
        <button type="button" class="button button--ghost" data-mys-guide-continue>Continuer à écrire</button>
        <a href="${path}/apercu" data-mys-guide-saved hidden>Voir mon brouillon actuel</a>
        <span>Aperçu privé et gratuit.</span>
      </div>
      <p class="mys-guide-note" role="status" data-mys-guide-status></p>
      <form data-mys-guide-form>
        <div class="mys-guide-choices" data-mys-guide-choices hidden aria-label="Réponses proposées"></div>
        <label for="mys-story-message">Votre réponse</label><textarea id="mys-story-message" name="storyMessage" rows="3" maxlength="2000" required placeholder="Écrivez comme vous parleriez à un proche…"></textarea>
        <div class="mys-guide-actions mys-guide-actions--primary"><button type="submit" class="button button--pink" aria-keyshortcuts="Enter">Envoyer au guide</button><button type="button" class="button button--ghost" data-mys-guide-skip>Passer cette question</button></div>
      </form>
      <details class="mys-guide-extras" data-mys-guide-photo-tools><summary>Ajouter une photo</summary>
        ${photoTools('photo','La première photo',draft.has_photo)}
        ${photoTools('venue_photo','Une photo pour le deuxième chapitre',draft.has_venue_photo)}
      </details>
      <button type="button" class="mys-guide-finish" data-mys-guide-finish hidden>Terminer et découvrir ma carte</button>
      ${mode==='openai'?'<p class="mys-guide-note">Guide facultatif. En choisissant « Envoyer au guide », vos textes sont traités par OpenAI pour vous proposer une formulation. Chaque photo reste privée. Avec « Confier cette photo à l’IA », une copie réduite est envoyée à OpenAI pour suggérer une légende et un emplacement. <a href="/confidentialite.html#guide-ia">En savoir plus</a>.</p>':''}
      <noscript><p>Le dialogue interactif nécessite JavaScript. Le studio manuel et l’aperçu restent disponibles.</p></noscript>
    </section>`;
  }
  const route='/creer/brouillons/:id';
  const stamped=(draft, months)=>mac(config.secret,`selfserve:${draft.id}:${draft.template}:${draft.revision}:${productOf(draft.template).amount}:${months}:${config.termsVersion}`);
  const info=(d)=>productOf(d.template);
  function verifyPublicKey(raw) {
    return assert(validToken(raw) && raw,404,'Création indisponible.');
  }
  async function livePurchase(raw) {
    const p=await one(db,`select p.template,p.snapshot,p.photo is not null as has_photo,p.venue_photo is not null as has_venue_photo,p.public_key from selfserve_purchases p
      join orders o on o.id=p.order_id where p.public_key=$1 and p.expires_at>now() and o.payment_status in ('paid','partial_refund')
      and o.paid_at is not null`,[verifyPublicKey(raw)]);
    return assert(p,404,'Création indisponible.');
  }
  async function getPurchase(draft) {
    if(!draft.current_order_id) return;
    return one(db,`select p.public_key,p.expires_at,p.published_at,p.template,p.snapshot,o.payment_status,o.receipt_url from selfserve_purchases p
      join orders o on o.id=p.order_id where p.order_id=$1`,[draft.current_order_id]);
  }
  function showPrivate(res,title,body,user,slug,extras={}) {
    privatePage(res);
    res.type('html').send(shell(title,body,slug,{user,wide:true,...extras}));
  }
  router.get('/creer/reprendre',async(req,res)=>{
    showPrivate(res,'Retrouver ma création',panel('Reprendre avec mon code personnel',
      '<p>Saisissez le code copié après votre règlement, pas le lien destiné aux invités.</p>'+
      post('/creer/reprendre',field('Votre code personnel','code','','text','required maxlength="80" autocomplete="off"')+submit('Retrouver ma création'))),req.user);
  });
  router.post('/creer/reprendre',async(req,res)=>{
    await limited(db,req,config,'selfserve_guest_recover',12,3600);
    const code=typeof req.body.code==='string'?req.body.code.trim():'';
    const match=/^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/.exec(code);
    const invalid='Code de reprise invalide ou commande non réglée.';
    assert(match,404,invalid);
    const [,id,key]=match;
    const row=await one(db,`select d.id,d.owner_id,d.current_order_id,o.paid_at from selfserve_drafts d
      join orders o on o.id=d.current_order_id where d.id=$1 and d.owner_id is null`,[id]);
    assert(guestKeyMatches(row,key),404,invalid);
    setGuestCookie(res,id,key);
    res.redirect(303,pathTo(id));
  });
  const draftOwnerClause = '(owner_id=$1::uuid or (owner_id is null and browser_digest=$2))';
  const openDraftClause = `${draftOwnerClause} and current_order_id is null and updated_at>now()-interval '30 days'`;
  const recentOpenDrafts = (tx, owner, browser, slug = null) => many(tx,
    `select distinct on (template) id,template from selfserve_drafts
      where ${openDraftClause} and ($3::text is null or template=$3)
      order by template,updated_at desc,id desc`,[owner,browser,slug]);
  const draftActions = (slug,existing) => existing
    ? btn('Reprendre ma carte',pathTo(existing.id))+post('/creer/brouillons',hidden('modele',slug)+hidden('nouvelle','1')+submit('Créer une nouvelle carte',true))
    : post('/creer/brouillons',hidden('modele',slug)+submit('Personnaliser gratuitement'));
  const returnModel = value => typeof value === 'string' && Object.hasOwn(templates,value) ? value : '';
  const modelQuery = slug => slug ? '?modele='+encodeURIComponent(slug) : '';
  router.get(draftsPath,async(req,res)=>{
    const mine=await many(db,`select id,template,contents->>'title' as title,revision,updated_at,
      left(coalesce(nullif(contents->>'message',''),contents->>'story'),100) as excerpt from selfserve_drafts
      where ${openDraftClause} order by updated_at desc,id desc`,[req.user?.id || null,browserDigest(req)]);
    const requested=returnModel(req.query.modele);
    const full=mine.length>=maxOpenDrafts;
    const notice=full?'Vos huit places sont utilisées. Reprenez une carte ou choisissez un brouillon à supprimer pour en créer une nouvelle.'
      :mine.length?'Sélectionnez une carte pour reprendre sa création.':'Vous n’avez aucun brouillon actif sur cet appareil ou dans cet espace.';
    const list=mine.length?`<ul class="mys-draft-list">${mine.map(d=>{
      const name=info(d).name, title=d.title||name, edit=pathTo(d.id);
      return `<li><a class="mys-draft-open" href="${edit}" aria-label="Reprendre ${e(title)}">
        <img src="${collectionCover(d.template)}" alt="" width="54" height="68"><span><strong>${e(title)}</strong>
        ${d.excerpt?`<span class="mys-draft-excerpt">${e(d.excerpt)}</span>`:''}
        <small>${!d.revision?'Brouillon vierge · ':title===name?'':e(name)+' · '}Modifié le ${e(time(d.updated_at))}</small></span></a>
        <a class="px-link" href="${edit}/supprimer${modelQuery(requested)}" aria-label="Supprimer ${e(title)}">Supprimer</a></li>`;
    }).join('')}</ul>`:'';
    const create=requested&&!full&&config.selfserveEnabled
      ? post(draftsPath,hidden('modele',requested)+hidden('nouvelle','1')+submit('Créer ma carte « '+templates[requested].name+' »')):'';
    const catalogue=config.selfserveEnabled?btn('Choisir un modèle','/faire-parts.html',Boolean(create)||full):'';
    const removed=req.query.supprime==='1'?'<p role="status" class="px-note">Le brouillon a été supprimé.</p>':'';
    showPrivate(res,'Mes brouillons',removed+`<p class="mys-draft-notice">${e(notice)}</p>`+list
      +`<div class="button-row">${create}${catalogue}${btn('Reprendre avec mon code personnel','/creer/reprendre',true)}</div>`,
      req.user,null,{wide:false,compact:true,current:draftsPath,paper:true});
  });
  router.get(`${route}/supprimer`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(!d.current_order_id,409,'Cette carte est liée à une commande.');
    const requested=returnModel(req.query.modele);
    const question='Supprimer « '+(d.contents.title||info(d).name)+' » ?';
    showPrivate(res,question,`<div class="px-panel"><p>Le texte et les photos de ce brouillon seront effacés définitivement.</p>
      <div class="button-row">${btn('Garder mon brouillon',draftsPath+modelQuery(requested),true)}
      ${post(pathTo(d.id)+'/supprimer',hidden('modele',requested)+hidden('revision',d.revision)+hidden('confirmer','oui')+submit('Supprimer ce brouillon'))}</div></div>`,
      req.user,null,{wide:false,compact:true,current:draftsPath,paper:true});
  });
  router.post(`${route}/supprimer`,async(req,res)=>{
    assert(req.body.confirmer==='oui',400,'Confirmez la suppression de ce brouillon.');
    const revision=integer(req.body.revision,0,2147483647);
    await db.transaction(async tx=>{
      const d=await owned(tx,req,req.params.id,true);
      assert(d.revision===revision,409,'Ce brouillon a changé. Relisez-le avant de le supprimer.');
      const removed=await one(tx,`delete from selfserve_drafts d where d.id=$1 and d.current_order_id is null
        and not exists(select 1 from selfserve_purchases p where p.draft_id=d.id) returning d.id`,[d.id]);
      assert(removed,409,'Cette carte est liée à une commande.');
    });
    const params=new URLSearchParams({supprime:'1'});
    const requested=returnModel(req.body.modele);
    if(requested)params.set('modele',requested);
    res.redirect(303,draftsPath+'?'+params);
  });
  router.get('/creer/',async(req,res)=>{
    if(config.selfserveEnabled&&req.query.evenement==='voeux')return res.redirect(302,'/creer/modeles/joyeuses-fetes');
    const mine=await many(db,`select id,template,contents,updated_at from selfserve_drafts
      where owner_id=$1::uuid or (owner_id is null and browser_digest=$2 and updated_at>now()-interval '30 days')
      order by updated_at desc limit 12`,[req.user?.id || null,browserDigest(req)]);
    const events={...Object.fromEntries(Object.values(occasions).map(t=>[t.category,{label:t.label,desc:t.name}])),mariage:{label:'Mariage',desc:'Une invitation à dérouler. Modèle Éternité.'},voeux:{label:'Joyeuses fêtes',desc:'Une carte de vœux numérique à partager.'}};
    const selected=typeof req.query.evenement==='string'&&Object.hasOwn(events,req.query.evenement)?req.query.evenement:null;
    const cases=Object.entries(templates).map(([slug,t])=>`<a class="atelier-tile edition-tile" href="/creer/modeles/${slug}"><img src="${collectionCover(slug)}" alt="" loading="lazy"><div><small>${e(events[t.category].label)}</small><strong>${e(t.name)}</strong></div></a>`).join('');
    const browser=selected&&config.selfserveEnabled&&!req.user?anonymousBrowser(req,res):browserDigest(req);
    const open=selected?await recentOpenDrafts(db,req.user?.id||null,browser):[];
    const cards=Object.entries(templates).filter(([,t])=>t.category===selected).map(([slug,t])=>panel(t.name,`<p>${e(events[t.category].label)} · ${e(euro(t.amount))} TTC à la publication.</p>
      <div class="button-row">${btn('Voir la démonstration',`/creer/modeles/${slug}`,true)}${draftActions(slug,open.find(d=>d.template===slug))}</div>`)).join('');
    const catalog=selected?`<p>${btn('Choisir un autre événement','/creer/',true)}</p><h2>${e(events[selected].label)}</h2>${cards}`:cases;
    const drafts=mine.length?`<details class="mys-studio-sections mys-saved-drafts"><summary>Reprendre une création (${mine.length})</summary><ul class="px-list">${mine.map(d=>{
      const when=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(d.updated_at));
      return `<li>${btn(d.contents.title||info(d).name,pathTo(d.id),true)} <small>Modifiée le ${e(when)}</small></li>`;
    }).join('')}</ul></details>`:'';
    assert(config.selfserveEnabled||mine.length,404,'Le studio autonome n’est pas encore ouvert.');
    showPrivate(res,config.selfserveEnabled?'Créez gratuitement, publiez quand vous êtes prêt':'Reprenez une création',
      config.selfserveEnabled?`<div class="px-card-grid atelier-collection">${catalog}</div>${drafts}<p><a href="/creer/reprendre">Reprendre avec mon code personnel</a></p>`:drafts,req.user);
  });
  router.get('/creer/modeles/:slug',async(req,res)=>{
    assert(config.selfserveEnabled,404,'Le studio autonome n’est pas encore ouvert.');
    const slug=req.params.slug;
    const t=productOf(slug);
    const browser=req.user?browserDigest(req):anonymousBrowser(req,res);
    const [existing]=await recentOpenDrafts(db,req.user?.id||null,browser,slug);
    const classic=classicFor(req);
    const card=await renderDesign(slug,{...t.sample,edition2026:slug!=='joyeuses-fetes'||!classic,winterStoryEdition:slug==='joyeuses-fetes'&&!classic},classic);
    const edition=`<div class="mys-edition-studio">
      <div class="mys-edition-bar">
        <nav class="mys-edition-trail" aria-label="Fil d’Ariane">
          <a href="/creer/"><span aria-hidden="true">←</span> Les modèles</a>
          <span aria-current="page">${e(t.name)}</span>
        </nav>
        <div class="mys-edition-order">
          <div class="mys-edition-actions">${draftActions(slug,existing)}</div>
          <p>${e(euro(t.amount))} TTC à la publication</p>
        </div>
      </div>
      <div class="mys-edition-frame">${card}</div>
    </div>`;
    showPrivate(res,t.name,edition,req.user,slug);
  });
  router.post('/creer/brouillons',async(req,res)=>{
    assert(config.selfserveEnabled,404,'Le studio autonome n’est pas encore ouvert.');
    const slug=req.body.modele;
    const t=productOf(slug);
    const owner=req.user?.id||null;
    const browser=owner?browserDigest(req):anonymousBrowser(req,res);
    const d=await db.transaction(async(tx)=>{
      // Reusing an owned draft never consumes a creation allowance.
      // An account on this device can also see its anonymous drafts.
      const keys=[...new Set([owner,browser].filter(Boolean).map(id=>Buffer.from(digest(id),'hex').readInt32BE(0)))].sort((a,b)=>a-b);
      for(const key of keys) await tx.query('select pg_advisory_xact_lock($1::bigint)',[key]);
      if(req.body.nouvelle!=='1') {
        const [existing]=await recentOpenDrafts(tx,owner,browser,slug);
        if(existing)return existing;
      }
      const { count }=await one(tx,`select count(*)::int as count from selfserve_drafts where ${openDraftClause}`,[owner,browser]);
      if(count>=maxOpenDrafts) return null;
      try {
        await limited(tx,req,config,'selfserve_create_burst',12,900);
        await limited(tx,req,config,'selfserve_create_daily',48,86400);
      } catch(error) {
        if(error.status!==429)throw error;
        assert(false,429,'Ce réseau a atteint sa limite de nouvelles cartes. Vous pouvez reprendre une carte déjà commencée depuis la page du modèle.');
      }
      return one(tx,'insert into selfserve_drafts(owner_id,browser_digest,template,contents) values($1,$2,$3,$4) returning id',
        [owner,browser,slug,{title:t.name}]);
    });
    res.redirect(303,d?pathTo(d.id):draftsPath+modelQuery(slug));
  });
  router.get(route,async(req,res)=>{
    const d=await claim(req,await owned(db,req,req.params.id));
    const t=info(d), p=await getPurchase(d), path=pathTo(d.id);
    const preview=btn('Voir tout mon aperçu',`${path}/apercu`,true);
    if(d.paid_at) {
      const guest=d.owner_id===null;
      const key=guest?guestKey(d.id,d.current_order_id):null;
      if(guest) setGuestCookie(res,d.id,key);
      const help=guest?panel('Gardez la main sur votre création',
        `<p>Pour revenir sur un autre appareil, copiez ce code personnel. Il est différent du lien à partager. Ne le communiquez pas à vos invités.</p>
         <label class="px-field"><span>Votre code personnel de reprise</span><input type="text" readonly value="${e(d.id+'.'+key)}" data-mys-recovery-code></label>
         <div class="button-row"><button type="button" class="button button--ghost" data-mys-copy-recovery hidden>Copier mon code personnel</button>${btn('Reprendre avec un code','/creer/reprendre',true)}
         ${p?.receipt_url?btn('Voir le reçu Stripe',p.receipt_url,true):''}${btn('Demander une rétractation',path+'/retractation',true)}</div><p role="status" data-mys-recovery-status></p>`):'';
      const live=p?.public_key&&new Date(p.expires_at)>new Date();
      const publicUrl=live?`${config.origin}${publicTo(p.public_key)}`:'';
      showPrivate(res,t.name,panel(live?'Votre création est publiée':'Votre création n’est pas en ligne',live
        ? `<div class="mys-share-card" data-mys-share>
          <a class="mys-share-card__qr" href="${e(publicUrl)}" aria-label="Ouvrir votre création publiée"><img src="${path}/qr.png?afficher=1" width="216" height="216" alt="QR code de votre invitation publiée"></a>
          <div class="mys-share-card__info"><p>Scannez ce QR code sur un autre appareil. Depuis ce téléphone, partagez le lien directement.</p>
            <label class="px-field"><span>Lien de votre création</span><input type="url" readonly value="${e(publicUrl)}" data-mys-public-link></label>
            <div class="button-row"><button type="button" class="button button--pink" data-mys-native-share hidden>Partager</button>
              <button type="button" class="button button--ghost" data-mys-copy-share hidden>Copier le lien</button>
              ${btn('Ouvrir ma création',publicUrl,true)}${btn('Télécharger le QR code',`${path}/qr.png`,true)}</div>
            <p class="px-quiet" role="status" data-mys-share-status></p>
          </div></div>
          <details class="mys-unpublish"><summary>Gérer la publication</summary>${post(`${path}/depublier`,submit('Dépublier la création',true))}</details>`
        : '<p>La publication est expirée, désactivée ou remboursée.</p>')+preview+' '+(guest?help:btn('Voir ma commande',`/espace/commandes/${d.current_order_id}`,true)),req.user,d.template);
      return;
    }
    const c=d.contents;
    const locked=d.payment_status==='pending';
    const edit=post(`${path}/enregistrer`,
      hidden('revision',d.revision)+field(t.category==='mariage'?'Vos prénoms':'Titre','title',c.title,'text','required maxlength="76"')
      +area(t.category==='mariage'?'Votre invitation':'Votre message','message',c.message,'maxlength="650" spellcheck="true"')
      +['photoCaption','venueCaption'].map((key,i)=>field(i?'Légende de la deuxième photo':'Légende de la première photo',key,c[key],'text','maxlength="150"')).join('')
      +['photoPlacement','venuePlacement'].map(key=>hidden(key,c[key]||'')).join('')
      +(d.template==='joyeuses-fetes'?hidden('winterNotes',JSON.stringify(cleanWinterNotes(c.winterNotes)))+hidden('winterOriginalEdit','{}'):['artScene','artLight','occasionMemory'].map(key=>hidden(key,c[key]||'')).join(''))
      +field('Signature (facultative)','signature',c.signature,'text','maxlength="72"')
      +field('Date (facultative)','date',c.date,'date')
      +field('Lieu (facultatif)','location',c.location,'text','maxlength="110"')
      +`<label class="px-field"><span>${t.category==='mariage'?'Vous deux ❤️':'Votre première photo'} (facultative)</span><small>${t.category==='mariage'?'Préférez un portrait de vous deux avec les visages près du centre.': 'Une personne, un lieu ou un objet qui compte dans votre histoire. Choisissez une image que vous avez le droit de partager.'} 8 Mo maximum.</small><input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/avif"></label>`
      +mediaRemoval('photo','retirer_photo','Retirer la photo actuelle',d.has_photo)
      +(t.category!=='voeux'?'<label class="px-field"><span>Une photo pour le récit (facultative)</span><small>Un lieu, un objet ou un moment que vous voulez partager. 8 Mo maximum.</small><input type="file" name="venue_photo" accept="image/jpeg,image/png,image/webp,image/avif"></label>'
        +mediaRemoval('venue_photo','retirer_venue_photo','Retirer la photo du lieu',d.has_venue_photo):
        hidden('audience',c.audience||'')+artFields.map(key=>hidden(key,c[key]||'')).join('')+'<details class="mys-studio-sections" open><summary>Votre Noël en deux chapitres (facultatif)</summary>'
         +field('Titre du premier chapitre (facultatif)','familyHeading',c.familyHeading,'text','maxlength="64" placeholder="Ceux qui comptent"')
        +area('Un détail qui vous ressemble','familyStory',c.familyStory,'maxlength="600" spellcheck="true" rows="4" placeholder="Une tradition que vous préparez ou un souvenir que vous souhaitez partager…"')
        +'<label class="px-field"><span>Votre décor de Noël (facultatif)</span><small>Sapin, table, lumières de la maison ou une décoration qui a une histoire. 8 Mo maximum.</small><input type="file" name="venue_photo" accept="image/jpeg,image/png,image/webp,image/avif"></label>'
        +mediaRemoval('venue_photo','retirer_venue_photo','Retirer la photo des décorations',d.has_venue_photo)
        +field('Titre du deuxième chapitre (facultatif)','decorHeading',c.decorHeading,'text','maxlength="64" placeholder="Un instant de Noël"')
        +area('Un mot pour votre deuxième chapitre','decorStory',c.decorStory,'maxlength="550" spellcheck="true" rows="4" placeholder="La tradition derrière cette photo, si vous le souhaitez… "')
        +field('Dernière phrase (facultative)','ending',c.ending,'text','maxlength="150"')
        +'</details>'+festiveLetters(c))
      +(t.category!=='voeux'?'<details class="mys-studio-sections" open><summary>Votre récit et ses détails (facultatifs)</summary>'
        +'<p>Ajoutez les chapitres utiles à vos invités. Les rubriques laissées vides n’apparaîtront pas.</p>'
        +area('Notre histoire','story',c.story,'maxlength="1600" spellcheck="true" rows="5"')
        +area('Programme : un moment par ligne','program',c.program,'maxlength="1400" rows="5" placeholder="15 h 30 · Cérémonie — Au jardin"')
        +field('Adresse pour l’itinéraire','address',c.address,'text','maxlength="220"')
        +area('Infos pratiques, accès, tenue…','details',c.details,'maxlength="1200" rows="4"')
        +'</details>':'')
      +'<p class="px-quiet" data-mys-save-status role="status">Le texte, les photos et les chapitres se mettent à jour dans l’aperçu après l’enregistrement.</p>'
      +submit('Enregistrer et voir mon aperçu'),'enctype="multipart/form-data" data-mys-draft-form');
    const mode=!locked?modeFor(req):null;
    const guide=mode?guideHtml(path,mode,d):'';
    const editor=mode?`${guide}<details class="mys-manual-edit" data-mys-manual-edit><summary>Modifier directement les textes ou les photos</summary>${edit}</details>`:edit;
    const paymentWaiting=locked && req.query.paiement==='confirmation';
    const editPanel=panel(mode?'Créez à votre rythme':'Votre brouillon est privé',`<p>${mode?'Brouillon privé, création et aperçu gratuits. '+e(euro(t.amount))+' TTC seulement si vous publiez.':e(euro(t.amount))+' TTC uniquement au moment de publier. Aucun paiement demandé pour créer ou prévisualiser.'}</p>
      ${paymentWaiting?`<p role="status" data-mys-payment-poll="${path}/paiement-etat">Vérification du paiement… Votre lien et votre QR code apparaîtront après confirmation de Stripe.</p><p>${btn('Actualiser',path+'?paiement=confirmation',true)}</p>${post(path+'/verifier-paiement',submit('Vérifier auprès de Stripe',true))}`:''}
      ${locked?'<p>La version est verrouillée tant que la tentative de règlement est en cours.</p>':(mode?'':'<p class="mys-mobile-preview-link"><a href="#mys-studio-preview">Voir l’aperçu en direct ↓</a></p>')+editor}${mode?'':`<p${locked?'':' data-mys-full-preview'}>${preview}</p>`}
      ${locked&&!paymentWaiting?post(`${path}/annuler`,submit('Annuler cette tentative',true)):''}`);
    const draftPhoto=d.has_photo?`${path}/photo.webp`:null;
    const side=locked||mode?'':`<aside id="mys-studio-preview" tabindex="-1" class="mys-studio-side" aria-label="Aperçu de votre création"><h2>Aperçu privé</h2><p>Le filigrane disparaît à la publication. <a data-mys-open-full href="${path}/apercu">Voir toute ma création</a></p>
      <div class="mys-studio-side__preview" data-mys-studio-preview>${await renderPreview(d.template,c,draftPhoto,true,d.has_venue_photo?`${path}/${photoTwoName(d.template)}`:null,true,classicFor(req))}</div></aside>`;
    showPrivate(res,`Votre création · ${t.name}`,`<div class="mys-creation-stage${mode?' mys-creation-stage--conversation':''}">${editPanel}${side}</div>`,req.user,d.template);
  });
  router.post(`${route}/conversation`,async(req,res)=>{
    assert(modeFor(req),404,'Le guide n’est pas disponible.');
    const d=await owned(db,req,req.params.id);
    productOf(d.template);
    assert(!d.paid_at&&d.payment_status!=='pending',409,'Le brouillon n’est plus modifiable.');
    const photos={photo:d.has_photo,secondPhoto:d.has_venue_photo};
    await limited(db,req,config,'story-dialogue-ip',70,3600);
    await limited(db,req,config,'story-dialogue-draft',26,3600,d.id);
    if(config.live)await limited(db,req,config,'story-dialogue-overall',120,86400,'all');
    if(d.template==='joyeuses-fetes'){
      const input=storyTurnInput(req.body,d.contents,photos);
      const result=await storyTurn(input);
      const field=({opening:'message',family:'familyStory',decor:'decorStory'})[input.step];
      const answered=input.step==='opening'||result.patch?.[field]||result.deferredStory?.field===field||result.needsDetail;
      const originalField=answered&&isWinterAccount(field,input.message)?field:undefined;
      return res.json({...result,originalField});
    }
    res.json(await occasionTurn(d.template,req.body,d.contents,photos));
  });
  router.post(`${route}/direction-photo`,async(req,res)=>{
    assert(modeFor(req)==='openai'&&req.body.consent===true,400,'Confirmez l’analyse de cette photo.');
    const d=await owned(db,req,req.params.id);
    assert(!d.paid_at&&d.payment_status!=='pending'&&req.body.revision===d.revision,409,'Le brouillon a changé.');
    const slot=req.body.slot;
    assert(['photo','venue_photo'].includes(slot),400,'Photo inconnue.');
    await limited(db,req,config,'photo-direction',24,3600,d.id);
    const row=await one(db,`select ${slot} as picture from selfserve_drafts where id=$1 and revision=$2`,[d.id,d.revision]);
    assert(row?.picture,409,'Cette photo a changé. Réessayez.');
    const image=await sharp(row.picture).resize(768,768,{fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer();
    const savedPlacement=slot==='photo'?d.contents.photoPlacement:d.contents.venuePlacement;
    const assignedToMemory=d.template==='joyeuses-fetes'&&(savedPlacement==='chapitre'||req.body.placement==='chapitre');
    const context={occasion:d.template,slot,title:d.contents.title,message:d.contents.message,story:d.contents.story||d.contents.familyStory,detail:d.contents.decorStory,otherCaption:slot==='photo'?d.contents.venueCaption:d.contents.photoCaption};
    if(assignedToMemory)context.selectedMemory=slot==='photo'?d.contents.familyStory:d.contents.decorStory;
    const direction=await photoDirection(image,context);
    res.json(assignedToMemory?{...direction,placement:'chapitre'}:direction);
  });
  router.post(`${route}/enregistrer`,async(req,_res,next)=>{
    await owned(db,req,req.params.id);
    await limited(db,req,config,'selfserve_edit',360,3600);
    next();
  },photoUpload,async(req,res)=>{
    const [photo,venuePhoto]=await Promise.all([cleanPhoto(req.files?.photo?.[0]),cleanPhoto(req.files?.venue_photo?.[0])]);
    const revision=integer(req.body.revision,0,1000000000);
    const saved=await db.transaction(async(tx)=>{
      const d=await owned(tx,req,req.params.id,true);
      assert(!d.paid_at&&d.payment_status!=='pending',409,'Terminez ou annulez le paiement avant de modifier cette version.');
      assert(d.revision===revision,409,'Ce brouillon a changé. Rechargez la page pour continuer.');
      const contents=fields(req.body,d.template);
      if(d.template==='joyeuses-fetes'){
        const originals=updateWinterOriginals(d.contents,contents,req.body.winterOriginalEdit,req.get('x-studio')==='1');
        if(Object.keys(originals).length)contents.winterOriginals=originals;
        const notes=cleanWinterNotes(req.body.winterNotes??d.contents.winterNotes);
        if(req.body.winterNotes===undefined||req.get('x-studio')!=='1'){
          for(const key of Object.keys(notes))if((contents[key]||'')!==(d.contents[key]||''))delete notes[key];
        }
        if(Object.keys(notes).length)contents.winterNotes=notes;
      }else{
        const memory=cleanOccasionMemory(req.body.occasionMemory)||cleanOccasionMemory(d.contents.occasionMemory);
        if(memory)contents.occasionMemory=memory;
      }
      const removePhoto=checked(req.body.retirer_photo), removeVenue=checked(req.body.retirer_venue_photo);
      const chapterSlots=d.template==='joyeuses-fetes'?[req.body.christmasPhotoChapter].flat():[];
      if(photo||removePhoto){contents.photoCaption='';contents.photoPlacement=photo&&chapterSlots.includes('photo')?'chapitre':'';}
      if(venuePhoto||removeVenue){contents.venueCaption='';contents.venuePlacement=venuePhoto&&chapterSlots.includes('venue_photo')?'chapitre':'';}
      await tx.query(`update selfserve_drafts set contents=$2,revision=revision+1,updated_at=now(),
        photo=case when $3::bytea is not null then $3::bytea when $4 then null else photo end,
        venue_photo=case when $5::bytea is not null then $5::bytea when $6 then null else venue_photo end where id=$1`,
        [d.id,contents,photo,removePhoto,venuePhoto,removeVenue]);
      return {id:d.id,revision:d.revision+1,template:d.template,contents,
        hasPhoto:!!photo||(d.has_photo&&!removePhoto),hasVenuePhoto:!!venuePhoto||(d.has_venue_photo&&!removeVenue)};
    });
    if(req.get('x-studio')==='1') return res.json({revision:saved.revision,hasPhoto:saved.hasPhoto,hasVenuePhoto:saved.hasVenuePhoto,html:await renderPreview(saved.template,saved.contents,saved.hasPhoto?`${pathTo(saved.id)}/photo.webp`:null,true,saved.hasVenuePhoto?`${pathTo(saved.id)}/${photoTwoName(saved.template)}`:null,true,classicFor(req))});
    res.redirect(303,`${pathTo(saved.id)}/apercu`);
  });
  router.get(`${route}/apercu`,async(req,res)=>{
    const d=await claim(req,await owned(db,req,req.params.id));
    const t=info(d), path=pathTo(d.id), p=await getPurchase(d);
    const frozen=(d.paid_at||d.payment_status==='pending')&&p;
    const c=frozen ? {...p.snapshot,fetesBook:p.snapshot?.fetesBook===true,birthdayBook:p.snapshot?.birthdayBook===true,edition2026:p.snapshot?.edition2026===true,winterStoryEdition:p.snapshot?.winterStoryEdition===true} : d.contents;
    const classic = frozen ? p.snapshot?.designVersion!=='cinema' : classicFor(req);
    const preview=await renderPreview(d.template,c,d.has_photo?`${path}/photo.webp`:null,!d.paid_at,d.has_venue_photo?`${path}/${photoTwoName(d.template)}`:null,false,classic);
    let proceed='';
    if(!d.paid_at&&c.title) {
      if(d.template==='joyeuses-fetes'&&inPilot(req)) {
        proceed='<p>Test privé : aucun paiement ni publication depuis cet aperçu.</p>';
      } else if(config.publicCheckout&&config.selfserveEnabled) {
        const months=await monthsFor(db);
        proceed=post(`${path}/payer`,hidden('validation',stamped(d,months))+
          `<p>Publication pendant ${months} mois · ${e(euro(t.amount))} TTC.</p>`+
          (!d.owner_id?field('Votre e-mail pour la confirmation','email','','email','required maxlength="254" autocomplete="email"')+
          '<p>Aucun compte ni lien de connexion. Vérifiez votre adresse : après Stripe, le lien et le QR code s’affichent ici et vous sont aussi envoyés par e-mail.</p>':'')+
          check('J’ai validé l’aperçu et j’accepte les <a href="/cgv.html" target="_blank" rel="noopener">conditions générales de vente</a>.','terms',false,'required')+
          submit(`Payer ${euro(t.amount)} TTC et publier`));
      } else {
        proceed='<p>Le paiement est fermé dans cet environnement. Votre brouillon reste disponible.</p>';
      }
    }
    const revise=!d.paid_at&&d.payment_status!=='pending'&&modeFor(req)==='openai'&&hasDraftRewriteText(d.template,c)
      ? post(path+'/reecrire',hidden('revision',d.revision)+submit('Me proposer un nouveau texte',true),'data-mys-rewrite') : '';
    showPrivate(res,'Votre aperçu privé',`<div class="mys-full-preview" aria-label="Votre création en entier">${preview}</div>`+revise+panel('Avant de publier',`<p>${btn('Revenir à ma création',path,true)}</p>${proceed}`),req.user,d.template);
  });
  const rewriteProof=(d,proposal)=>mac(config.secret,`rewrite:${d.id}:${d.revision}:${proposal}`);
  const canRewrite=(d,revision)=>assert(!d.paid_at && d.payment_status!=='pending' && Number(revision)===d.revision,409,'Le brouillon a changé. Rouvrez l’aperçu.');
  router.post(`${route}/reecrire`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    canRewrite(d,req.body.revision);
    assert(modeFor(req)==='openai',404,'Le guide est momentanément indisponible.');
    await limited(db,req,config,'draft-rewrite',12,3600,d.id);
    const patch=await proposeDraftRewrite(d.template,d.contents);
    const path=pathTo(d.id);
    const candidate={...d.contents,...patch};
    const preview=await renderPreview(d.template,candidate,d.has_photo?path+'/photo.webp':null,true,d.has_venue_photo?path+'/'+photoTwoName(d.template):null,false,classicFor(req));
    const proposal=JSON.stringify(patch);
    const accept=post(path+'/accepter-texte',hidden('revision',d.revision)+hidden('proposition',proposal)+hidden('preuve',rewriteProof(d,proposal))+submit('Garder ce nouveau texte'));
    showPrivate(res,'Votre nouvelle proposition',preview+panel('Ce texte vous ressemble ?',accept+btn('Conserver mon texte actuel',path+'/apercu',true)),req.user,d.template);
  });
  router.post(`${route}/accepter-texte`,async(req,res)=>{
    await db.transaction(async tx=>{
      const d=await owned(tx,req,req.params.id,true);
      canRewrite(d,req.body.revision);
      const proposal=req.body.proposition;
      assert(typeof proposal==='string'&&proposal.length<12000&&sameToken(req.body.preuve,rewriteProof(d,proposal)),400,'Proposition non reconnue.');
      const accepted=JSON.parse(proposal);
      if(d.template==='joyeuses-fetes'&&d.contents.winterNotes){
        const notes=cleanWinterNotes(d.contents.winterNotes);
        for(const key of Object.keys(notes))if(accepted[key])delete notes[key];
        accepted.winterNotes=notes;
      }
      await tx.query('update selfserve_drafts set contents=contents || $2::jsonb,revision=revision+1,updated_at=now() where id=$1',[d.id,JSON.stringify(accepted)]);
    });
    res.redirect(303,pathTo(req.params.id)+'/apercu');
  });
  router.post(`${route}/identification`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(!d.owner_id && !req.user,409,'Ce brouillon est déjà lié à un compte.');
    await limited(db,req,config,'selfserve_login_ip',12,3600);
    const email=emailAddress(req.body.email);
    await limited(db,req,config,'selfserve_login_email',4,900,email);
    await db.transaction(async(tx)=>{
      const current=await owned(tx,req,d.id,true);
      assert(!current.owner_id,409,'Ce brouillon est déjà lié à un compte.');
      const person=await customerByEmail(tx,email);
      await tx.query('update selfserve_drafts set claim_email=$2 where id=$1',[d.id,email]);
      await loginMail(tx,config,person.id,email);
    });
    res.cookie(draftReturnName(config),d.id,{...cookieOptions(config),maxAge:20 * 60000});
    showPrivate(res,'Vérifiez votre boîte e-mail',panel('Un lien de connexion vous attend',
      `<p>Ouvrez le lien dans le même navigateur pour reprendre votre brouillon.</p>${btn('Revenir à l’aperçu',`${pathTo(d.id)}/apercu`,true)}`),req.user);
  });
  router.post(`${route}/rattacher`,auth.require,async(req,res)=>{
    const id=await db.transaction(async(tx)=>{
      const d=await owned(tx,req,req.params.id,true);
      if(!d.owner_id) await tx.query('update selfserve_drafts set owner_id=$2,browser_digest=null,claim_email=null where id=$1',[d.id,req.user.id]);
      return d.id;
    });
    res.redirect(303,`${pathTo(id)}/apercu`);
  });
  router.post(`${route}/payer`,async(req,res)=>{
    if(inPilot(req)) {
      const checkoutDraft=await owned(db,req,req.params.id);
      assert(checkoutDraft.template!=='joyeuses-fetes',403,'Le paiement est fermé dans l’atelier de test.');
    }
    assert(config.publicCheckout&&config.selfserveEnabled,503,'Le paiement est temporairement indisponible.');
    assert(checked(req.body.terms),400,'Validez l’aperçu et les conditions générales.');
    await owned(db,req,req.params.id);
    await limited(db,req,config,'selfserve_checkout',16,3600);
    const order=await db.transaction(async(tx)=>{
      const d=await owned(tx,req,req.params.id,true);
      assert(!d.paid_at,409,'Cette création est déjà payée.');
      const months=await monthsFor(tx), t=info(d);
      assert(d.contents.title&&sameToken(req.body.validation,stamped(d,months)),409,'Votre aperçu ou son tarif a changé. Vérifiez-le avant de payer.');
      if(d.current_order_id&&d.payment_status==='pending') return one(tx,'select * from orders where id=$1',[d.current_order_id]);
      const email=d.owner_id?req.user.email:emailAddress(req.body.email);
      const customer=d.owner_id?req.user:await customerByEmail(tx,`studio-guest-${d.id}@makeyourstory.invalid`);
      const created=await one(tx,`insert into orders(customer_id,product_id,product_name,category,amount,buyer_email,client_name,source,
        terms_version,terms_accepted_at,checkout_key,publication_months) values($1,$2,$3,$4,$5,$6,$7,'checkout',$8,now(),$9,$10) returning *`,
        [customer.id,t.product,t.name,t.category,t.amount,email,d.contents.signature||email,config.termsVersion,randomUUID(),months]);
      const design = d.template==='joyeuses-fetes'
        ? (classicFor(req)?{}:{designVersion:'cinema',fetesBook:true,decorHeading:d.contents.decorHeading??'',festiveMoments:true,immersiveEdition:true,edition2026:true,winterStoryEdition:true})
        : {birthdayBook:true,edition2026:true};
      await tx.query(`insert into selfserve_purchases(order_id,draft_id,snapshot,template,photo,venue_photo)
        select $1,id,(contents - 'occasionMemory' - 'winterNotes' - 'winterOriginals') || $3::jsonb,template,photo,venue_photo from selfserve_drafts where id=$2`,[created.id,d.id,JSON.stringify(design)]);
      await tx.query('update selfserve_drafts set current_order_id=$2,claim_email=null,updated_at=now() where id=$1',[d.id,created.id]);
      await addHistory(tx,created.id,'checkout','Aperçu privé validé avant ouverture de Stripe');
      return created;
    });
    if(validToken(rawBrowser(req)))res.cookie(browserName(config),rawBrowser(req),{...cookieOptions(config),maxAge:30*86400000});
    res.redirect(303,await stripe.begin(order));
  });
  router.post(`${route}/annuler`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(!d.paid_at && d.current_order_id,409,'Aucune tentative ouverte.');
    await stripe.abandon(assert(await one(db,'select * from orders where id=$1',[d.current_order_id]),404,'Tentative introuvable.'));
    res.redirect(303,pathTo(d.id));
  });
  router.post(`${route}/verifier-paiement`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(d.current_order_id,404,'Création introuvable.');
    await limited(db,req,config,'selfserve_verif_stripe',5,60,d.id);
    await stripe.verifySelfserve(d.current_order_id,d.id);
    res.redirect(303,pathTo(d.id)+'?paiement=confirmation');
  });
  router.get(`${route}/paiement-etat`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    privatePage(res);
    res.json({state:d.paid_at?'paid':d.payment_status==='pending'?'pending':'stopped'});
  });
  router.get(`${route}/retractation`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(d.paid_at,404,'Création introuvable.');
    showPrivate(res,'Demander une rétractation',panel('Demander une rétractation',
      '<p>La demande concerne la création que vous avez réglée. Un accusé de réception vous sera adressé à l’e-mail du règlement.</p>'+
      post(pathTo(d.id)+'/retractation',submit('Confirmer ma rétractation'))),req.user,d.template);
  });
  router.post(`${route}/retractation`,async(req,res)=>{
    const draft=await owned(db,req,req.params.id);
    assert(draft.paid_at,404,'Création introuvable.');
    await limited(db,req,config,'selfserve_withdrawal',5,3600,draft.id);
    await db.transaction(async(tx)=>{
      const d=await owned(tx,req,draft.id,true);
      assert(d.paid_at,404,'Création introuvable.');
      const order=assert(await one(tx,'select id,buyer_email from orders where id=$1 for update',[d.current_order_id]),404,'Commande introuvable.');
      if(await one(tx,"select id from timeline where order_id=$1 and kind='withdrawal'",[order.id]))return;
      await addHistory(tx,order.id,'withdrawal','Demande de rétractation enregistrée');
      await queueMail(tx,order.buyer_email,'withdrawal',{title:'Rétractation MakeYourStory reçue',message:`Votre demande de rétractation pour la commande ${order.id} est enregistrée.`},order.id,`withdrawal.${order.id}`);
      await queueMail(tx,config.adminNotify,'withdrawal_internal',{title:'Rétractation MakeYourStory',message:'Une demande de rétractation doit être traitée.',link:`${config.origin}/admin/commandes/${order.id}`},order.id,`withdrawal-admin.${order.id}`);
    });
    privatePage(res);
    showPrivate(res,'Demande de rétractation enregistrée',panel('Demande enregistrée',btn('Revenir à ma création',pathTo(draft.id),true)),req.user,draft.template);
  });
  router.post(`${route}/depublier`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(d.paid_at,404,'Création introuvable.');
    await db.query('update selfserve_purchases set public_key=null where order_id=$1',[d.current_order_id]);
    res.redirect(303,pathTo(d.id));
  });
  router.get(`${route}/qr.png`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    const purchase=await getPurchase(d);
    const p=await livePurchase(purchase?.public_key);
    privatePage(res);
    res.set('Content-Disposition',req.query.afficher==='1'?'inline':'attachment; filename="makeyourstory-qr.png"').type('png')
      .send(await QRCode.toBuffer(`${config.origin}${publicTo(p.public_key)}`,{width:640,margin:4,errorCorrectionLevel:'M'}));
  });
  const sendPhoto=(res,photo)=>{
    assert(photo?.length,404,'Photo indisponible.');
    privatePage(res);
    res.set('Content-Security-Policy',"default-src 'none'; sandbox").type('webp').send(Buffer.from(photo));
  };
  router.get(`${route}/photo.webp`,async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    const row=await one(db,'select photo from selfserve_drafts where id=$1',[d.id]);
    sendPhoto(res,row?.photo);
  });
  router.get('/i/:key/photo.webp',async(req,res)=>{
    const p=await livePurchase(req.params.key);
    const row=await one(db,'select photo from selfserve_purchases where public_key=$1',[p.public_key]);
    sendPhoto(res,row?.photo);
  });
  router.get([`${route}/lieu.webp`,`${route}/decor.webp`],async(req,res)=>{
    const d=await owned(db,req,req.params.id);
    assert(req.path.endsWith('/'+photoTwoName(d.template)),404,'Photo indisponible.');
    const row=await one(db,'select venue_photo from selfserve_drafts where id=$1',[d.id]);
    sendPhoto(res,row?.venue_photo);
  });
  router.get(['/i/:key/lieu.webp','/i/:key/decor.webp'],async(req,res)=>{
    const p=await livePurchase(req.params.key);
    assert(req.path.endsWith('/'+photoTwoName(p.template)),404,'Photo indisponible.');
    const row=await one(db,'select venue_photo from selfserve_purchases where public_key=$1',[p.public_key]);
    sendPhoto(res,row?.venue_photo);
  });
  router.get('/i/:key',async(req,res)=>{
    const p=await livePurchase(req.params.key);
    privatePage(res);
    const contents={...p.snapshot,fetesBook:p.snapshot?.fetesBook===true,birthdayBook:p.snapshot?.birthdayBook===true,photoUrl:p.has_photo?`${publicTo(p.public_key)}/photo.webp`:null,venuePhotoUrl:p.has_venue_photo?`${publicTo(p.public_key)}/${photoTwoName(p.template)}`:null};
    res.set('Referrer-Policy','no-referrer').type('html').send(shell(p.template==='joyeuses-fetes'?'Vos vœux de Noël':'Votre faire-part',await renderDesign(p.template,contents,p.snapshot?.designVersion!=='cinema'),p.template,{immersive:true,wide:true}));
  });
}
