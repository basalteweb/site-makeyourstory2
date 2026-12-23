const special = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => special[ch]);
const e = escapeHtml;
export const euro = (cents) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(cents ?? 0) / 100);
export const time = (value) => value ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(value)) : '—';
export const day = (value) => value ? String(value instanceof Date ? value.toISOString() : value).slice(0, 10).split('-').reverse().join('/') : '—';
export const dateInputValue = (value) => value instanceof Date ? value.toISOString().slice(0, 10) : value || '';
export const ref = (order) => `MYS-${order.number}`;
export const paymentNames = { pending: 'En attente', failed: 'Refusé', abandoned: 'Abandonné', paid: 'Payé', partial_refund: 'Remboursé en partie', refunded: 'Remboursé', included:'Accompagnement professionnel' };
export const projectNames = { confirmed: 'Commande confirmée', waiting_details: 'En attente de vos éléments', received: 'Éléments reçus', in_progress: 'Création en cours', first_version: 'Première version disponible', awaiting_approval: 'En attente de votre validation', revisions: 'Ajustements en cours', finalized: 'Création finalisée', published: 'Création publiée', archived: 'Création archivée' };

export const btn = (label, href, ghost = false) => `<a class="button ${ghost ? 'button--ghost' : 'button--pink'}" href="${e(href)}">${e(label)}</a>`;
export const submit = (label, ghost = false) => `<button class="button ${ghost ? 'button--ghost' : 'button--pink'}" type="submit">${e(label)}</button>`;
export const hidden = (name, value) => `<input type="hidden" name="${e(name)}" value="${e(value)}">`;
let fieldSequence=0;
export const helpControl=(label,help)=>help?`<details class="px-field-help" data-field-help><summary aria-label="Aide : ${e(label)}" title="En savoir plus"><span aria-hidden="true">?</span></summary><div class="px-help-content" role="note"><p>${e(help.text)}</p>${help.example?`<p><strong>Exemple :</strong> ${e(help.example)}</p>`:''}</div></details>`:'';
const fieldHeading=(id,label,help)=>`<div class="px-field-heading"><label id="${id}-label" for="${id}">${e(label)}</label>${helpControl(label,help)}</div>`;
export const field = (label, name, v = '', type = 'text', attr = '', help) => {
  if(!help) return `<label class="px-field"><span>${e(label)}</span><input type="${type}" name="${e(name)}" value="${e(v)}" ${attr}></label>`;
  const id=`px-field-${++fieldSequence}`;
  return `<div class="px-field">${fieldHeading(id,label,help)}<input id="${id}" aria-labelledby="${id}-label" type="${type}" name="${e(name)}" value="${e(v)}" ${attr}></div>`;
};
let areaSequence=0;
export const area = (label, name, v = '', attr = '', help) => {
  const id=`px-area-${++areaSequence}`;
  if(help) return `<div class="px-field">${fieldHeading(id,label,help)}<textarea id="${id}" aria-labelledby="${id}-label" name="${e(name)}" ${attr}>${e(v)}</textarea></div>`;
  return `<label class="px-field" for="${id}"><span id="${id}-label">${e(label)}</span><textarea id="${id}" aria-labelledby="${id}-label" name="${e(name)}" ${attr}>${e(v)}</textarea></label>`;
};
export const check = (label, name, yes = false, attr = '') => `<label class="px-check"><input type="checkbox" name="${e(name)}" ${yes ? 'checked' : ''} ${attr}><span>${label}</span></label>`;
let selectSequence=0;
export function select(label, name, options, selected, help) {
  const id=`px-select-${++selectSequence}`;
  if(help) return `<div class="px-field">${fieldHeading(id,label,help)}<select id="${id}" aria-labelledby="${id}-label" name="${e(name)}">${Object.entries(options).map(([key,text])=>`<option value="${e(key)}" ${String(selected)===key?'selected':''}>${e(text)}</option>`).join('')}</select></div>`;
  return `<label class="px-field" for="${id}"><span id="${id}-label">${e(label)}</span><select id="${id}" aria-labelledby="${id}-label" name="${e(name)}">${Object.entries(options).map(([key,text]) =>
    `<option value="${e(key)}" ${String(selected) === key ? 'selected' : ''}>${e(text)}</option>`).join('')}</select></label>`;
}
export const badge = (text) => `<span class="px-badge">${e(text)}</span>`;
export const empty = (text) => `<p class="px-empty">${e(text)}</p>`;
export const panel = (title, content) => `<section class="px-panel"><h2>${e(title)}</h2>${content}</section>`;
export const links = (entries) => `<nav class="px-tabs" aria-label="Rubriques">${entries.map(([label, href, picked]) => `<a href="${e(href)}"${picked ? ' aria-current="page"' : ''}>${e(label)}</a>`).join('')}</nav>`;
export const post = (action, html, attrs = '') => `<form method="post" action="${e(action)}" ${attrs}>${html}</form>`;

export function mediationDetails({ mediator, mediatorUrl, mediatorAddress, mediatorEmail, mediatorPhone }) {
  if (!mediator || !mediatorUrl || !mediatorAddress) return '';
  return [e(mediator), e(mediatorAddress), `<a class="px-link" href="${e(mediatorUrl)}">Site du médiateur</a>`,
    mediatorPhone ? `<a class="px-link" href="tel:${e(mediatorPhone.replace(/[^\d+]/g,''))}">${e(mediatorPhone)}</a>` : '',
    mediatorEmail ? `<a class="px-link" href="mailto:${e(mediatorEmail)}">${e(mediatorEmail)}</a>` : ''
  ].filter(Boolean).join(' · ');
}

export const draftsPath = '/creer/brouillons';
export const brandStyles = '<link rel="stylesheet" href="/assets/mys-maison.css?v=1">';
const wordmark = '<a href="/" class="mys-wordmark" aria-label="MakeYourStory, accueil"><span aria-hidden="true">✧</span>MakeYourStory</a>';
const navLink = (label, href, current) => `<a href="${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`;

export function brandHeader({ user, current } = {}) {
  const account = user?.admin ? ['Administration', '/admin/']
    : user?.space === 'pro' ? ['Espace professionnel', '/pro/'] : ['Mon espace', '/espace/?accueil=1'];
  const sections = user ? [account] : process.env.FILM_STUDIO==='true' ? [['Le film de Bulle','/#extrait'],['Questions','/#questions'],account] : [['Modèles', '/faire-parts.html'], ['Tarifs', '/tarifs.html'], ['Comment ça marche', '/comment-ca-marche.html'], account];
  const navigation = sections.map(([label, href]) => navLink(label, href, current)).join('')
    + (user ? post('/espace/deconnexion', '<button type="submit">Déconnexion</button>') : '');
  return `<header class="mys-masthead"><div class="mys-brand-wrap">${wordmark}
    <nav class="mys-nav" aria-label="Navigation principale">
      <div class="mys-nav-desktop">${navigation}</div>
      ${process.env.FILM_STUDIO==='true'?'<a class="mys-drafts-link" href="/">Le studio</a>':'<a class="mys-drafts-link" href="'+draftsPath+'"'+(current===draftsPath?' aria-current="page"':'')+'>Mes brouillons</a>'}
      <details class="mys-nav-mobile"><summary>Menu</summary><div class="mys-nav-panel">${navigation}</div></details>
    </nav></div></header>`;
}

export function brandFooter() {
  const pages = process.env.FILM_STUDIO==='true' ? [['Questions','/#questions'],['Écrire au studio','mailto:contact@makeyourstory.fr'],['CGV','/cgv.html'],['Rétractation','/retractation/'],['Mentions légales','/mentions-legales.html'],['Confidentialité','/confidentialite.html']] : [['FAQ','/faq.html'], ['Contact','/contact.html'], ['À propos','/a-propos.html'], ['Espace pro','/professionnels.html'],
    ['CGV','/cgv.html'], ['Mentions légales','/mentions-legales.html'], ['Confidentialité','/confidentialite.html'], ['Cookies','/politique-cookies.html']];
  return `<footer class="mys-colophon"><div class="mys-brand-wrap">${wordmark}
    <nav aria-label="Pied de page">${pages.map(([label, href]) => navLink(label, href)).join('')}</nav></div></footer>`;
}

export function page(title, content, options = {}) {
  const { eyebrow = '', user, wide = false, compact = false, immersive = false, current, paper = !user?.admin && user?.space !== 'pro' } = options;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow,noarchive"><title>${e(title)} · MakeYourStory</title>
  <link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/plateforme.css?v=20261123-pro-achats">${immersive?'':brandStyles}<script defer src="/assets/plateforme.js?v=20261123-studio"></script></head>
  <body class="px-body${immersive?' px-invitation-body':paper?' mys-paper':''}"><a class="skip" href="#contenu">Aller au contenu</a>${immersive?'':brandHeader({user,current})}<main id="contenu" class="px-wrap ${wide ? 'px-wide' : ''} ${compact ? 'px-compact' : ''}">
  ${immersive?'':`<div class="px-intro">${eyebrow ? `<p class="eyebrow">${e(eyebrow)}</p>` : ''}<h1>${e(title)}</h1></div>`}${content}</main>
  ${immersive?'<footer class="px-footer"><div class="px-wrap"><span>Une histoire signée MakeYourStory</span><a href="/contact.html">Contact</a><a href="/mentions-legales.html">Mentions légales</a><a href="/confidentialite.html">Confidentialité</a></div></footer>':brandFooter()}</body></html>`;
}

export function formProblem(res, error, back, user, backLabel = 'Revenir') {
  const status = error.status && error.status < 500 ? error.status : 503;
  const message = status < 500 ? error.message : 'Le service est momentanément indisponible. Réessayez dans quelques instants.';
  return res.status(status).send(page(status === 404 ? 'Page introuvable' : 'Vérifiez votre demande',
    `<div class="px-panel"><p role="alert">${e(message)}</p>${btn(backLabel, back, true)}</div>`, { user, compact: true }));
}

