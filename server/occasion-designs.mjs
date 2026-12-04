import {occasionArtClasses} from './occasion-art.mjs';
import {escapeHtml as e,day} from './ui.mjs';

export const occasions={
  'premiers-jours':{
    label:'Naissance',category:'naissance',product:'naissance',name:'Premiers jours',image:'/assets/mys-naissance-decor.webp',
    first:'Quand vous repensez à ces premiers jours avec votre bébé, quel moment aimeriez-vous raconter à vos proches ?',
    sample:{title:'Alma',momentTitles:['Sa main dans la nôtre','Le dessin plié en quatre','Pour plus tard'],message:'Notre fille est née dimanche. Depuis, son grand frère marche sur la pointe des pieds et nous, on prend beaucoup trop de photos.',
      photoUrl:'/assets/mys-naissance-portrait.webp',venuePhotoUrl:'/assets/mys-naissance-detail.webp',
      story:'Alma s’est endormie, la main refermée sur le doigt de Lou. Le café a refroidi sur la table. Lou n’aurait laissé sa place à personne.\nSon grand frère est venu avec un dessin plié en quatre. Il avait prévu de lui expliquer chaque couleur. Il a regardé ses joues, posé le dessin et murmuré : « Je te raconterai demain. »\nLe dessin est sur la commode. On lui garde aussi une place pour vos lettres. Un jour, on les lira à Alma.',
      signature:'Camille et Lou'}
  },
  confettis:{
    label:'Anniversaire',category:'anniversaire',product:'anniversaire',name:'Confettis',image:'/assets/mys-confettis-nuit.webp',
    first:'On organise une fête ou on souhaite un bel anniversaire à quelqu’un ? Racontez-moi ce que vous avez en tête.',
    sample:{title:'Trente tours de soleil',momentTitles:['La face A','À vous de choisir','À mes quarante ans'],message:'Mon père a retrouvé la cassette de mes dix ans. Qui vient écouter la face B ?',
      story:'Sur la première chanson, on m’entend demander à tout le monde de taper dans les mains. Quelqu’un renverse un verre, ma sœur chante deux mesures en avance et, dans le fond, mon père rit. J’avais complètement oublié ce rire-là.\nCette fois, je vous laisse choisir la musique. Glissez-moi le nom d’une chanson qu’on a partagée et je préparerai la bande-son. Même celle qu’on prétend tous avoir oubliée.\nLe plus beau serait qu’à quarante ans, en réécoutant ces chansons, je vous entende rire aussi.',
      date:'2027-05-22',location:'Le jardin de Jeanne',program:'19 h',details:'Envoyez-moi votre chanson avant le 15 mai.',signature:'Jeanne'}
  },
  'billet-doux':{
    label:'Déclaration d’amour',category:'amour',product:'studio-amour',name:'Billet doux',image:'/assets/mys-amour-decor.webp',
    first:'Qu’aimeriez-vous lui dire aujourd’hui ? Un petit moment à deux peut être un joli point de départ.',
    sample:{title:'Notre banc',momentTitles:['Le journal plié','Une couche de bleu','Tu as cinq minutes ?'],message:'À Clermont, il y a un banc qui restera toujours un peu à nous.',
      story:'Je me souviens de la peinture verte qui s’écaillait sur le dossier. Tu avais plié ton journal pour protéger ma robe. On avait tous les deux un train à prendre et aucun de nous ne regardait l’heure.\nL’autre jour, je suis passée devant. Ils l’ont repeint en bleu. J’ai pris une photo pour toi, puis je l’ai effacée. J’avais plus envie de t’y emmener.\nAlors, la prochaine fois que tu me demanderas si on a cinq minutes, j’espère que tu connais déjà ma réponse.',
      signature:'Je t’aime, Lou'}
  },
  'a-table':{
    label:'Invitation libre',category:'invitation',product:'studio-invitation',name:'À la même table',image:'/assets/mys-table-decor.webp',
    first:'Racontez-moi ce que vous avez prévu. Même si vous avez juste une idée pour l’instant, on peut partir de là.',
    sample:{title:'On remet le couvert ?',momentTitles:['Une recette en quatre lignes','Le plat bleu','La chaise de plus'],message:'J’ai enfin retrouvé le carnet de Paulette. Dimanche, on tente son gratin. Vous venez ?',
      story:'Sa recette tient en quatre lignes. À côté du fromage, elle avait écrit « assez », avec deux traits dessous. Paul affirme savoir combien ça fait. Il a acheté trois morceaux différents.\nOn a ressorti le plat bleu et la nappe à carreaux. Le carnet restera ouvert sur la table. Si vous vous rappelez de son fameux tour de main, c’est le moment de vous manifester.\nPaulette disait toujours qu’il y avait une chaise de plus. On a vérifié. Elle est pour vous.',
      location:'Chez Léa et Paul',date:'2027-03-14',program:'12 h',details:'Dites-nous combien de chaises ajouter autour de la table.',signature:'Léa et Paul'}
  }
};
export const occasionTemplates=Object.fromEntries(Object.entries(occasions).map(([slug,t])=>[slug,{...t,amount:990,css:'/assets/mys-occasions.css?v=albums-illustrations-5',sample:{...t.sample}}]));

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
  if(typeof src!=='string'||!/^\/(?![\/\\])/.test(src)||src.includes('\\'))return '';
  return `<figure class="birthday-photo${detail?' birthday-photo--story':''}"><img src="${e(src)}" alt="${detail?'Photo du récit':'Photographie d’ouverture'}" decoding="async"${detail?' loading="lazy"':''}></figure>`;
}

const bookThemes={
  confettis:{label:'Anniversaire',open:'Ouvrir la carte',letter:'Le message',moments:['L’histoire','La suite'],details:'Le rendez-vous'},
  'premiers-jours':{label:'Faire-part de naissance',open:'Tourner la page',letter:'Son prénom',moments:['Les premiers jours','Le carnet de famille'],details:'Les détails'},
  'billet-doux':{label:'Déclaration d’amour',open:'Décacheter la lettre',letter:'Le billet',moments:['Notre histoire','Entre les lignes'],details:'Les détails'},
  'a-table':{label:'Invitation',open:'Ouvrir l’invitation',letter:'Le mot d’invitation',moments:['Ce qui nous réunit','La suite'],details:'Le rendez-vous'},
  eternite:{label:'Faire-part de mariage',open:'Découvrir l’invitation',letter:'Le mot des mariés',moments:['Notre histoire','Le chemin à deux'],details:'Les infos pratiques'}
};

function storyLeaves(story){
  const blocks=story.split(/\n+/).map(p=>p.trim()).filter(Boolean);
  if(blocks.length<=1 && story.length>300){
    const list=[...sentences.segment(story)].map(s=>s.segment.trim());
    if(list.length>1){
      let cut=1;
      while(cut<list.length-1 && list.slice(0,cut).join(' ').length<story.length*.42)cut++;
      return [list.slice(0,cut).join(' '),list.slice(cut).join(' ')];
    }
  }
  if(blocks.length<=3)return blocks;
  const span=Math.ceil(blocks.length/3);
  return [blocks.slice(0,span),blocks.slice(span,2*span),blocks.slice(2*span)].filter(group=>group.length).map(group=>group.join('\n'));
}

function programmeList(program){
  return `<ol class="album-programme">${program.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
    const slot=line.match(/^(\d{1,2}(?:\s*h(?:\s*\d{2})?|:\d{2}))\s*[·|–—-]\s*(.+)$/iu);
    return slot?`<li><strong>${e(slot[1])}</strong> <span>${e(slot[2])}</span></li>`:`<li>${e(line)}</li>`;
  }).join('')}</ol>`;
}

export function renderOccasionBook(slug,c) {
  const theme=bookThemes[slug];
  const wedding=slug==='eternite';
  const program=(c.program||'').trim();
  const onlyTime=/^(?:(?:dès|à partir de|à|rendez-vous à)\s+)?(?:[01]?\d|2[0-3])\s*(?:h(?:eures?)?|:)\s*(?:[0-5]\d)?[.!]?$/iu.test(program);
  const ownProgramme=Boolean(wedding&&program&&!onlyTime);
  const place=[c.location,c.address].filter((v,i,items)=>v && items.indexOf(v)===i);
  const facts=[
    ['Date',c.date?printDate(c.date):''],
    ['Heure',onlyTime?e(program):''],
    ['Lieu',place.map(e).join('<br>')],
    ['Programme',!onlyTime&&!ownProgramme?e(program):''],
    ['À savoir',e(c.details)]
  ].filter(([,body])=>body);
  const intro=(c.message||'').trim();
  const story=(c.story||'').trim();
  const birth=slug==='premiers-jours';
  const leaves=story&&story!==intro?storyLeaves(story):[];
  const signature=c.signature?`<p class="birthday-signature">${e(c.signature)}</p>`:'';
  const coverPhoto=birthdayPhoto(c.photoUrl);
  const second=birthdayPhoto(c.venuePhotoUrl,true);
  // A second print can share its frame with a miniature of the portrait just seen.
  const detailPhoto=birth&&second&&coverPhoto&&c.venuePhotoUrl!==c.photoUrl
    ?`<div class="album-contact-sheet">${second}<span class="album-contact-mini" aria-hidden="true"><img src="${e(c.photoUrl)}" alt="" loading="lazy" decoding="async"></span></div>`
    :second;
  const scenes=[];
  const autograph='<!--album-autograph-->';
  const heading=(level,title,klass='birthday-phrase')=>`<h${level} class="${klass}" tabindex="-1">${e(title)}</h${level}>`;
  const narrative=(design,label,body,photo='')=>scenes.push({design,label,content:`<div class="birthday-story-copy">${body}${autograph}</div>${photo}`});
  if(birth && (intro||coverPhoto||leaves.length)){
    scenes.push({design:'cover',label:'Le prologue',content:`<div class="birthday-heading">
      <p class="birthday-label">${theme.label}</p>${heading(2,'Un prénom à vous confier','album-prologue')}${autograph}</div>`});
    narrative('reveal',theme.letter,`${heading(1,c.title||theme.label,'album-handwritten')}${readingParagraphs(intro)}`);
    if(coverPhoto)scenes.push({design:'portrait',label:'Le portrait',content:`${heading(2,'Le portrait','birthday-visually-hidden')}${coverPhoto}`});
  }else{
    scenes.push({design:'cover',label:'La couverture',content:`<div class="birthday-heading">
      <p class="birthday-label">${e(theme.label)}</p>${heading(1,c.title||theme.label,'album-title')}${autograph}</div>${coverPhoto}`});
    if(intro){
      const large=intro.length<=130;
      narrative('story',theme.letter,large?heading(2,intro):heading(2,theme.letter)+readingParagraphs(intro),!leaves.length&&!wedding?detailPhoto:'');
    }
  }
  for(const [index,leaf] of leaves.entries()){
    const last=index===leaves.length-1 && leaves.length>1;
    const label=(Array.isArray(c.momentTitles) && typeof c.momentTitles[index]==='string' && c.momentTitles[index].trim().slice(0,70)) || (last?'Le dernier mot':theme.moments[index]||theme.moments[0]);
    const image=index===0 && !wedding?detailPhoto:'';
    const design=last?'closing':index?'recollection':'memory';
    narrative(design,label,heading(2,label)+readingParagraphs(leaf),image);
  }
  if(!wedding&&detailPhoto&&!leaves.length&&(birth||!intro)){
    scenes.push({design:'recollection',label:'L’album photo',content:heading(2,'L’album photo','birthday-visually-hidden')+detailPhoto});
  }
  if(ownProgramme){
    scenes.push({design:'programme',label:'Au programme',content:`<div class="birthday-ticket"><h2 tabindex="-1">Au programme</h2>
      ${programmeList(program)}${autograph}</div>`});
  }
  if(facts.length||(wedding&&detailPhoto)){
    const map=wedding&&c.address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.address):'';
    scenes.push({design:'rendezvous',label:theme.details,content:`<div class="birthday-ticket"><h2 tabindex="-1">${e(theme.details)}</h2>
      ${facts.length?`<dl class="birthday-facts">${facts.map(([name,body])=>`<div><dt>${name}</dt><dd>${body}</dd></div>`).join('')}</dl>`:''}
      ${map?`<a class="album-directions" href="${e(map)}" target="_blank" rel="noopener noreferrer">Voir l’itinéraire</a>`:''}${autograph}</div>${wedding?detailPhoto:''}`});
  }
  const signed=scenes.findLast(scene=>scene.design==='closing') || scenes.at(-1);
  const link=(number,label,prev)=>`<a href="#birthday-scene-${number}" data-birthday-page="${number}" class="${prev?'birthday-back':'birthday-forward'}">${prev?'<span aria-hidden="true">←</span> ':''}${e(label)}${prev?'':' <span aria-hidden="true">→</span>'}</a>`;
  const edition=c.edition2026===true;
  const demo=edition&&wedding&&c.editionSample==='mariage-cafe'?' data-edition-demo="mariage-cafe"':'';
  return `<article class="oc-card oc-${slug} ${occasionArtClasses(slug,c)}${edition?' mys-edition':''}" data-birthday-book${demo}>${scenes.map((scene,i)=>{
    const sign=scene===signed?signature:'';
    const content=scene.content.includes(autograph)?scene.content.replace(autograph,()=>sign):scene.content+sign;
    const prev=i?link(i,scenes[i-1].label,true):'';
    const next=i<scenes.length-1?link(i+2,i?scenes[i+1].label:theme.open,false):'';
    const folio=edition?`<span class="edition-folio" aria-label="Page ${i+1} sur ${scenes.length}">${String(i+1).padStart(2,'0')} / ${String(scenes.length).padStart(2,'0')}</span>`:'';
    return `<section class="birthday-scene birthday-scene--${scene.design}" id="birthday-scene-${i+1}" data-birthday-scene>
      <div class="birthday-scenery" aria-hidden="true">${slug==='confettis'?'<i></i>'.repeat(8):''}</div>
      <div class="birthday-stage">${content}</div>
      ${prev||next?`<nav class="birthday-nav" aria-label="Pages de la carte">${prev}${folio}${next}</nav>`:''}</section>`;
  }).join('')}</article>`;
}

export function renderOccasion(slug,c){
  if(c.birthdayBook!==false)return renderOccasionBook(slug,c);
  const t=occasions[slug];
  const info=[c.date&&day(c.date),c.location,c.address,c.program,c.details].filter(Boolean);
  return `<article class="oc-card oc-${slug}"><header class="oc-cover"><div class="oc-copy"><p class="oc-label">${e(t.label)}</p><h1>${e(c.title)}</h1>${c.message?`<p class="oc-message">${e(c.message)}</p>`:''}</div>${c.photoUrl?`<figure><img alt="Photo choisie pour cette création" src="${e(c.photoUrl)}"></figure>`:''}</header><div class="oc-letter">${c.story?`<p>${e(c.story)}</p>`:''}${c.venuePhotoUrl?`<img class="oc-detail-photo" src="${e(c.venuePhotoUrl)}" alt="Deuxième photo choisie pour cette création">`:''}${info.length?`<div class="oc-info">${info.map(t=>`<p>${e(t)}</p>`).join('')}</div>`:''}${c.signature?`<footer>${e(c.signature)}</footer>`:''}</div></article>`;
}
