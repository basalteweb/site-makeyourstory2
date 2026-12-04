import {renderOccasionBook} from './occasion-designs.mjs';
import { escapeHtml as escape } from './ui.mjs';

const flower = `<svg viewBox="0 0 170 220" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"><path d="M75 217C80 179 87 132 94 105C102 79 105 53 99 30M80 185c-11-33-29-52-54-68m57 49c14-26 30-42 61-54M89 140c-17-23-31-39-56-50m58 40c13-34 25-42 46-54M96 102c-12-23-21-35-42-49M102 80c6-18 17-28 31-37"/><path d="M28 117C18 116 11 109 10 101c16 4 22 9 18 16Zm9 10c6-6 7-14 3-21-9 10-10 17-3 21Zm14 14c-11 0-23-5-26-12 15-1 24 5 26 12Zm93-29c8-8 17-12 24-9-6 10-14 14-24 9Zm-19 10c-1-9 3-17 10-21 2 10-1 17-10 21Zm-8 7c7 1 11 7 11 13-9 0-14-4-11-13ZM33 90C23 86 18 78 19 70c12 5 17 12 14 20Zm18 11c0-7 3-14 8-18 5 8 3 14-8 18Zm86-25c3-10 10-16 20-16-5 12-10 19-20 16Zm-15 12c-4-7-1-15 5-20 4 9 3 16-5 20ZM54 53C44 48 41 41 41 35c10 2 18 11 13 18Zm9 8c0-10 4-16 10-17 3 10-1 15-10 17Zm70-18c1-8 9-16 16-18-1 10-6 19-16 18Zm-16 13c-5-4-4-10 0-16 5 8 5 14 0 16Z"/><path d="M99 31c-5 2-10 2-13-2-2-4 0-8 5-9-6 0-9-5-6-10 2-5 8-3 12 1-3-7 2-11 7-10 5 2 6 6 3 12 6-4 12-3 14 2 1 5-4 8-10 7 4 2 5 7 2 10-3 4-9 3-14-1Z"/><circle cx="102" cy="21" r="3"/></g></svg>`;

function readableDate(raw) {
  const match=String(raw??'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match) return String(raw??'').trim();
  const value=new Date(`${match[0]}T12:00:00Z`);
  if(!Number.isFinite(value.valueOf())||value.toISOString().slice(0,10)!==match[0]) return '';
  return new Intl.DateTimeFormat('fr-FR',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}).format(value);
}

const clean = value => String(value??'').trim();
const introduction = value => clean(value)||'Nous serions heureux de vous avoir à nos côtés pour écrire ce nouveau chapitre.';
const timeline = value => clean(value).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>{
  const match=line.match(/^(\d{1,2}(?:\s*h(?:\s*\d{2})?|:\d{2}))\s*[·|–—-]\s*(.+)$/iu);
  return match ? {time:match[1],label:match[2]} : {time:'',label:line};
});
const stage = (kicker,title,inner,className='',id='') => `<section class="mys-eternite__chapter ${className}"${id?` id="${id}"`:''} data-eternite-reveal>
  <p class="mys-eternite__chapter-kicker">${kicker}</p><h2>${title}</h2>${inner}
</section>`;

export function renderEternite(contents={}) {
  if(contents.birthdayBook!==false)return renderOccasionBook('eternite',contents);
  const {title='',message='',date='',location='',signature='',photoUrl=null,story='',program='',address='',details='',venuePhotoUrl=null}=contents;
  const heading=clean(title)||'Camille & Julien';
  const dateLabel=readableDate(date);
  const initials=heading.split(/\s*(?:&|\bet\b)\s*/iu).map(part=>part.trim().match(/\p{L}/u)?.[0]).filter(Boolean).slice(0,2).join(' · ');
  const photo=typeof photoUrl==='string' && photoUrl.startsWith('/') && !photoUrl.startsWith('//') && !photoUrl.includes('\\') ? photoUrl : '';
  const venuePhoto=typeof venuePhotoUrl==='string' && venuePhotoUrl.startsWith('/') && !venuePhotoUrl.startsWith('//') && !venuePhotoUrl.includes('\\') ? venuePhotoUrl : '';
  const venueImage=venuePhoto?`<figure class="mys-eternite__venue-photo"><img src="${escape(venuePhoto)}" alt="Photo du lieu de la cérémonie" loading="lazy" decoding="async"></figure>`:'';
  const moments=timeline(program);
  const extended=!!(clean(story)||moments.length||clean(address)||clean(details)||venuePhoto);
  const map=clean(address)?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(clean(address)):'';
  const photoFigure=photo?`<figure class="mys-eternite__portrait"><img src="${escape(photo)}" alt="Photo du couple"${extended?' loading="lazy" decoding="async"':''}></figure>`:'';
  const chapterLinks=[
    clean(story)||photo?['eternite-histoire','L’histoire']:null,
    moments.length?['eternite-programme','Le programme']:null,
    clean(address)||clean(details)||venuePhoto?['eternite-infos','Les infos pratiques']:null
  ].filter(Boolean);
  const photoChapter=photo?`<section class="mys-eternite__chapter mys-eternite__chapter--cinema" id="eternite-histoire" data-eternite-reveal>
    <div class="mys-eternite__cinema-scene">${photoFigure}<div class="mys-eternite__cinema-title">
      <p class="mys-eternite__chapter-kicker">Notre histoire</p><h2>Le chemin<br>jusqu’à nous.</h2>
    </div></div>
    ${clean(story)?`<div class="mys-eternite__cinema-caption"><p class="mys-eternite__prose">${escape(story)}</p></div>`:''}
  </section>`:'';
  const photoClass=photo&&!extended?' mys-eternite--portrait':'';
  return `<article class="mys-eternite${extended?' mys-eternite--story':photoClass}" lang="fr" aria-label="Faire-part de mariage Éternité">
    <div class="mys-eternite__paper">
      ${extended?`<div class="mys-eternite__gate" aria-hidden="true"><span></span><span></span></div>`:''}
      <div class="mys-eternite__floral mys-eternite__floral--left">${flower}</div>
      <div class="mys-eternite__floral mys-eternite__floral--right">${flower}</div>
      <header class="mys-eternite__cover">
        <p class="mys-eternite__edition">Le début de notre plus belle histoire</p>
        <div class="mys-eternite__seal" aria-hidden="true"><span>${escape(initials||'∞')}</span></div>
        <p class="mys-eternite__occasion">Nous nous marions</p>
        <h1>${escape(heading)}</h1>
        ${dateLabel?`<p class="mys-eternite__date">${escape(dateLabel)}</p>`:''}
        ${location ? `<p class="mys-eternite__location">${escape(location)}</p>` : ''}
      </header>
      ${extended?`<a class="mys-eternite__open" href="#eternite-suite" data-eternite-open>Découvrir l’invitation <span aria-hidden="true">↓</span></a>`:
        `${photoFigure}<footer class="mys-eternite__note"><span aria-hidden="true">❦</span><p>${escape(introduction(message))}</p>${signature?`<p class="mys-eternite__signature">${escape(signature)}</p>`:''}</footer>`}
    </div>
    ${extended?`<div class="mys-eternite__body" id="eternite-suite" tabindex="-1">
      ${chapterLinks.length?`<nav class="mys-eternite__journey" aria-label="Dans cette invitation">${chapterLinks.map(([id,label])=>`<a href="#${id}">${label}</a>`).join('')}</nav>`:''}
      ${stage('Le mot des mariés','Nous avons choisi de dire oui.',`<p class="mys-eternite__prose">${escape(introduction(message))}</p>`,'mys-eternite__chapter--letter')}
      ${photoChapter||(clean(story)?stage('Notre histoire','Le chemin jusqu’à nous.',`<p class="mys-eternite__prose">${escape(story)}</p>`,'','eternite-histoire'):'')}
      ${moments.length?stage('Le grand jour','Les moments à partager.',`<ol class="mys-eternite__timeline">${moments.map((entry,i)=>`<li><span>${escape(entry.time||String(i+1).padStart(2,'0'))}</span><strong>${escape(entry.label)}</strong></li>`).join('')}</ol>`,'mys-eternite__chapter--programme','eternite-programme'):''}
      ${clean(address)||clean(details)||venuePhoto?stage('Avant de venir','Les infos pratiques.',`${venueImage}${location?`<p class="mys-eternite__venue">${escape(location)}</p>`:''}${address?`<p class="mys-eternite__prose">${escape(address)}</p>`:''}${details?`<p class="mys-eternite__prose">${escape(details)}</p>`:''}${map?`<a class="mys-eternite__open" href="${escape(map)}" target="_blank" rel="noopener noreferrer">Voir l’itinéraire <span aria-hidden="true">↗</span></a>`:''}`,'','eternite-infos'):''}
      <footer class="mys-eternite__goodbye"><span aria-hidden="true">❦</span><p>On a hâte de vous retrouver.</p><em>${escape(clean(signature)||heading)}</em></footer>
    </div>`:''}
  </article>`;
}
