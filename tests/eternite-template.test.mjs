import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEternite } from '../server/template-eternite.mjs';

test('Éternité stays a compact invitation when optional chapters are empty',()=>{
  const html=renderEternite({title:'Léonie & Raphaël',signature:'Les mariés',photoUrl:'/images/demo-mariage-02.webp'});
  assert.match(html,/Léonie &amp; Raphaël/);
  assert.match(html,/Photo du couple/);
  assert.doesNotMatch(html,/eternite-suite|Voir l’itinéraire/);
});
test('Éternité renders only filled chapters and supports timed or free-form programmes',()=>{
  const html=renderEternite({
    title:'Léonie & Raphaël',story:'Un voyage & une rencontre.',program:'15 h 30 · La cérémonie\n20:00 — Le dîner\nPuis on danse',
    address:'7 rue des Tilleuls, Durtol',details:'Pensez à une veste.'
  });
  assert.match(html,/href="#eternite-suite"/);
  assert.match(html,/data-eternite-open/);
  assert.match(html,/href="#eternite-programme"/);
  assert.match(html,/id="eternite-programme" data-eternite-reveal/);
  assert.match(html,/Un voyage &amp; une rencontre/);
  assert.match(html,/<span>15 h 30<\/span><strong>La cérémonie/);
  assert.match(html,/<span>20:00<\/span><strong>Le dîner/);
  assert.match(html,/Puis on danse/);
  assert.match(html,/Pensez à une veste/);
  assert.match(html,/https:\/\/www\.google\.com\/maps\/search/);
  assert.doesNotMatch(html,/<audio|Photo du couple/);
  const simpleStory=renderEternite({story:'Nous nous sommes rencontrés en Auvergne.'});
  assert.doesNotMatch(simpleStory,/Les infos pratiques|Les moments à partager/);
});

test('Éternité uses a full photo chapter only if a photo was supplied',()=>{
  const text={title:'Léonie & Raphaël',story:'Nos premières années ensemble.'};
  assert.doesNotMatch(renderEternite(text),/mys-eternite__cinema-scene/);
  const html=renderEternite({...text,photoUrl:'/images/demo-mariage-02.webp'});
  assert.match(html,/mys-eternite__cinema-scene/);
  assert.match(html,/loading="lazy"/);
  assert.match(html,/Nos premières années ensemble/);
});
