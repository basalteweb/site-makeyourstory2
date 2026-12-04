import { escapeHtml as e, euro } from './ui.mjs';
import { templates } from './selfserve-catalogue.mjs';

const base='https://makeyourstory.fr';
const links={models:'/faire-parts.html',prices:'/tarifs.html',guide:'/comment-ca-marche.html',faq:'/faq.html',studio:'/creer/'};
const models=[
  {slug:'joyeuses-fetes',event:'voeux',tag:'Carte de vœux · Hiver',desc:'Votre famille, votre sapin, vos mots. Faites défiler vos souvenirs sous les lumières de Noël, avec, si vous le souhaitez, une lettre du pôle Nord.',kind:'winter',image:'/assets/mys-fetes-decor.webp?v=20261204-hiver'},
  {slug:'eternite',event:'mariage',tag:'Faire-part · Mariage',desc:'Une invitation à dérouler. Vos prénoms, vos photos, le programme et le lieu de votre journée prennent vie en plusieurs chapitres.',kind:'wedding',image:'/images/demo-mariage-hero.webp'}
];
const data={
  'index.html':{title:'Des moments qui méritent mieux qu’un message',description:'Créez gratuitement un faire-part de mariage ou une carte de vœux. Voyez votre création avant de payer et partagez-la par lien ou QR code.'},
  'faire-parts.html':{title:'Choisissez votre univers',description:'Découvrez Joyeuses fêtes et Éternité. Deux modèles, deux univers, à personnaliser gratuitement.'},
  'tarifs.html':{title:'Un prix clair. Aucun abonnement.',description:'Le studio et l’aperçu sont gratuits. Un paiement unique par création, uniquement au moment de publier.'},
  'comment-ca-marche.html':{title:'De vos premiers mots au premier partage',description:'Choisissez un modèle, personnalisez, vérifiez l’aperçu puis publiez quand il vous plaît.'},
  'faq.html':{title:'Les réponses, simplement',description:'Création, photos, connexion, paiement, lien et QR code : les réponses aux questions les plus fréquentes.'},
  'a-propos.html':{title:'Des souvenirs qui se partagent',description:'MakeYourStory est un studio français de faire-part et de cartes de vœux numériques.'},
  'contact.html':{title:'Parlons de votre création',description:'Une question sur votre carte ou votre faire-part ? Contactez MakeYourStory.'},
  '404.html':{title:'Cette page n’est plus disponible',description:'Revenez aux modèles actuels ou retrouvez votre création dans votre espace.'},
  'merci.html':{title:'Merci pour votre message',description:'Retrouvez les modèles proposés ou revenez vers votre espace client.'},
  'professionnels.html':{title:'Vous avez déjà un accès professionnel ?',description:'Retrouvez vos projets et votre espace professionnel MakeYourStory.'},
  'cgv.html':{title:'Conditions générales de vente'},'mentions-legales.html':{title:'Mentions légales'},'confidentialite.html':{title:'Confidentialité'},'politique-cookies.html':{title:'Politique de cookies'}
};
export const studioRetired=new Map(Object.entries({
  'album-emotion.html':'/faire-parts.html',
  'annonce-deces.html':'/faire-parts.html','faire-part-naissance.html':'/faire-parts.html','invitation-anniversaire.html':'/faire-parts.html',
  'invitation-mariage.html':'/creer/?evenement=mariage','commander.html':'/creer/',
  'demande-personnalisee.html':'/contact.html','avis.html':'/faire-parts.html','categories.html':'/faire-parts.html','exemples.html':'/faire-parts.html'
}));
const legal=new Set(['cgv.html','mentions-legales.html','confidentialite.html','politique-cookies.html']);
export const studioVitrineHas=path=>Object.hasOwn(data,path);
export const studioVitrineLegal=path=>legal.has(path);
export function studioSitemap() {
  const paths=['/','/faire-parts.html','/tarifs.html','/comment-ca-marche.html','/faq.html','/a-propos.html','/contact.html'];
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(path=>'<url><loc>'+base+path+'</loc></url>').join('')+'</urlset>';
}
const action=(text,href,kind='primary')=>`<a class="sv-button sv-button--${kind}" href="${e(href)}">${e(text)}${kind==='primary'?'<span aria-hidden="true">↗</span>':''}</a>`;
const eyebrow=text=>`<p class="sv-eyebrow">${e(text)}</p>`;
const stepData=[
  ['Choisissez un modèle','Ouvrez une démonstration. Sélectionnez l’univers qui ressemble à votre événement.'],
  ['Ajoutez vos mots et vos photos','Personnalisez à votre rythme sur téléphone ou ordinateur. Votre brouillon et son aperçu restent privés.'],
  ['Vérifiez, puis publiez','Pas de compte à créer ni de lien de connexion à ouvrir. Payez uniquement si l’aperçu vous plaît. Après Stripe, le lien et le QR code s’affichent sur le site.']
];
function steps() {
  return `<ol class="sv-steps">${stepData.map(([title,text],i)=>`<li><span>0${i+1}</span><h3>${e(title)}</h3><p>${e(text)}</p></li>`).join('')}</ol>`;
}
function cards({priceOnly=false}={}) {
  return `<div class="sv-models">${models.map(m=>{
    const t=templates[m.slug], demo='/creer/modeles/'+m.slug;
    return `<article class="sv-model sv-model--${m.kind}">
      ${priceOnly?'':`<a class="sv-model-art" href="${e(demo)}" aria-label="Voir la démonstration : ${e(t.name)}"><img src="${m.image}" alt="" width="780" height="460" loading="lazy"><span aria-hidden="true">✦</span></a>`}
      <div class="sv-model-copy">${eyebrow(m.tag)}<h3>${e(t.name)}</h3><p>${e(m.desc)}</p>
      <p class="sv-price"><strong>${e(euro(t.amount))} TTC</strong> <span>uniquement pour publier</span></p>
      <div class="sv-actions">${action('Choisir '+t.name,links.studio+'?evenement='+m.event)}${action('Voir la démo',demo,'quiet')}</div></div></article>`;
  }).join('')}</div>`;
}
function intro(path,tag,inside=''){
  const page=data[path];
  return `<section class="sv-intro sv-wrap">${eyebrow(tag)}<h1>${e(page.title)}</h1>${page.description?`<p>${e(page.description)}</p>`:''}${inside}</section>`;
}
const home=()=>`<section class="sv-home-hero">
  <div class="sv-home-bg" aria-hidden="true"></div>
  <div class="sv-home-content sv-wrap"><p class="sv-eyebrow sv-season"><span></span> Collections d’hiver</p>
  <h1>Les beaux moments<br>se <em>partagent.</em></h1>
  <p>Un faire-part de mariage qui se déroule comme votre histoire. Une carte de vœux qui fait entrer un peu de magie dans l’hiver. Créez la vôtre, gratuitement, avant de décider de la publier.</p>
  <div class="sv-actions">${action('Découvrir les modèles',links.models)}${action('Voir Joyeuses fêtes','/creer/modeles/joyeuses-fetes','ghost')}</div>
  <div class="sv-home-proof"><span>Aucun paiement pour créer</span><span>Sur téléphone et ordinateur</span><span>Lien et QR après paiement</span></div></div>
  <span class="sv-home-scene" aria-hidden="true">01 / COLLECTION D’HIVER</span>
</section>
<section class="sv-wrap sv-section"><div class="sv-section-head">${eyebrow('Deux univers, votre histoire')}<h2>Choisissez l’émotion.<br><em>Ajoutez vos mots.</em></h2></div>${cards()}</section>
<section class="sv-wrap sv-section sv-process"><div class="sv-section-head">${eyebrow('À votre rythme')}<h2>Créez d’abord.<br><em>Payez seulement si ça vous plaît.</em></h2></div>${steps()}</section>`;
function faq(months) {
  const questions=[
    ['Puis-je essayer avant de payer ?','Oui. Choisissez votre modèle, modifiez les textes, ajoutez vos photos et regardez la création complète. Le paiement sert à publier la version que vous avez validée.'],
    ['Faut-il créer un compte ?', 'Non. Aucun compte ni lien de connexion. Après paiement, le lien et le QR sont affichés et envoyés à l’adresse indiquée avec la confirmation. Si vous changez d’appareil, utilisez le code personnel de reprise fourni sur le site. Les invités n’ont besoin ni de compte ni d’e-mail.'],
    ['Quelles photos puis-je ajouter ?', 'Les photos JPG, PNG ou WebP sont acceptées jusqu’à 5 Mo chacune. Le modèle mariage propose un espace pour votre portrait à deux et un autre pour le lieu. Pour les fêtes, deux emplacements sont prévus : la famille et les décorations. Les photos sont facultatives.'],
    ['Comment partager le résultat ?', 'Une fois le paiement confirmé, ouvrez, copiez ou partagez le lien. Le QR code s’affiche au même endroit et peut être téléchargé. Toute personne à qui vous transmettez le lien peut le consulter.'],
    ['Combien de temps mon lien fonctionne-t-il ?', `La durée actuellement proposée est de ${months} mois après publication. Vérifiez la durée exacte rappelée sur votre aperçu avant de payer.`],
    ['Puis-je changer ma création après le paiement ?', 'La version publiée est celle que vous validez avant de payer. Vérifiez les prénoms, le lieu et la date dans l’aperçu. Vous pouvez retirer la création de la publication depuis votre espace.'],
    ['Le courrier du pôle Nord est-il obligatoire ?', 'Non. La lettre du Père Noël et le mot des lutins sont facultatifs. Vous pouvez faire une carte sobre pour adultes avec vos mots et vos souvenirs.'],
    ['Vendez-vous une version papier ?', 'Non. Les créations actuellement proposées sont numériques et se partagent par lien ou QR code. Aucune impression n’est incluse.'],
    ['Le RSVP est-il compris ?', 'Non. Les modèles proposés permettent de partager votre invitation ou votre carte. Le suivi des réponses des invités n’est pas inclus dans cette version.']
  ];
  return `<section class="sv-wrap sv-section sv-faq">${questions.map(([q,a])=>`<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join('')}</section>`;
}
function inner(path,months){
  if(path==='index.html')return home();
  if(path==='faire-parts.html')return intro(path,'Collection numérique')+`<section class="sv-wrap sv-section">${cards()}</section>`;
  if(path==='tarifs.html')return intro(path,'Tarifs de publication')+`<section class="sv-wrap sv-section">${cards({priceOnly:true})}<p class="sv-note">La publication est proposée pour ${e(months)} mois. L’aperçu avant paiement rappelle le prix et la durée. Lien et QR code sont inclus ; aucune impression n’est incluse.</p></section>`;
  if(path==='comment-ca-marche.html')return intro(path,'Trois étapes')+`<section class="sv-wrap sv-section">${steps()}<div class="sv-actions">${action('Choisir mon modèle',links.models)}</div></section>`;
  if(path==='faq.html')return intro(path,'Questions fréquentes')+faq(months);
  if(path==='contact.html')return intro(path,'Contact')+`<section class="sv-wrap sv-section"><div class="sv-text"><p>Si votre question concerne une commande, indiquez sa référence, sans partager vos données bancaires.</p><div class="sv-actions">${action('Écrire à MakeYourStory','mailto:contact@makeyourstory.fr')}${action('Mon espace','/espace/','quiet')}</div></div></section>`;
  if(path==='404.html'||path==='merci.html')return intro(path,path==='404.html'?'Page introuvable':'MakeYourStory')+`<section class="sv-wrap sv-section"><div class="sv-actions">${action('Découvrir les modèles',links.models)}${action('Mon espace','/espace/','quiet')}</div></section>`;
  if(path==='professionnels.html')return intro(path,'Espace professionnel')+`<section class="sv-wrap sv-section"><div class="sv-actions">${action('Ouvrir mon espace professionnel','/pro/')}${action('Contacter MakeYourStory','/contact.html','quiet')}</div></section>`;
  return intro(path,'À propos')+`<section class="sv-wrap sv-section"><div class="sv-text"><p>MakeYourStory est un studio de créations numériques édité par Basalte Web. Notre idée : donner aux petits et grands événements une page qui leur ressemble, sans vous demander de savoir créer un site.</p><p>Le design est prêt. Vos photos, vos mots et les détails de votre journée font le reste.</p><div class="sv-actions">${action('Découvrir les modèles',links.models)}</div></div></section>`;
}
export function renderStudioVitrine(path,{months=12,legalContent=''}={}){
  const copy=data[path], title=path==='index.html'?'MakeYourStory · Faire-part et cartes numériques':copy.title+' · MakeYourStory';
  const canonical=base+(path==='index.html'?'/':'/'+path);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(title)}</title><meta name="description" content="${e(copy.description||copy.title)}"><link rel="canonical" href="${e(canonical)}"><meta name="theme-color" content="#111a16">${path==='404.html'||path==='merci.html'?'<meta name="robots" content="noindex,nofollow">':''}
  <meta property="og:type" content="website"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(copy.description||copy.title)}"><meta property="og:image" content="${base}/assets/mys-fetes-decor.webp?v=20261204-hiver">
  <link rel="stylesheet" href="/assets/mys-vitrine.css?v=20261204-hiver"></head><body class="sv">
  <a class="sv-skip" href="#contenu">Aller au contenu</a>
  <header class="sv-top"><div class="sv-wrap sv-header-row"><a href="/" class="sv-brand" aria-label="MakeYourStory, accueil"><span aria-hidden="true">✧</span>MakeYourStory</a>
  <nav aria-label="Navigation principale"><a href="${links.models}">Modèles</a><a href="${links.prices}">Tarifs</a><a href="${links.guide}">Comment ça marche</a><a href="/espace/">Mon espace</a></nav></div></header>
  ${legalContent?legalContent.replace(/<main\b[^>]*>/i,'<main id="contenu" class="sv-wrap sv-legal">'):`<main id="contenu">${inner(path,months)}</main>`}
  <footer class="sv-footer"><div class="sv-wrap sv-footer-inner"><div><a href="/" class="sv-brand"><span aria-hidden="true">✧</span>MakeYourStory</a><p>Des créations numériques à partager.</p></div>
  <nav aria-label="Pied de page"><a href="/faq.html">FAQ</a><a href="/contact.html">Contact</a><a href="/a-propos.html">À propos</a><a href="/professionnels.html">Espace pro</a><a href="/cgv.html">CGV</a><a href="/mentions-legales.html">Mentions légales</a><a href="/confidentialite.html">Confidentialité</a><a href="/politique-cookies.html">Cookies</a></nav></div></footer>
  </body></html>`;
}
