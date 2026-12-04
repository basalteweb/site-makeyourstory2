import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {templates,collectionCover} from '../server/selfserve-catalogue.mjs';
import {renderOccasionBook} from '../server/occasion-designs.mjs';
import {renderFetes} from '../server/template-joyeuses-fetes.mjs';
import {renderStudioVitrine} from '../server/public-studio.mjs';

for(const [slug,template] of Object.entries(templates)){
  test(`La couverture du catalogue et les pages de ${template.name} correspondent à la nouvelle édition`,async()=>{
    const render=slug==='joyeuses-fetes'?renderFetes:contents=>renderOccasionBook(slug,contents);
    const current=render({...template.sample,edition2026:true});
    const previous=render(template.sample);
    const marker=slug==='joyeuses-fetes'?'mf-edition':'mys-edition';
    assert.ok(current.includes(marker));
    assert.ok(!previous.includes(marker));
    assert.match(current,/aria-label="Page 1 sur [2-9]\d*"/);
    for(const [,id] of current.matchAll(/href="#([^"]+)"/g))assert.ok(current.includes(`id="${id}"`),id);
    const path=collectionCover(slug);
    assert.ok(renderStudioVitrine('index.html').includes(path));
    const catalogue=renderStudioVitrine('faire-parts.html');
    assert.ok(catalogue.includes(path));
    assert.ok(catalogue.includes(`<form method="post" action="/creer/brouillons"><input type="hidden" name="modele" value="${slug}">`));
    const image=await readFile(new URL('..'+path,import.meta.url));
    assert.equal(image.toString('ascii',8,12),'WEBP');
  });
}

test('La scène du café est réservée au modèle de démonstration',()=>{
  const {editionSample,...customer}=templates.eternite.sample;
  assert.ok(renderOccasionBook('eternite',{...customer,edition2026:true,editionSample}).includes('data-edition-demo="mariage-cafe"'));
  assert.ok(!renderOccasionBook('eternite',{...customer,edition2026:true}).includes('data-edition-demo'));
});
