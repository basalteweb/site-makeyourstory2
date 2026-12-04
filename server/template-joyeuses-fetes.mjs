import { escapeHtml as e } from './ui.mjs';
import { cleanArt } from './fetes-art.mjs';

export const fetesDefaults = Object.freeze({
  title: 'Joyeuses fêtes',
  message: 'Que cette fin d’année vous laisse le souvenir des tables qui s’attardent, des rires qu’on entend de loin et des gens qu’on est heureux de retrouver.',
  signature: 'Avec toute notre affection',
});

function winterSeal() {
  return `<svg viewBox="0 0 74 74" class="mf-seal-art" aria-hidden="true" focusable="false">
    <circle cx="37" cy="37" r="31.5" fill="none" stroke="currentColor" opacity=".48"/>
    <circle cx="37" cy="37" r="27.5" fill="none" stroke="currentColor" stroke-dasharray="1 3" opacity=".6"/>
    <path d="M37 18l3.2 14.8L55 37l-14.8 3.2L37 56l-4.2-15.8L19 37l13.8-4.2z" fill="currentColor"/>
    <path d="M26 26l4 4m14 14 4 4m0-22-4 4M30 44l-4 4" stroke="currentColor" stroke-linecap="round" opacity=".62"/>
    <circle cx="37" cy="37" r="2" fill="#18332b"/>
  </svg>`;
}

function safePhoto(value) {
  const path = String(value || '');
  return /^\/(?!\/)[a-zA-Z0-9_/.~%+-]+(?:\?[a-zA-Z0-9_/.~%+=&-]+)?$/.test(path) ? path : '';
}

const sentences=new Intl.Segmenter('fr',{granularity:'sentence'});
const paragraphs=text=>String(text||'').split(/[\r\n\u2028\u2029]+/u).map(part=>part.trim()).filter(Boolean);
const parts=text=>Array.from(sentences.segment(text),item=>item.segment.trim()).filter(Boolean);
const wording=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/œ/g,'oe').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Match complete passages and complete sentences. Two memories about the same
// people or object must survive, even when only their last few words differ.
function withoutShared(text,other) {
  if(!text||!other)return text;
  const elsewhere=paragraphs(other);
  const keys=new Set([wording(other),...elsewhere.flatMap(p=>[p,...parts(p)].map(wording))]);
  if(keys.has(wording(text)))return '';
  let changed=false;
  const kept=paragraphs(text).flatMap(p=>{
    if(keys.has(wording(p))){changed=true;return [];}
    const all=parts(p);
    const remaining=all.filter(sentence=>!keys.has(wording(sentence)));
    if(remaining.length===all.length)return [p];
    changed=true;
    return remaining.join(' ')||[];
  }).join('\n\n');
  return changed?kept:text;
}

const ageWords='un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize'.split(' ');
const agePattern=new RegExp('\\b(\\d{1,2}|'+ageWords.join('|')+'|une) (?:ans?|annees?)\\b','gu');
function agesIn(text) {
  return Array.from(text.matchAll(agePattern),([,age])=>/^\d+$/u.test(age)?Number(age):age==='une'?1:ageWords.indexOf(age)+1);
}
const familyAroundTreeWords=new Set(('a ai as au aux ce cet cette ces chez d dans de des du en et il ils la le les l leur leurs un une autre '+
  'avec nos notre nous mes mon ma sa son ses on y pour tout tous ensemble autour milieu plus petit petits premier dernier aine cadet '+
  'ans an annees ages age arbre sapin noel famille enfants fils filles garcons lutins freres soeurs deux branches '+
  'avons ont fait faire decore decoree decorer installe installee installer prepare preparer pris trouve place etaient etait est sont etions reuni reunis reunies').split(/\s+/u));

// Especially old drafts often reformulated the two children's ages twice.
// Only discard a plain recital of those same facts beside a separate wish.
// Names, locations, actions and other words outside this narrow vocabulary stay.
function withoutRepeatedFamilyAges(message,stories) {
  if(!message)return message;
  const blocks=paragraphs(message).map(parts);
  const wish=blocks.flat().some(sentence=>{
    const text=wording(sentence);
    return /\b(vous|vos|toi|tes|amis|tous)\b/u.test(text)&&/\b(souhait\w*|fetes|voeux|joyeux|noel|embrass\w*)\b/u.test(text);
  });
  if(!wish)return message;
  const tree=/\b(sapin|arbre)\b/u;
  const children=/\b(fils|filles|enfants|garcons|lutins|freres|soeurs)\b/u;
  const memories=stories.flatMap(paragraphs).map(wording).filter(p=>tree.test(p)&&children.test(p));
  let changed=false;
  const kept=blocks.map(sentences=>sentences.filter(sentence=>{
    const line=wording(sentence);
    if(!tree.test(line)||!children.test(line))return true;
    const ages=agesIn(line);
    if(ages.length!==2||ages[0]===ages[1])return true;
    // “Dans la maison” is the neutral indoor setting. A particular room,
    // surname, town, other year or another decoration is an additional fact.
    const vocabulary=line.replace(/\b(?:dans la maison|a la maison|cette annee)\b/gu,' ').replace(agePattern,' ').trim().split(/\s+/u);
    if(vocabulary.some(word=>!familyAroundTreeWords.has(word)))return true;
    const same=memories.some(p=>{
      const theirs=agesIn(p);
      if(theirs.length!==2||ages[0]!==theirs[0]||ages[1]!==theirs[1])return false;
      const specific=line.match(/\b(fils|filles|garcons|freres|soeurs)\b/u)?.[1];
      return !specific||p.split(' ').includes(specific);
    });
    if(same)changed=true;
    return !same;
  }).join(' ')).filter(Boolean);
  return changed?kept.join('\n\n'):message;
}

function arrangeWinterText(raw) {
  const draft={...raw};
  draft.decorStory=withoutShared(draft.decorStory,draft.familyStory);
  for(const field of ['familyStory','decorStory']){
    const memory=draft[field];
    if(!memory||!draft.message)continue;
    const newMemory=withoutShared(memory,draft.message);
    if(newMemory){draft[field]=newMemory;continue;}
    const newOpening=withoutShared(draft.message,memory);
    if(newOpening){
      // Some old drafts put an entire three-act story in the opening, with
      // only the middle paragraph copied into the sole memory. Return its
      // unaddressed coda to that memory; keep wishes to the reader up front.
      const all=paragraphs(draft.message);
      const middle=all.findIndex(p=>wording(p)===wording(memory));
      const coda=all.slice(middle+1);
      const onlyMemory=!draft[field==='familyStory'?'decorStory':'familyStory'];
      const addressed=coda.some(p=>/\b(vous|vos|votre|tu|toi|tes|ton|ta|joyeux|souhaitons|souhaite)\b/u.test(wording(p)));
      if(onlyMemory&&middle>0&&coda.length&&!addressed){
        draft.message=all.slice(0,middle).join('\n\n');
        draft[field]=[memory,...coda].join('\n\n');
      }else{
        draft.message=newOpening;
      }
      continue;
    }
    // Older drafts sometimes saved the entire opening as the chapter. Where
    // possible, let the first paragraph open the book and the rest develop it.
    const blocks=paragraphs(memory);
    const split=blocks.length>1?blocks:parts(memory);
    if(split.length>1){
      draft.message=split[0];
      draft[field]=split.slice(1).join(blocks.length>1?'\n\n':' ');
    }else{
      draft.message='À vous qui ouvrez ces pages, joyeux Noël.';
    }
  }
  draft.message=withoutRepeatedFamilyAges(draft.message,[draft.familyStory,draft.decorStory]);
  if(draft.ending)draft.ending=withoutShared(draft.ending,[draft.message,draft.familyStory,draft.decorStory].filter(Boolean).join('\n\n'));
  return draft;
}

const winterMotifs=[
  {words:/\bsapins?\b/,art:'sapin',heading:'Entre les branches du sapin'},
  {words:/\betoiles? (?:en carton|dans (?:le|du) carton)\b/,art:'ornement',heading:'Une étoile en carton'},
  {words:/\bboules? de noel\b/,art:'ornement',heading:'Les boules de Noël'},
  {words:/\bguirlandes?\b/,art:'ornement',heading:'Au fil des guirlandes'},
  {words:/\b(biscuits?|sables?|pain d epices)\b/,art:'biscuits',heading:'Les douceurs de Noël'},
  {words:/\b(illuminations?|lanternes?)\b/,art:'lanterne',heading:'Les lumières de décembre'},
  {words:/\b(balades?|promenades?)\b/,art:'lanterne',heading:'À la promenade'},
  {words:/\b(neige|luge)\b/,art:'lanterne',heading:'Un instant d’hiver'},
  {words:/\b(lettres?|enveloppes?|courrier)\b/,art:'lettre',heading:'Quelques mots sur le papier'}
];
function winterMotif(text) {
  const copy=wording(String(text||''));
  return winterMotifs.find(motif=>{
    const match=motif.words.exec(copy);
    return match&&!/\b(?:sans|pas de|aucun|aucune) (?:le |la |les |de )?$/.test(copy.slice(0,match.index));
  });
}
const standardHeadings=new Set(['ceux qui comptent','nos souvenirs','un instant de noel','la maison s illumine','les petits moments des fetes','notre noel','un souvenir de noel','ce qui nous rassemble']);
function memoryHeading(heading,story,caption,alt) {
  if(heading&&!standardHeadings.has(wording(heading)))return heading;
  const source=String(story||caption||'').trim();
  if(!source)return heading||alt;
  const motif=winterMotif(source);
  if(motif)return motif.heading;
  const first=(parts(source)[0]||source).split(/[,;:!?\n]/u)[0].replace(/[.]+$/u,'').trim();
  if(first.length>=6&&first.length<=58&&wording(first)!==wording(source))return first;
  const scene=first.match(/\b((?:autour de|près de|avec|sous|devant|dans|chez|au bord de|au|aux)\s+.+)$/iu)?.[1];
  if(scene&&scene.length<=52&&wording(scene)!==wording(source))return scene[0].toLocaleUpperCase('fr')+scene.slice(1);
  const words=first.split(/\s+/u);
  const excerpt=words.slice(0,Math.min(7,words.length-1)).join(' ');
  return excerpt.length>=7&&excerpt.length<=58?excerpt.replace(/[.,;:!?]+$/u,'')+'…':alt;
}

function winterPhotoPages(contents,art,primary,second) {
  const photos={opening:'',family:'',decor:''};
  if(primary){
    const goesInChapter=contents.photoPlacement==='chapitre'||(contents.photoPlacement!=='ouverture'&&(contents.familyStory||art.artLayout==='album'));
    photos[goesInChapter?'family':'opening']=primary;
  }
  if(second&&second!==primary){
    if(contents.venuePlacement==='ouverture'&&contents.photoPlacement!=='ouverture'){
      if(photos.opening)photos.family=photos.opening;
      photos.opening=second;
    }else{
      photos.decor=second;
    }
  }
  return photos;
}

const letter=(kind,title,sender,body)=>body? `<section class="mf-letter mf-letter--${kind}" aria-label="${e(title)}">
  <div class="mf-mail"><p class="mf-kicker">Courrier du pôle Nord</p><h2>${e(title)}</h2>
  <div class="mf-envelope-seal" aria-hidden="true">${kind==='santa'?'✷':'✧'}</div>
  <p class="mf-letter-copy">${e(body)}</p><p class="mf-letter-signature">${e(sender)}</p></div></section>`:'';
const memory=(kind,title,desc,photo,alt,number,illustration)=>desc||photo?`<section class="mf-memory mf-memory--${kind}${photo?' mf-memory--has-photo':''}" aria-label="${e(title)}"${illustration&&!photo?` data-winter-illustration="${illustration}"`:''}>
  ${photo?`<figure class="mf-memory-photo"><img src="${e(photo)}" alt="${e(alt)}" data-mys-label="${e(alt)}" loading="lazy" decoding="async"></figure>`:''}
  <div class="mf-memory-copy"><p class="mf-kicker">${e(number)}</p><h2>${e(title)}</h2>
  ${desc?`<p class="mf-memory-text">${e(desc)}</p>`:''}</div></section>`:'';

function cinemaEnvelope(title) {
  return `<summary class="mf-cinema-toggle" aria-label="Ouvrir ou refermer l’enveloppe">
    <span class="mf-cinema-closed-label">
      <span class="mf-opening-kicker" aria-hidden="true">Une lettre pour vous</span>
      <span class="mf-opening-title" aria-hidden="true">${e(title)}</span>
      <span class="mf-envelope" aria-hidden="true">
        <span class="mf-envelope-paper"></span><span class="mf-envelope-face"></span><span class="mf-envelope-flap"></span>
        <span class="mf-wax">${winterSeal()}</span>
      </span>
      <span class="mf-opening-cta">Ouvrir l’enveloppe <span aria-hidden="true">↗</span></span>
    </span>
    <span class="mf-cinema-open-label">Refermer l’enveloppe</span>
  </summary>`;
}

function winterJacket(title,illustration) {
  return `<summary class="mf-cinema-toggle" aria-label="Ouvrir ou refermer l’enveloppe">
    <span class="mf-cinema-closed-label mw-jacket">
      <span class="mw-frontispiece" aria-hidden="true"${illustration?` data-winter-illustration="${illustration}"`:''}></span>
      <span class="mw-inscription">
        <span class="mw-address">Une lettre pour vous</span>
        <span class="mw-jacket-title">${e(title)}</span>
        <span class="mw-foil" aria-hidden="true">${winterSeal()}</span>
        <span class="mw-break-seal">Ouvrir l’enveloppe <span aria-hidden="true">→</span></span>
      </span>
    </span>
    <span class="mf-cinema-open-label">Refermer l’enveloppe</span>
  </summary>`;
}

function winterOpening({photo, alt, kicker, title, message, date, location, signature, nextPage, illustration}) {
  return `<section id="noel-ouverture" tabindex="-1" class="mw-opening${photo?' mw-opening--photo':''}" aria-label="Les vœux">
    ${photo?`<figure class="mw-opening-photo"><img src="${e(photo)}" alt="${e(alt||'Photo de vos proches')}" data-mys-label="Photographie principale" decoding="async"></figure>`:`<div class="mw-boughs" aria-hidden="true"${illustration?` data-winter-illustration="${illustration}"`:''}></div>`}
    <div class="mw-opening-copy"><p class="mw-eyebrow" data-mys-label="Surtitre">${e(kicker)}</p>
      <h1 data-mys-label="Titre principal">${e(title)}</h1>
      <p class="mw-greeting" data-mys-label="Message de fêtes">${e(message)}</p>
      ${date||location?`<div class="mw-where">${date?`<p data-mys-label="Date">${e(date)}</p>`:''}${location?`<p data-mys-label="Lieu">${e(location)}</p>`:''}</div>`:''}
      <p class="mw-sign" data-mys-label="Signature">${e(signature)}</p>
      ${nextPage?`<a class="mw-turn" href="#${nextPage}" data-mys-fetes-open>Tourner la page <span aria-hidden="true">→</span></a>`:''}
    </div>
  </section>`;
}

function winterAlbum(pages,edition){
  return `<div class="mf-album">${pages.map((page,i)=>{
    const previous=pages[i-1];
    const next=pages[i+1];
    const previousLink=previous||edition?`<a href="${previous?'#noel-page-'+previous.id:'#noel-ouverture'}" rel="prev"><span aria-hidden="true">←</span> Retour</a>`:'';
    const nextLink=next?`<a href="#noel-page-${next.id}" rel="next">${e(next.link)} <span aria-hidden="true">→</span></a>`:'';
    return `<div class="mf-album-page" id="noel-page-${page.id}" tabindex="-1">${page.html}
       ${previousLink||nextLink?`<nav class="mf-album-nav" aria-label="Pages de la carte">${previousLink}${edition?`<span class="mw-folio" aria-label="Page ${i+1} sur ${pages.length}">${i+1} / ${pages.length}</span>`:''}${nextLink}</nav>`:''}</div>`;
  }).join('')}</div>`;
}

/** Shared festive design for preview and publication. Input is plain text; photo, if present, must be a same-origin path. */
export function renderFetes(contents = {}) {
  const edition=contents.edition2026===true;
  const storyEdition=edition&&contents.winterStoryEdition===true;
  const source=contents;
  if(storyEdition)contents=arrangeWinterText(source);
  const photo = safePhoto(contents.photoUrl);
  const second=safePhoto(contents.venuePhotoUrl);
  const art=contents.immersiveEdition?cleanArt(contents):{};
  const photos=storyEdition?winterPhotoPages(source,art,photo,second):null;
  const portraitInAlbum=photos?photos.family:art.artLayout==='album'?photo:'';
  const heroPhoto=photos?photos.opening:portraitInAlbum?'':photo;
  const decor=photos?photos.decor:second;
  const mainAlt=photos&&heroPhoto===second?contents.venueCaption:contents.photoCaption;
  const familyArt=storyEdition?(winterMotif(source.familyStory||source.familyHeading)?.art||'lettre'):'';
  const decorArt=storyEdition?(winterMotif(source.decorStory||source.decorHeading)?.art||'lettre'):'';
  const coverMotifs=storyEdition?[source.familyStory,source.message,source.decorStory,source.title].map(winterMotif).filter(Boolean):[];
  const firstMotif=coverMotifs[0]?.art;
  const coverArt=storyEdition?(firstMotif==='ornement'&&coverMotifs.some(motif=>motif.art==='sapin')?'sapin':firstMotif||'lettre'):'';
  const familyHeading=storyEdition?memoryHeading(contents.familyHeading,source.familyStory,contents.photoCaption,'Le premier souvenir'):contents.familyHeading;
  const decorHeading=storyEdition?memoryHeading(contents.decorHeading,source.decorStory,contents.venueCaption,'Le deuxième souvenir'):contents.decorHeading;
  const artClasses=(art.artWorld?' mf-world-'+art.artWorld:'')+(art.artPace?' mf-pace-'+art.artPace:'');
  const family=Boolean(contents.familyStory||portraitInAlbum);
  const decoration=Boolean(decor||contents.decorStory);
  const firstChapter=family||decoration||contents.elvesNote||contents.santaNote||(edition&&contents.ending);
  const title = contents.title || fetesDefaults.title;
  const message = contents.message || fetesDefaults.message;
  const signature = contents.signature || fetesDefaults.signature;
  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(contents.date ?? '') ? new Date(contents.date + 'T12:00:00Z') : null;
  const date = isoDate && Number.isFinite(isoDate.valueOf())
    ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(isoDate)
    : contents.date;
  const elves=letter('elves','Le mot des lutins farceurs','Les lutins de l’atelier',contents.elvesNote);
  const santa=letter('santa','Une lettre du Père Noël','Le Père Noël',contents.santaNote);
  const chapters={
    family:family?memory('family',familyHeading||'Ceux qui comptent',contents.familyStory,portraitInAlbum,storyEdition&&contents.photoCaption||'Photo de vos proches',contents.festiveMoments?'Ce qui nous rassemble':'Nos souvenirs',familyArt):'',
    decor:memory('decor',(decorHeading??'La maison s’illumine')||'Un instant de Noël',contents.decorStory,decor,storyEdition&&contents.venueCaption||(contents.decorHeading===undefined?'Photo des décorations de Noël':'Photo du deuxième souvenir'),contents.decorHeading===undefined?'Les lumières de Noël':contents.festiveMoments?'Les petits moments des fêtes':'Nos souvenirs',decorArt),
    letters:elves+santa
  };
  const order=art.artOrder==='courrier'?['letters','family','decor']:art.artOrder==='lumieres'?['decor','family','letters']:['family','decor','letters'];
  const ending=storyEdition&&source.ending&&!contents.ending?'':`<div class="mf-ending"><span aria-hidden="true">✦</span><p>${e(contents.ending||'Que la magie reste un peu plus longtemps.')}</p></div>`;
  const albumPages={
    family:[{id:'famille',link:familyHeading||'Ceux qui comptent',html:chapters.family}],
    decor:[{id:'detail',link:decorHeading||'Un instant de Noël',html:chapters.decor}],
    letters:[{id:'lutins',link:'Le mot des lutins',html:elves},{id:'pere-noel',link:'La lettre du Père Noël',html:santa}]
  };
  const pages=contents.fetesBook!==false && contents.immersiveEdition && firstChapter ? [
    ...order.flatMap(k=>albumPages[k]).filter(p=>p.html),
    {id:'dernier-mot',link:'Le dernier mot',html:ending}
  ].filter(page=>page.html) : [];
  const album=pages.length?winterAlbum(pages,edition):'';
  const kicker={atelier:'Courrier d’un Noël enchanté',lumieres:'Quand décembre s’allume',reveillon:'Au chaud, ensemble'};
  return `<article class="mf-card${edition?' mf-edition':''}${contents.immersiveEdition?' mf-immersive-edition':''}${artClasses}${firstChapter ? ' mf-story-card' : ''}" aria-label="Carte de fêtes">
    <details class="mf-cinema"${contents.cinemaOpen?' open':''}>${edition?winterJacket(title,coverArt):cinemaEnvelope(title)}
    <div class="mf-cinema-content">
    ${edition?winterOpening({photo:heroPhoto,alt:storyEdition&&mainAlt||contents.photoAlt,kicker:contents.kicker||kicker[art.artWorld]||'Un hiver à partager',title,message,date,location:contents.location,signature,illustration:coverArt==='sapin'?'ornement':coverArt,nextPage:pages.length?'noel-page-'+pages[0].id:firstChapter?'noel-en-famille':''}):`<div class="mf-hero mf-cinema-shot${heroPhoto?' mf-cinema-shot--photo':' mf-cinema-shot--illustrated'}">
      ${heroPhoto?`<img class="mf-cinema-photo" src="${e(heroPhoto)}" alt="${e(contents.photoAlt||'Photo de vos proches')}" data-mys-label="Photographie principale" decoding="async">`:''}
      <div class="mf-frame" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <div class="mf-nightlights" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="mf-copy"><span class="mf-seal" aria-hidden="true">${winterSeal()}</span><p class="mf-kicker" data-mys-label="Surtitre">${e(contents.kicker || kicker[art.artWorld] || 'Un hiver à partager')}</p>
      <h1 class="mf-title" data-mys-label="Titre principal">${e(title)}</h1><span class="mf-rule" aria-hidden="true">✦</span>
      <p class="mf-message" data-mys-label="Message de fêtes">${e(message)}</p>
      ${date || contents.location ? `<div class="mf-practical">${date ? `<p data-mys-label="Date">${e(date)}</p>` : ''}${contents.location ? `<p data-mys-label="Lieu">${e(contents.location)}</p>` : ''}</div>` : ''}
      <p class="mf-signature" data-mys-label="Signature">${e(signature)}</p>
      ${firstChapter?`<a class="mf-open" href="#noel-en-famille" data-mys-fetes-open>Ouvrir notre Noël <span aria-hidden="true">↓</span></a>`:''}</div>
    </div>`}
    ${firstChapter?`<div id="noel-en-famille" class="mf-chapters" tabindex="-1">
      ${album || order.map(key=>chapters[key]).join('')+ending}
    </div>`:''}
    <footer class="mf-footer"><span aria-hidden="true">✧</span> MakeYourStory <span aria-hidden="true">✧</span></footer>
    </div></details>
  </article>`;
}
