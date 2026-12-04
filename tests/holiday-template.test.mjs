import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderFetes } from '../server/template-joyeuses-fetes.mjs';
import { holidayDemo } from '../bin/render-holiday-demo.mjs';

test('holiday demo uses the same festive renderer as custom cards', () => {
  assert.equal(holidayDemo(), readFileSync(new URL('../stories/demo/joyeuses-fetes.html', import.meta.url), 'utf8'));
  assert.match(renderFetes(), /Joyeuses fêtes/);
  assert.doesNotMatch(renderFetes(), /<audio|<iframe|<img|mf-practical/);
});
test('custom fields are escaped and optional details stay optional', () => {
  const result = renderFetes({title:'Noël <script>',message:'& "photo"',signature:'Famille <B>',date:'2026-12-24',photoUrl:'/media/family.webp?a=b&c=d',location:'Chez nous'});
  assert.match(result, /Noël &lt;script&gt;/);
  assert.match(result, /24 décembre 2026/);
  assert.match(result, /Famille &lt;B&gt;/);
  assert.match(result, /src="\/media\/family.webp\?a=b&amp;c=d"/);
  assert.match(result, /Chez nous/);
  for (const photoUrl of ['//example.com/x','https://example.com/x','javascript:alert(1)','/x" onerror="alert(1)']) assert.doesNotMatch(renderFetes({photoUrl}), /<img/);
  assert.doesNotThrow(() => renderFetes({date:'2026-88-99'}));
});

test('family keepsakes and both letters are independent and optional', () => {
  const grownups=renderFetes({title:'Entre amis',familyStory:'Nos retrouvailles',photoUrl:'/images/demo.webp',venuePhotoUrl:'/images/decor.webp'});
  assert.match(grownups,/Ouvrir notre Noël/);
  assert.match(grownups,/Ceux qui comptent/);
  assert.match(grownups,/La maison s’illumine/);
  assert.doesNotMatch(grownups,/Père Noël|lutins farceurs/);
  const optional=renderFetes({elvesNote:'Surprise & souvenirs',santaNote:'<script>Joyeux Noël</script>'});
  assert.match(optional,/Surprise &amp; souvenirs/);
  assert.match(optional,/&lt;script&gt;Joyeux Noël&lt;\/script&gt;/);
  assert.doesNotMatch(optional,/<script>|Notre Noël en famille/);
  assert.doesNotMatch(renderFetes(),/Ouvrir notre Noël|Courrier du pôle Nord/);
});
