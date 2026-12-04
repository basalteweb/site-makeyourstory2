import {escapeHtml as e,day} from './ui.mjs';

export const occasions={
  'premiers-jours':{label:'Naissance',category:'naissance',product:'naissance',name:'Premiers jours',image:'/images/cat-naissance-bebe.webp',first:'Qui vient d’agrandir votre famille ? Racontez-moi un petit instant que vous aimeriez garder de ces premiers jours.',sample:{title:'Bonjour, Alma',message:'Depuis dimanche, une toute petite main referme ses doigts sur les nôtres.',story:'Elle s’appelle Alma. On essaye encore de dire son prénom sans sourire. Pour le moment, personne n’y arrive.',signature:'Camille et Lou'}},
  'confettis':{label:'Anniversaire',category:'anniversaire',product:'anniversaire',name:'Confettis',image:'/assets/mys-confettis-nuit.webp',first:'On organise une fête ou on souhaite un bel anniversaire à quelqu’un ? Racontez-moi ce que vous avez en tête.',sample:{title:'Trente tours de soleil',message:'Le prochain tour commence avec vous.',story:'Une longue table, une playlist qu’on connaît par cœur et vous autour. Voilà comment j’ai envie de fêter mes trente ans.',date:'2027-05-22',location:'Le jardin de Jeanne',details:'Dès 19 h. Apportez une chanson pour la soirée.',signature:'Jeanne'}},
  'billet-doux':{label:'Déclaration d’amour',category:'amour',product:'studio-amour',name:'Billet doux',image:'/images/hero-couple.webp',first:'Qu’aimeriez-vous lui dire aujourd’hui ? Un petit moment à deux peut être un joli point de départ.',sample:{title:'Notre banc',message:'À Clermont, il y a un banc qui restera toujours un peu à nous.',story:'Quand on passe devant, tu me demandes encore si on a cinq minutes. C’est ma question préférée.',signature:'Avec toi, toujours.'}},
  'a-table':{label:'Invitation libre',category:'invitation',product:'studio-invitation',name:'À la même table',image:'/images/cat-autres-evenements.webp',first:'Pour quelle occasion aimeriez-vous réunir vos invités ? Racontez-moi la soirée ou la journée que vous imaginez.',sample:{title:'On remet le couvert ?',message:'Il manque quelque chose à cette grande table. Vous.',story:'On a retrouvé le carnet de recettes de Paulette. Dimanche, on tente son fameux gratin. À vous de nous dire si on y est presque.',location:'Chez nous',details:'Dimanche à midi',signature:'Léa et Paul'}}
};
export const occasionTemplates=Object.fromEntries(Object.entries(occasions).map(([slug,t])=>[slug,{...t,amount:990,css:'/assets/mys-occasions.css?v=anniversaire-soiree-1',sample:slug==='confettis'?{...t.sample}:{...t.sample,photoUrl:t.image}}]));

const fullDate = new Intl.DateTimeFormat('fr-FR', {
  weekday:'long', day:'numeric', month:'long', year:'numeric', timeZone:'UTC'
});
const sentences = new Intl.Segmenter('fr', {granularity:'sentence'});

function printDate(raw) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const instant = valid ? new Date(raw+'T12:00:00Z') : null;
  if (!instant || !Number.isFinite(+instant) || instant.toISOString().slice(0,10)!==raw) return e(raw);
  const label=fullDate.format(instant);
  return `<time datetime="${e(raw)}">${e(label[0].toLocaleUpperCase('fr-FR')+label.slice(1))}</time>`;
}

function readingParagraphs(text) {
  return String(text||'').trim().split(/\n+/).filter(Boolean).flatMap(paragraph=>{
    const trimmed=paragraph.trim();
    if(trimmed.length<230)return [trimmed];
    const groups=[];
    let current='';
    for(const {segment} of sentences.segment(trimmed)){
      if(current && current.length+segment.length>180){
        groups.push(current.trim());
        current='';
      }
      current+=segment;
    }
    if(current)groups.push(current.trim());
    return groups;
  }).map(paragraph=>`<p>${e(paragraph)}</p>`).join('');
}

function birthdayPhoto(src,detail=false) {
  if(!src)return '';
  return `<figure class="birthday-photo${detail?' birthday-photo--story':''}"><img src="${e(src)}" alt="${detail?'Photo du récit':'Photo choisie pour cet anniversaire'}" decoding="async"${detail?' loading="lazy"':''}></figure>`;
}

function renderBirthday(c) {
  const program=(c.program||'').trim();
  const onlyTime=/^(?:(?:dès|à partir de|à|rendez-vous à)\s+)?(?:[01]?\d|2[0-3])\s*(?:h(?:eures?)?|:)\s*(?:[0-5]\d)?[.!]?$/iu.test(program);
  const place=[c.location,c.address].filter((v,i,items)=>v && items.indexOf(v)===i);
  const facts=[
    ['Date',c.date?printDate(c.date):''],
    ['Heure',onlyTime?e(program):''],
    ['Lieu',place.map(e).join('<br>')],
    ['Programme',onlyTime?'':e(program)],
    ['À savoir',e(c.details)]
  ].filter(([,body])=>body);
  const intro=(c.message||'').trim();
  const story=(c.story||'').trim();
  const art=story && story!==intro ? readingParagraphs(story) : '';
  const scenes=[];
  scenes.push({
    design:'cover',prev:'',next:'Ouvrir la carte',
    content:`<div class="birthday-heading"><p class="birthday-label">Anniversaire</p>
      <h1 tabindex="-1">${e(c.title)}</h1></div>${birthdayPhoto(c.photoUrl)}`
  });
  if(intro||art||c.venuePhotoUrl||(!facts.length&&c.signature)){
    const shortOpening=intro&&intro.length<=130;
    scenes.push({
      design:'story',prev:'La couverture',next:'Le rendez-vous',
      content:`<div class="birthday-story-copy">
        <h2 tabindex="-1" class="${shortOpening?'birthday-phrase':'birthday-visually-hidden'}">${shortOpening?e(intro):'Le message'}</h2>
        ${!shortOpening&&intro?readingParagraphs(intro):''}${art}
        ${!facts.length&&c.signature?`<p class="birthday-signature">${e(c.signature)}</p>`:''}</div>${birthdayPhoto(c.venuePhotoUrl,true)}`
    });
  }
  if(facts.length){
    scenes.push({
      design:'rendezvous',prev:scenes.length===1?'La couverture':'Le message',next:'',
      content:`<div class="birthday-ticket"><h2 tabindex="-1">Le rendez-vous</h2>
      <dl class="birthday-facts">${facts.map(([name,body])=>`<div><dt>${name}</dt><dd>${body}</dd></div>`).join('')}</dl>
      ${c.signature?`<p class="birthday-signature">${e(c.signature)}</p>`:''}</div>`
    });
  }
  const link=(number,label,prev)=>`<a href="#birthday-scene-${number}" data-birthday-page="${number}" class="${prev?'birthday-back':'birthday-forward'}">${prev?'<span aria-hidden="true">←</span> ':''}${e(label)}${prev?'':' <span aria-hidden="true">→</span>'}</a>`;
  return `<article class="oc-card oc-confettis" data-birthday-book>${scenes.map((scene,i)=>{
    const prev=i?link(i,scene.prev,true):'';
    const next=i<scenes.length-1?link(i+2,scene.next,false):'';
    return `<section class="birthday-scene birthday-scene--${scene.design}" id="birthday-scene-${i+1}" data-birthday-scene>
      <div class="birthday-scenery" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <div class="birthday-stage">${scene.content}</div>
      ${prev||next?`<nav class="birthday-nav" aria-label="Pages de la carte">${prev}${next}</nav>`:''}</section>`;
  }).join('')}</article>`;

}

export function renderOccasion(slug,c){
  if(slug==='confettis'&&c.birthdayBook!==false)return renderBirthday(c);
  const t=occasions[slug];
  const info=[c.date&&day(c.date),c.location,c.address,c.program,c.details].filter(Boolean);
  return `<article class="oc-card oc-${slug}"><header class="oc-cover"><div class="oc-copy"><p class="oc-label">${e(t.label)}</p><h1>${e(c.title)}</h1>${c.message?`<p class="oc-message">${e(c.message)}</p>`:''}</div>${c.photoUrl?`<figure><img alt="Photo choisie pour cette création" src="${e(c.photoUrl)}"></figure>`:''}</header><div class="oc-letter">${c.story?`<p>${e(c.story)}</p>`:''}${c.venuePhotoUrl?`<img class="oc-detail-photo" src="${e(c.venuePhotoUrl)}" alt="Deuxième photo choisie pour cette création">`:''}${info.length?`<div class="oc-info">${info.map(t=>`<p>${e(t)}</p>`).join('')}</div>`:''}${c.signature?`<footer>${e(c.signature)}</footer>`:''}</div></article>`;
}
