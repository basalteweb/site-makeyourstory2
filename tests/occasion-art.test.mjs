import test from 'node:test';
import assert from 'node:assert/strict';
import {occasionArtClasses,occasionArtFields,occasionDirectionPatch} from '../server/occasion-art.mjs';

const dance={scene:'danse',light:'velours',inspiration:'en boîte de nuit'};

test('la direction visuelle du modèle reçoit un appui dans le récit et vaut pour toutes les occasions',()=>{
  const source='Je souhaite faire mon anniversaire en boîte de nuit avec mes amis';
  const expected={artScene:'danse',artLight:'velours'};
  for(const slug of ['confettis','eternite','premiers-jours','a-table','billet-doux']){
    assert.deepEqual(occasionDirectionPatch(slug,dance,source),expected);
    assert.equal(occasionArtClasses(slug,expected),'art-scene-danse art-light-velours');
  }
  assert.deepEqual(occasionDirectionPatch('joyeuses-fetes',dance,source),{});
  const rose={scene:'roses',light:'eclat',inspiration:'dans le jardin de ma grand-mère'};
  assert.equal(occasionDirectionPatch('confettis',rose,'Nous mangerons dans le jardin de ma grand-mère.').artScene,'roses');
});

test('une relance, un âge ou une ambiance refusée ne suffisent pas à sélectionner un nouvel univers',()=>{
  for(const words of ['J’ai 20 ans !','Aucune idée.','Je ne veux pas aller en boîte de nuit.','On mange au jardin, sans soirée en boîte de nuit.','En boîte de nuit, ce n’est pas mon truc.']){
    assert.deepEqual(occasionDirectionPatch('confettis',dance,words),{},words);
  }
  assert.deepEqual(occasionDirectionPatch('confettis',dance,'Pas de restaurant, mais on ira en boîte de nuit.'),{artScene:'danse',artLight:'velours'});
  assert.deepEqual(occasionDirectionPatch('billet-doux',{...dance,scene:'malicious-url',light:'xxx'},'En boîte de nuit'),{});
});

test('la lumière peut évoluer seule et les anciens liens gardent leur apparence',()=>{
  assert.deepEqual(occasionDirectionPatch('billet-doux',{scene:null,light:'intime',inspiration:'un mot juste entre nous'},'Je voudrais un mot juste entre nous.'),{artLight:'intime'});
  assert.deepEqual(occasionArtFields('eternite',{artScene:'javascript:evil',artLight:'velours'}),{artScene:'',artLight:'velours'});
  assert.equal(occasionArtClasses('confettis',{birthdayBook:false,artScene:'danse'}),'');
  assert.equal(occasionArtClasses('billet-doux',{artScene:'signature',artLight:'signature'}),'');
});
