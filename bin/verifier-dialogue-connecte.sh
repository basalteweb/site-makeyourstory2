#!/bin/bash
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
test "$EUID" -eq 0
test "$(pwd -P)" = /home/debian/mys-noel
test -f .env.recette.dialogue && test ! -L .env.recette.dialogue
[[ "$(stat -c '%a:%u' .env.recette.dialogue)" == 600:0 ]]
unset MYS_DIALOGUE_PUBLIC_ENABLED
set -a
source .env.recette.dialogue
set +a
MYS_RECETTE_SELFSERVE_ENABLED=true MYS_RECETTE_LEGACY_CHECKOUT_ENABLED=false sh bin/recette.sh
docker compose --project-name mys-recette --env-file .env.recette -f compose.yml -f compose.recette.yml exec -T app node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:3000';
assert.equal(process.env.APP_MODE,'test');
assert.equal(process.env.CHECKOUT_ENABLED,'false');
assert.equal(process.env.MAIL_MODE,'outbox');
assert.equal(process.env.MYS_DIALOGUE_TRANSCRIPTION,'openai');
let cookie='';
async function req(path,body,header={}){
  const headers={Cookie:cookie,...header};
  if(body!==undefined)headers.Origin=origin;
  const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers,body});
  const c=r.headers.getSetCookie()?.[0];if(c)cookie=c.split(';')[0];
  return r;
}
const created=await req('/creer/brouillons',new URLSearchParams({modele:'joyeuses-fetes'}));
assert.equal(created.status,303);
const draft=created.headers.get('location');
assert.match(draft,/^\/creer\/brouillons\/[0-9a-f-]{36}$/);
const editor=await req(draft);
assert.equal(editor.status,200);
const html=await editor.text();
assert.match(html,/data-mode="openai"/);
async function turn(step,message){
  const answer=await req(draft+'/conversation',JSON.stringify({step,message,history:[]}),{'Content-Type':'application/json','X-Studio':'1'});
  assert.equal(answer.status,200,'La clé, les droits du projet ou le modèle empêchent le test.');
  const data=await answer.json();
  assert.equal(data.mode,'openai');
  assert.equal(typeof data.reply,'string');
  return data;
}
const first=await turn('family','Premier souvenir inventé pour le test : nous avons posé un ruban vert sur le sapin. Écris une phrase courte sur ce souvenir.');
assert.ok(first.patch.familyStory,'Premier souvenir absent.');
const second=await turn('decor','Deuxième souvenir inventé pour le test : nous avons allumé une étoile bleue à la fenêtre. Écris une phrase courte sur ce souvenir.');
assert.ok(second.patch.decorStory,'Deuxième souvenir absent.');
assert.ok(!second.patch.familyStory,'Le deuxième souvenir ne doit pas écraser le premier.');
console.log('DIALOGUE_IA_RECETTE_OK : OpenAI a répondu sur deux chapitres fictifs, sans paiement ni message externe.');
JS
