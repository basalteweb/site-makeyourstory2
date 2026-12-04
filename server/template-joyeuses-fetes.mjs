import { escapeHtml as e } from './ui.mjs';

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
/** Shared festive design for preview and publication. Input is plain text; photo, if present, must be a same-origin path. */
export function renderFetes(contents = {}) {
  const photo = safePhoto(contents.photoUrl);
  const title = contents.title || fetesDefaults.title;
  const message = contents.message || fetesDefaults.message;
  const signature = contents.signature || fetesDefaults.signature;
  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(contents.date ?? '') ? new Date(contents.date + 'T12:00:00Z') : null;
  const date = isoDate && Number.isFinite(isoDate.valueOf())
    ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(isoDate)
    : contents.date;
  return `<article class="mf-card${photo ? ' mf-with-photo' : ''}" aria-label="Carte de fêtes">
    <div class="mf-hero">
      <div class="mf-frame" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <div class="mf-nightlights" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="mf-copy"><span class="mf-seal" aria-hidden="true">${winterSeal()}</span><p class="mf-kicker" data-mys-label="Surtitre">${e(contents.kicker || 'Un hiver à partager')}</p>
      <h1 class="mf-title" data-mys-label="Titre principal">${e(title)}</h1><span class="mf-rule" aria-hidden="true">✦</span>
      <p class="mf-message" data-mys-label="Message de fêtes">${e(message)}</p>
      ${date || contents.location ? `<div class="mf-practical">${date ? `<p data-mys-label="Date">${e(date)}</p>` : ''}${contents.location ? `<p data-mys-label="Lieu">${e(contents.location)}</p>` : ''}</div>` : ''}
      <p class="mf-signature" data-mys-label="Signature">${e(signature)}</p></div>
      ${photo ? `<figure class="mf-photo"><img src="${e(photo)}" alt="${e(contents.photoAlt || 'Photo de la carte de fêtes')}" data-mys-label="Photographie"></figure>` : ''}
    </div>
    <footer class="mf-footer"><span aria-hidden="true">✧</span> MakeYourStory <span aria-hidden="true">✧</span></footer>
  </article>`;
}
