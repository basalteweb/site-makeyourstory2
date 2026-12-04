import { writeFile } from 'node:fs/promises';
import { templates } from '../server/selfserve-catalogue.mjs';
import { renderFetes } from '../server/template-joyeuses-fetes.mjs';
export const demoExample = {
  ...templates['joyeuses-fetes'].sample,
  kicker: 'La magie des retrouvailles',
  title: 'Joyeuses fêtes',
  message: 'Que ces fêtes vous apportent des verres levés, des fous rires qui s’attardent et de doux souvenirs à garder tout l’hiver.',
  signature: 'Camille, Gabriel et toute la famille',
};
export function holidayDemo() {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Joyeuses fêtes, modèle de carte numérique MakeYourStory."><title>Joyeuses fêtes · MakeYourStory</title><link rel="stylesheet" href="../../assets/mys-fetes.css?v=20261204-noel"><script defer src="../../assets/mys-selfserve.js"></script></head>
<body style="margin:0;background:#102d25"><main>${renderFetes(demoExample)}</main></body></html>
`.replace(/^[ \t]+$/gm, '');
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  await writeFile(new URL('../stories/demo/joyeuses-fetes.html', import.meta.url), holidayDemo(), 'utf8');
}
