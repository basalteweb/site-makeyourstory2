import test from 'node:test';
import assert from 'node:assert/strict';
import {composeKeepsake} from '../server/christmas-keepsake.mjs';

test('le passage publié distingue les âges, préserve le geste et la période',()=>{
  const text=composeKeepsake('Cette année, nous avons fait le sapin en famille avec nos deux fils : le premier a 6 ans et le dernier 1 an.');
  assert.equal(text,'Six ans pour notre grand, un an pour son petit frère. Si l’on pouvait glisser un morceau de leur enfance entre ces pages, ce serait le moment où nous avons fait le sapin ensemble cette année.');
  assert.doesNotMatch(text,/premier Noël|prénom|rires|guirlande/iu);
});

test('la même construction suit les filles, une couronne bricolée et les âges effectivement confiés',()=>{
  const source='Samedi, nous avons bricolé une couronne en papier avec nos deux filles : la première a sept ans et la dernière deux ans.';
  assert.match(composeKeepsake(source),/^Sept ans pour notre grande, deux ans pour sa petite sœur\./);
  assert.match(composeKeepsake(source),/bricolé une couronne en papier ensemble samedi\.$/);
  const updated=composeKeepsake(source.replace('sept ans','huit ans'));
  assert.match(updated,/^Huit ans/);assert.doesNotMatch(updated,/sept/iu);
});

test('une activité musicale ou un autre objet conserve les accessoires et le genre inconnu des enfants',()=>{
  for(const action of ['chanté des chansons à la guitare','joué du violon','joué de l’accordéon','peint les cartes de vœux']){
    const output=composeKeepsake('Hier soir, nous avons '+action+' avec nos deux enfants : l’un a 10 ans, l’autre 4 ans.');
    assert.match(output,/^Dix ans et quatre ans : les deux âges de nos enfants\./);
    assert.ok(output.includes(action+' ensemble hier soir.'));
    assert.doesNotMatch(output,/fils|fille|frère|sœur|Noël/iu);
  }
});

test('l’objet, sa forme, sa provenance, son usage et les deux protagonistes sont présents',()=>{
  const source='À Noël mon frère et moi avons ressorti le vieux moule à biscuits en forme de lune de notre grand-mère.';
  assert.equal(composeKeepsake(source),'Ce que mon frère et moi avons ressorti à Noël ? Le vieux moule à biscuits en forme de lune de notre grand-mère. Si ce souvenir portait des signatures, j’aimerais y voir son nom à côté des nôtres.');
});

test('aucune terminaison de participe ne repose sur un genre supposé',()=>{
  for(const [object,noun] of [
    ['la vieille boîte à musique en bois','La vieille boîte à musique en bois'],
    ['les anciennes clochettes en argent','Les anciennes clochettes en argent'],
    ['l’accordéon rouge','L’accordéon rouge'],
    ['l’ancienne horloge','L’ancienne horloge']
  ]){
    const text=composeKeepsake('Pendant les vacances, ma sœur et moi avons retrouvé '+object+' de nos grands-parents.');
    assert.equal(text,'Ce que ma sœur et moi avons retrouvé pendant les vacances ? '+noun+' de nos grands-parents. Si ce souvenir portait des signatures, j’aimerais y voir leurs noms à côté des nôtres.');
  }
});

test('si aucun moment n’a été confié, aucune date ni occasion n’est ajoutée',()=>{
  const text=composeKeepsake('Ma tante et moi avons utilisé les partitions de ma mère.');
  assert.match(text,/Ce que ma tante et moi avons utilisé \? Les partitions de ma mère\./);
  assert.doesNotMatch(text,/Noël|cette année|hiver|décembre/iu);
});

test('lorsqu’une autre scène, une réserve ou une précision échappe à la structure, le module se tait',()=>{
  for(const source of [
    'À Noël mon frère et moi avons ressorti le moule de notre grand-mère. Puis papa est arrivé.',
    'À Noël mon frère et moi avons ressorti le moule de notre grand-mère après le repas.',
    'À Noël mon frère et moi avons ressorti le moule de ma mère de ma grand-mère.',
    'Hier ma tante et moi avons retrouvé les feuillets de ma tante.',
    'Nous avons fait une couronne sans ruban avec nos deux filles : la première a 7 ans et la dernière 2 ans.',
    'Nous avons préparé une fête avec nos deux fils : la première a 7 ans et la dernière 2 ans.',
    'Nous avons préparé une fête avec nos deux fils : le premier a 2 ans et le dernier 7 ans.',
    'Nous avons préparé une fête avec nos deux fils : le premier a 6 ans, pardon 7, et le dernier 1 an.',
    'Garde mot pour mot : ma sœur et moi avons repris les carnets de nos parents.',
    'Ma sœur et moi n’avons pas retrouvé la vieille boîte de notre mère.',
    'Ma sœur a retrouvé la vieille boîte de ma mère.',
    'Mes enfants et moi avons fait le sapin.','',null,['un récit']
  ])assert.equal(composeKeepsake(source),undefined,String(source));
});
