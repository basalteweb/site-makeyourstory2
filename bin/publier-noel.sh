#!/bin/bash
set -Eeuo pipefail
umask 077
production=/home/debian/mys-production
test "$EUID" -eq 0
revision=${1:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
confirmation=${2:-}
[[ "$confirmation" == lancement-990-les-deux ]]
cd "$production"
test -f .env && test ! -L .env
grep -qx 'APP_URL=https://makeyourstory.fr' .env
test -f /etc/caddy/Caddyfile.before-mys-20261204-073257
test "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 https://makeyourstory.fr/)" = 503
grep -q 'mysMaintenance\|makeyourstory-maintenance' /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile.before-mys-20261204-073257 --adapter caddyfile >/dev/null 2>&1
compose() { docker compose --env-file .env --project-name makeyourstory "$@"; }
git_prod() { runuser -u debian -- git -C "$production" "$@"; }
test -z "$(git_prod status --porcelain --untracked-files=no)"
previous=$(git_prod rev-parse HEAD)
git_prod merge-base --is-ancestor "$previous" "$revision"
test "$(git_prod show "$revision:server/selfserve-catalogue.mjs" | grep -c 'amount:990,')" = 2
test "$(git_prod show "$revision:server/selfserve-catalogue.mjs" | grep -c 'amount:')" = 2
install -d -m 0700 .runtime/backups
exec 9>.runtime/deploiement.lock
flock -n 9
stamp=$(date -u +%Y%m%dT%H%M%SZ)
safe=$(mktemp -d "$production/.runtime/backups/noel-$stamp.XXXXXX")
oldApp=$(compose ps -q app)
test -n "$oldApp"
previousImage=$(docker inspect --format '{{.Image}}' "$oldApp")
imageTag=$(docker inspect --format '{{.Config.Image}}' "$oldApp")
[[ "$imageTag" =~ ^makeyourstory-app(:[a-zA-Z0-9._-]+)?$ ]]
rollbackTag="makeyourstory-app:noel-avant-$stamp"
docker image tag "$previousImage" "$rollbackTag"
cp -a .env "$safe/production.env"
cp -a /etc/caddy/Caddyfile "$safe/Caddy.maintenance"
printf '%s\n' "$previous" > "$safe/revision.txt"
compose exec -T database pg_dump -U makeyourstory -d makeyourstory -Fc > "$safe/database.dump"
compose exec -T database pg_restore --list < "$safe/database.dump" > /dev/null
test -s "$safe/database.dump"
echo 'SAUVEGARDE_NOEL_OK'
appChanged=0
caddyChanged=0
restore(){
  result=$?
  trap - EXIT
  if [[ "$result" != 0 ]]; then
    set +e
    if [[ "$caddyChanged" == 1 ]]; then
      cp -a "$safe/Caddy.maintenance" /etc/caddy/Caddyfile
      systemctl reload caddy
    fi
    if [[ "$appChanged" == 1 ]]; then
      cp -a "$safe/production.env" .env
      git_prod checkout --detach "$previous"
      docker image tag "$rollbackTag" "$imageTag"
      compose up -d --no-deps --force-recreate --no-build --wait --wait-timeout 120 app
    fi
    (curl -fsS --max-time 12 http://127.0.0.1:3000/healthz >/dev/null &&
     test "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 https://makeyourstory.fr/)" = 503) ||
      echo 'ALERTE_NOEL : contrôle du retour arrière à reprendre.'
    echo 'PUBLICATION_NOEL_NON_VALIDEE'
  fi
  exit "$result"
}
trap restore EXIT
trap 'printf "ECHEC_NOEL ligne %s : %s\n" "$LINENO" "${BASH_COMMAND%% *}" >&2' ERR
trap 'exit 130' INT
trap 'exit 143' TERM
appChanged=1
git_prod checkout --detach "$revision"
python3 - <<'PY'
from pathlib import Path
import os, re, tempfile
p=Path('.env')
assert not p.is_symlink()
st=p.stat()
assert st.st_mode & 0o077 == 0
values={'SELFSERVE_ENABLED':'true','LEGACY_CHECKOUT_ENABLED':'false','CHECKOUT_ENABLED':'true','TERMS_VERSION':'2026-12-04'}
lines=[l for l in p.read_text(encoding='utf-8').splitlines() if not (m:=re.match(r'^\s*(?:export\s+)?([A-Z_]+)\s*=',l)) or m[1] not in values]
fd,tmp=tempfile.mkstemp(prefix='.env.noel-',dir=p.parent)
with os.fdopen(fd,'w',encoding='utf-8') as f:
    os.fchown(f.fileno(),st.st_uid,st.st_gid)
    os.fchmod(f.fileno(),0o600)
    f.write('\n'.join(lines+[f'{k}={v}' for k,v in values.items()])+'\n')
    f.flush()
    os.fsync(f.fileno())
os.replace(tmp,p)
PY
compose config --quiet
compose build app
compose run --rm --no-deps -T --entrypoint node app --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import {configFrom} from './server/common.mjs';
import {openDatabase,one} from './server/db.mjs';
const config=configFrom();
assert.equal(config.mode,'production');
assert.equal(config.origin,'https://makeyourstory.fr');
assert.equal(config.selfserveEnabled,true);
assert.equal(config.legacyCheckout,false);
assert.equal(config.publicCheckout,true);
assert.ok(['ovh','resend'].includes(config.mailMode));
const database=await openDatabase({...config,migrate:true});
try {
 const a=await one(database,"select exists(select 1 from information_schema.columns where table_schema='makeyourstory' and table_name='selfserve_drafts' and column_name='venue_photo') as ready");
 assert.equal(a.ready,true);
 const months=await one(database,"select value from settings where key='publication_months'");
 assert.equal(Number(months?.value||12),12);
} finally { await database.close(); }
console.log('CONFIG_NOEL_OK');
JS
compose up -d --no-deps --force-recreate --no-build --wait --wait-timeout 120 app
localRoot=http://127.0.0.1:3000
publicRoot=https://makeyourstory.fr
request(){
  local uri=$1; shift
  if [[ "$uri" == https://makeyourstory.fr/* ]]; then
    curl --resolve makeyourstory.fr:443:127.0.0.1 --noproxy '*' -sS --max-time 15 "$@" "$uri"
  else
    curl --noproxy '*' -sS --max-time 15 "$@" "$uri"
  fi
}
page_check(){
  local root=$1 route=$2 result=$3 status
  status=$(request "$root$route" -o "$safe/$result" -w '%{http_code}')
  printf 'CONTROLE %s %s : %s\n' "$root" "$route" "$status"
  test "$status" = 200
}
smoke(){
  local root=$1 space
  page_check "$root" /healthz health.json
  grep -q '"status":"ok"' "$safe/health.json"
  page_check "$root" / home.html
  grep -q 'Les beaux moments' "$safe/home.html"
  grep -q 'Joyeuses fêtes' "$safe/home.html"
  grep -q 'Éternité' "$safe/home.html"
  if grep -qi 'Album Émotion' "$safe/home.html"; then return 1; fi
  page_check "$root" /tarifs.html prices.html
  test "$(grep -o '9,90' "$safe/prices.html" | wc -l)" = 2
  if grep -q '14,90' "$safe/prices.html"; then return 1; fi
  page_check "$root" /creer/modeles/joyeuses-fetes noel.html
  grep -q 'Une lettre du Père Noël' "$safe/noel.html"
  page_check "$root" /creer/modeles/eternite mariage.html
  grep -q 'Camille' "$safe/mariage.html"
  page_check "$root" /cgv.html terms.html
  grep -q 'Création dans le studio' "$safe/terms.html"
  grep -q '2026-12-04' "$safe/terms.html"
  page_check "$root" /stories/demo/mariage.html demo-historique.html
  page_check "$root" /assets/mys-fetes-atelier.webp atelier-test.webp
  space=$(request "$root/espace/" -o /dev/null -w '%{http_code} %{redirect_url}')
  printf 'CONTROLE %s /espace/ : %s\n' "$root" "$space"
  [[ "$space" == '303 '*'/espace/connexion' ]]
}
smoke "$localRoot"
echo 'RECETTE_PRODUCTION_SOUS_TRAVAUX_OK'
caddyChanged=1
caddyCandidate=$(mktemp /etc/caddy/.Caddyfile.noel.XXXXXX)
cp -a /etc/caddy/Caddyfile "$caddyCandidate"
cat /etc/caddy/Caddyfile.before-mys-20261204-073257 > "$caddyCandidate"
runuser -u caddy -- test -r "$caddyCandidate"
caddy validate --config "$caddyCandidate" --adapter caddyfile >/dev/null 2>&1
mv -f "$caddyCandidate" /etc/caddy/Caddyfile
systemctl reload caddy
smoke "$publicRoot"
echo 'MAKE_YOUR_STORY_PUBLIC_990_OK'
