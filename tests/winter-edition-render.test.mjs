import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFetes } from '../server/template-joyeuses-fetes.mjs';

const modern={edition2026:true,winterStoryEdition:true,immersiveEdition:true,fetesBook:true};
const render=input=>renderFetes({...modern,...input});
const copy=(markup,cls)=>markup.match(new RegExp('<p class="'+cls+'"[^>]*>([\\s\\S]*?)</p>'))?.[1];
const chapter=(html,id)=>html.match(new RegExp('id="noel-page-'+id+'"[\\s\\S]*?(?=<div class="mf-album-page"|<footer)'))?.[0]||'';
const opening=html=>html.match(/<section id="noel-ouverture"[\s\S]*?<\/section>/)?.[0]||'';
const first=html=>copy(chapter(html,'famille'),'mf-memory-text');

test('ancien brouillon, une ouverture et un chapitre identiques peuvent se partager un souvenir',()=>{
  const text='Liam a choisi la place de l’étoile. Charlie tenait la guirlande.';
  const html=render({message:text,familyStory:text,familyHeading:'Ceux qui comptent'});
  assert.equal(copy(html,'mw-greeting'),'Liam a choisi la place de l’étoile.');
  assert.equal(first(html),'Charlie tenait la guirlande.');
  assert.doesNotMatch(chapter(html,'famille'),/Ceux qui comptent/);
});

test('la dédicace, un paragraphe partagé et le détail supplémentaire gardent leur place',()=>{
  const scene='Ce soir-là, notre sapin portait l’étoile de Liam.';
  const dedication='On vous envoie ce petit bout de décembre.';
  const extra='Charlie, lui, regardait les lumières.';
  const html=render({message:scene+'\r\n\r\n'+dedication,familyStory:scene.toUpperCase().replace('L’É','L\'É')+'\u2029'+extra,decorStory:'Nous avons porté le sapin chez vos grands-parents.'});
  assert.equal(copy(html,'mw-greeting'),scene+'\r\n\r\n'+dedication);
  assert.equal(first(html),extra);
  assert.match(chapter(html,'detail'),/chez vos grands-parents/);
});

test('une seule phrase partagée reste dans le chapitre, sans supprimer une autre scène très proche',()=>{
  const scene='Nous avons décoré le sapin avec nos deux fils de 6 ans et 1 an.';
  const other='Nous avons décoré le sapin avec nos deux nièces de 6 ans et 1 an.';
  const html=render({message:scene,familyStory:scene,decorStory:other,ending:scene});
  assert.notEqual(copy(html,'mw-greeting'),scene);
  assert.equal(first(html),scene);
  assert.equal(copy(chapter(html,'detail'),'mf-memory-text'),other);
  assert.doesNotMatch(html,/id="noel-page-dernier-mot"/);
  assert.equal(chapter(html,'famille').match(/<h2>(.*?)<\/h2>/)?.[1],'Entre les branches du sapin');
  assert.match(chapter(html,'famille'),/data-winter-illustration="sapin"/);
});

test('le vouvoiement et les différences de sens restent distincts, même sur des scènes très proches',()=>{
  const html=render({message:'Nous avons accroché la guirlande.',familyStory:'Nous n’avons pas accroché la guirlande.',familyHeading:'La guirlande de Manon'});
  assert.equal(copy(html,'mw-greeting'),'Nous avons accroché la guirlande.');
  assert.equal(first(html),'Nous n’avons pas accroché la guirlande.');
  assert.match(chapter(html,'famille'),/<h2>La guirlande de Manon<\/h2>/);
});

test('une seule phrase intégralement répétée au milieu de l’ouverture reste dans le chapitre',()=>{
  const html=render({message:'Pour vous, les amis. Liam a posé l’étoile. Joyeux Noël !',familyStory:'Liam a posé l’étoile.'});
  assert.equal(copy(html,'mw-greeting'),'Pour vous, les amis. Joyeux Noël !');
  assert.equal(first(html),'Liam a posé l’étoile.');
});

test('la photo suggérée pour chaque souvenir garde son emplacement et sa légende',()=>{
  const html=render({message:'On pense à vous.',familyStory:'Nous avons décoré le sapin.',decorStory:'Nous avons fait une promenade.',photoUrl:'/media/famille.webp',venuePhotoUrl:'/media/balade.webp',photoCaption:'Notre sapin',venueCaption:'La promenade',artLayout:'photo'});
  assert.doesNotMatch(opening(html),/<img/);
  assert.match(chapter(html,'famille'),/<img src="\/media\/famille.webp" alt="Notre sapin"/);
  assert.match(chapter(html,'detail'),/<img src="\/media\/balade.webp" alt="La promenade"/);
  assert.doesNotMatch(chapter(html,'famille'),/data-winter-illustration/);
  assert.equal(html.match(/<img /g)?.length,2);
});

test('une demande explicite d’ouverture pour la deuxième photo conserve les deux associations',()=>{
  const html=render({familyStory:'Sous le sapin.',photoUrl:'/media/une.webp',venuePhotoUrl:'/media/deux.webp',photoCaption:'Une',venueCaption:'Deux',venuePlacement:'ouverture'});
  assert.match(opening(html),/<img src="\/media\/deux.webp" alt="Deux"/);
  assert.match(chapter(html,'famille'),/<img src="\/media\/une.webp" alt="Une"/);
  assert.equal(html.match(/<img /g)?.length,2);
});

test('les motifs suivent les sujets et un sujet inconnu conserve ses mots et un ex-libris neutre',()=>{
  const html=render({familyStory:'Liam a préparé des biscuits.',decorStory:'Près du lampadaire, Léo a entonné un air de jazz.'});
  assert.match(chapter(html,'famille'),/data-winter-illustration="biscuits"/);
  assert.match(chapter(html,'detail'),/data-winter-illustration="lettre"/);
  assert.match(chapter(html,'detail'),/<h2>Près du lampadaire<\/h2>/);
  assert.doesNotMatch(html,/<img /);
});

test('une URL distante écartée laisse le souvenir et son illustration',()=>{
  const html=render({familyStory:'Les lumières du sapin.',photoUrl:'https://example.test/x.webp'});
  assert.doesNotMatch(html,/example\.test/);
  assert.match(chapter(html,'famille'),/data-winter-illustration="sapin"/);
  assert.equal(first(html),'Les lumières du sapin.');
});

test('le nouveau traitement reste opt-in pour les éditions déjà achetées',()=>{
  const sample={edition2026:true,immersiveEdition:true,fetesBook:true,message:'Le sapin est décoré.',familyStory:'Le sapin est décoré.',photoUrl:'/media/a.webp',artLayout:'photo'};
  const previous=renderFetes(sample);
  assert.equal(previous,renderFetes({...sample,winterStoryEdition:false}));
  assert.equal(copy(previous,'mw-greeting'),first(previous));
  assert.match(previous,/<h2>Ceux qui comptent<\/h2>/);
  assert.match(opening(previous),/src="\/media\/a.webp"/);
  assert.doesNotMatch(previous,/data-winter-illustration/);
});

test('un brouillon à trois paragraphes conserve la dédicace en tête et la chute avec son seul souvenir',()=>{
  const wish='Mes amis, cette carte est pour vous.';
  const memory='Nous avons fait le sapin avec nos deux fils.';
  const reflection='L’arbre garde la trace des petites mains.';
  const html=render({message:[wish,memory,reflection].join('\n\n'),familyStory:memory});
  assert.equal(copy(html,'mw-greeting'),wish);
  assert.equal(first(html),memory+'\n\n'+reflection);
});

const fleetingScene='Dans la maison, le sapin a pris place au milieu de nous, avec nos deux fils autour : l’un a 6 ans, l’autre 1 an.';
const readerWish='À vous, mes amis, je souhaite des fêtes qui laissent le temps s’étirer et les retrouvailles durer encore un peu.';
const treeChapter='Le sapin a trouvé sa place au milieu de nous, et ce geste en famille dit déjà Noël. Avec nos deux fils autour, l’un de six ans, l’autre de un an, il devient plus qu’un arbre : un rendez-vous simple, au milieu de nous, qui annonce la fête sans en faire trop.';

test('un ancien brouillon peut exprimer deux fois les mêmes âges et la même scène en d’autres mots',()=>{
  const html=render({message:fleetingScene+' '+readerWish,familyStory:treeChapter});
  assert.equal(copy(html,'mw-greeting'),readerWish);
  assert.equal(first(html),treeChapter);
  const old=renderFetes({...modern,winterStoryEdition:false,message:fleetingScene+' '+readerWish,familyStory:treeChapter});
  assert.equal(copy(old,'mw-greeting'),fleetingScene+' '+readerWish);
});

test('mêmes âges, mais un lieu, un prénom, une action ou une autre occasion restent dans l’ouverture',()=>{
  for(const detail of ['Chez Mamie à Lyon','Pour Liam','Après notre promenade','Pour la première fois','Dans le salon','Au marché de Noël']){
    const sentence=detail+', nous avons décoré le sapin avec nos deux fils de 6 ans et 1 an.';
    const html=render({message:sentence+' '+readerWish,familyStory:treeChapter});
    assert.equal(copy(html,'mw-greeting'),sentence+' '+readerWish,detail);
  }
  assert.equal(copy(render({message:fleetingScene,familyStory:treeChapter}),'mw-greeting'),fleetingScene);
  assert.equal(copy(render({message:fleetingScene+' '+readerWish,familyStory:treeChapter.replace('six ans','sept ans')}),'mw-greeting'),fleetingScene+' '+readerWish);
});
