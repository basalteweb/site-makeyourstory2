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
const letter=(kind,title,sender,body)=>body? `<section class="mf-letter mf-letter--${kind}" aria-label="${e(title)}">
  <div class="mf-mail"><p class="mf-kicker">Courrier du pôle Nord</p><h2>${e(title)}</h2>
  <div class="mf-envelope-seal" aria-hidden="true">${kind==='santa'?'✷':'✧'}</div>
  <p class="mf-letter-copy">${e(body)}</p><p class="mf-letter-signature">${e(sender)}</p></div></section>`:'';
const memory=(kind,title,desc,photo,alt,number)=>desc||photo?`<section class="mf-memory mf-memory--${kind}${photo?' mf-memory--has-photo':''}" aria-label="${e(title)}">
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

function winterJacket(title) {
  return `<summary class="mf-cinema-toggle" aria-label="Ouvrir ou refermer l’enveloppe">
    <span class="mf-cinema-closed-label mw-jacket">
      <span class="mw-frontispiece" aria-hidden="true"></span>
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

function winterOpening({photo, alt, kicker, title, message, date, location, signature, nextPage}) {
  return `<section id="noel-ouverture" tabindex="-1" class="mw-opening${photo?' mw-opening--photo':''}" aria-label="Les vœux">
    ${photo?`<figure class="mw-opening-photo"><img src="${e(photo)}" alt="${e(alt||'Photo de vos proches')}" data-mys-label="Photographie principale" decoding="async"></figure>`:'<div class="mw-boughs" aria-hidden="true"></div>'}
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
  const photo = safePhoto(contents.photoUrl);
  const decor=safePhoto(contents.venuePhotoUrl);
  const art=contents.immersiveEdition?cleanArt(contents):{};
  const portraitInAlbum=art.artLayout==='album'?photo:'';
  const heroPhoto=portraitInAlbum?'':photo;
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
    family:family?memory('family',contents.familyHeading||'Ceux qui comptent',contents.familyStory,portraitInAlbum,'Photo de vos proches',contents.festiveMoments?'Ce qui nous rassemble':'Nos souvenirs'):'',
    decor:memory('decor',(contents.decorHeading??'La maison s’illumine')||'Un instant de Noël',contents.decorStory,decor,contents.decorHeading===undefined?'Photo des décorations de Noël':'Photo du deuxième souvenir',contents.decorHeading===undefined?'Les lumières de Noël':contents.festiveMoments?'Les petits moments des fêtes':'Nos souvenirs'),
    letters:elves+santa
  };
  const order=art.artOrder==='courrier'?['letters','family','decor']:art.artOrder==='lumieres'?['decor','family','letters']:['family','decor','letters'];
  const ending=`<div class="mf-ending"><span aria-hidden="true">✦</span><p>${e(contents.ending||'Que la magie reste un peu plus longtemps.')}</p></div>`;
  const albumPages={
    family:[{id:'famille',link:contents.familyHeading||'Ceux qui comptent',html:chapters.family}],
    decor:[{id:'detail',link:contents.decorHeading||'Un instant de Noël',html:chapters.decor}],
    letters:[{id:'lutins',link:'Le mot des lutins',html:elves},{id:'pere-noel',link:'La lettre du Père Noël',html:santa}]
  };
  const pages=contents.fetesBook!==false && contents.immersiveEdition && firstChapter ? [
    ...order.flatMap(k=>albumPages[k]).filter(p=>p.html),
    {id:'dernier-mot',link:'Le dernier mot',html:ending}
  ] : [];
  const album=pages.length?winterAlbum(pages,edition):'';
  const kicker={atelier:'Courrier d’un Noël enchanté',lumieres:'Quand décembre s’allume',reveillon:'Au chaud, ensemble'};
  return `<article class="mf-card${edition?' mf-edition':''}${contents.immersiveEdition?' mf-immersive-edition':''}${artClasses}${firstChapter ? ' mf-story-card' : ''}" aria-label="Carte de fêtes">
    <details class="mf-cinema"${contents.cinemaOpen?' open':''}>${edition?winterJacket(title):cinemaEnvelope(title)}
    <div class="mf-cinema-content">
    ${edition?winterOpening({photo:heroPhoto,alt:contents.photoAlt,kicker:contents.kicker||kicker[art.artWorld]||'Un hiver à partager',title,message,date,location:contents.location,signature,nextPage:pages.length?'noel-page-'+pages[0].id:firstChapter?'noel-en-famille':''}):`<div class="mf-hero mf-cinema-shot${heroPhoto?' mf-cinema-shot--photo':' mf-cinema-shot--illustrated'}">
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
