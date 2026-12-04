import { escapeHtml as e } from './ui.mjs';

export const fetesDefaults = Object.freeze({
  title: 'Joyeuses fêtes',
  message: 'Que cette fin d’année vous laisse le souvenir des tables qui s’attardent, des rires qu’on entend de loin et des gens qu’on est heureux de retrouver.',
  signature: 'Avec toute notre affection',
});

function branch() {
  const shape = 'M5 267C83 235 123 172 183 49';
  const needles = Array.from({ length: 14 }, (_, i) => {
    const x = 33 + i * 10, y = 257 - i * 11;
    return `M${x} ${y}q-30 -17 -34 -44 M${x} ${y}q32 -1 52 -33`;
  }).join(' ');
  return `<svg viewBox="0 0 230 280" class="mf-branch" aria-hidden="true" focusable="false"><path class="mf-sprig" d="${shape} ${needles}"/><path class="mf-gilt" d="M37 249q54-9 111-100m-25 43q21-24 40-24m-29 12q-10-25-3-50m25 15q14-11 23-25"/><g class="mf-berries"><circle cx="165" cy="164" r="5"/><circle cx="174" cy="157" r="3"/><circle cx="132" cy="126" r="4"/><circle cx="175" cy="120" r="4"/></g></svg>`;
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
      <div class="mf-frame" aria-hidden="true"><div class="mf-corner mf-corner-top">${branch()}</div><div class="mf-corner mf-corner-bottom">${branch()}</div><span class="mf-spark mf-spark-one">✦</span><span class="mf-spark mf-spark-two">✧</span><span class="mf-spark mf-spark-three">✧</span></div>
      <div class="mf-copy"><span class="mf-seal" aria-hidden="true">✷</span><p class="mf-kicker" data-mys-label="Surtitre">${e(contents.kicker || 'Un hiver à partager')}</p>
      <h1 class="mf-title" data-mys-label="Titre principal">${e(title)}</h1><span class="mf-rule" aria-hidden="true">✦</span>
      <p class="mf-message" data-mys-label="Message de fêtes">${e(message)}</p>
      ${date || contents.location ? `<div class="mf-practical">${date ? `<p data-mys-label="Date">${e(date)}</p>` : ''}${contents.location ? `<p data-mys-label="Lieu">${e(contents.location)}</p>` : ''}</div>` : ''}
      <p class="mf-signature" data-mys-label="Signature">${e(signature)}</p></div>
      ${photo ? `<figure class="mf-photo"><img src="${e(photo)}" alt="${e(contents.photoAlt || 'Photo de la carte de fêtes')}" data-mys-label="Photographie"></figure>` : ''}
    </div>
    <footer class="mf-footer"><span aria-hidden="true">✧</span> MakeYourStory <span aria-hidden="true">✧</span></footer>
  </article>`;
}
