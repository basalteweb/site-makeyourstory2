#!/bin/bash
set -Eeuo pipefail
set +x
umask 077
prod=/home/debian/mys-production
rev=${1:-}
[[ $EUID -eq 0 && $rev =~ ^[0-9a-f]{40}$ ]]
cd "$prod"
gitp(){ runuser -u debian -- git -C "$prod" "$@"; }
dc(){ docker compose --env-file .env --project-name makeyourstory "$@"; }
check_http(){ curl -fsS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 "https://makeyourstory.fr$1"; }
test -f .env && test ! -L .env && grep -qx 'APP_URL=https://makeyourstory.fr' .env
grep -qx MYS_DIALOGUE_PILOT_REQUIRED=false .env
grep -qx MYS_DIALOGUE_PUBLIC_ENABLED=true .env
install -d -m 0700 .runtime/backups
exec 9>.runtime/deploiement.lock
flock -n 9
test -z "$(gitp status --porcelain --untracked-files=no)"
previous=$(gitp rev-parse HEAD)
if [[ "$previous" == "$rev" ]]; then
  check_http /healthz >/dev/null
  echo 'DIRECTION_NOEL_EN_LIGNE'; exit 0
fi
gitp merge-base --is-ancestor "$previous" "$rev"
[[ "$previous" == 903f5130452d006b9b1a07bef6a3dbd35f3357da || "$previous" == 35ef3235e2e87bada2a07ca3384e07b5a586e696 || "$previous" == 6b4fa44a66e512a1e3c59ca0dbf1774836767c32 || "$previous" == 9481c0e26ed0ca294b474abf25348ac06196d7c2 || "$previous" == 682921a6cce82d45eb4017c65520617e8fb218d8 || "$previous" == eff2e241afa6a7c5e065e8b3436cafe27dcaa769 || "$previous" == e0fcf9fa7a0f5ee25d95249d7cc051c05027299f ]]
test -z "$(gitp diff --name-only "$previous" "$rev" -- db)"
test "$(gitp show "$rev:server/selfserve-catalogue.mjs" | grep -c 'amount:990,')" = 2
check_http / >/dev/null
app=$(dc ps -q app)
test -n "$app"
image=$(docker inspect --format '{{.Image}}' "$app")
tag=$(docker inspect --format '{{.Config.Image}}' "$app")
[[ "$tag" =~ ^makeyourstory-app(:[a-zA-Z0-9._-]+)?$ ]]
stamp=$(date -u +%Y%m%dT%H%M%SZ)
save=".runtime/backups/direction-noel-$stamp"
install -d -m 0700 "$save"
cp -p .env "$save/env.original"
printf '%s\n' "$previous" > "$save/revision"
oldTag="makeyourstory-app:avant-atelier-$stamp"
docker image tag "$image" "$oldTag"
printf '%s\n' "$oldTag" > "$save/image"
dc exec -T database pg_dump -U makeyourstory -d makeyourstory -Fc > "$save/base.dump"
dc exec -T database pg_restore --list < "$save/base.dump" >/dev/null
echo 'Sauvegarde vérifiée et image précédente conservée.'
changed=0
scratch=
restarting=0
rollback(){
  local rc=$?
  trap - EXIT
  [[ -z "$scratch" ]] || rm -rf -- "$scratch"
  if ((rc!=0 && changed)); then
    set +e
    cp -p "$save/env.original" .env
    gitp checkout --detach "$previous"
    docker image tag "$oldTag" "$tag"
    docker image tag "$oldTag" makeyourstory-app:latest
    if ((restarting)); then dc up -d --force-recreate --no-deps --no-build --wait --wait-timeout 120 app; fi
    if check_http / >/dev/null; then echo 'ATELIER_ANNULE_SITE_RETABLI'; else echo 'ATELIER_ANNULE_VERIFIER_LE_SITE'; fi
  fi
  exit "$rc"
}
trap rollback EXIT
changed=1
gitp checkout --detach "$rev"
dc build app
dc config --quiet
restarting=1
dc up -d --force-recreate --no-deps --no-build --wait --wait-timeout 120 app
check_http /healthz >/dev/null
check_http / >/dev/null
[[ "$(check_http /creer/modeles/eternite | grep -c 'Personnaliser gratuitement')" -ge 1 ]]
model_markup=$(check_http /creer/modeles/joyeuses-fetes)
grep -q 'mf-cinema-toggle' <<<"$model_markup"
grep -q 'mys-selfserve.css?v=20261204-studio-pc' <<<"$model_markup"
studio_css=$(check_http '/assets/mys-selfserve.css?v=20261204-studio-pc')
grep -Fq 'max-width:920px;margin-inline:auto' <<<"$studio_css"
privacy_markup=$(check_http /confidentialite.html)
grep -q 'id="guide-ia"' <<<"$privacy_markup"
status=$(curl -sS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 -o /dev/null -w '%{http_code}' https://makeyourstory.fr/creer/atelier-test)
[[ "$status" == 404 ]]
scratch=$(mktemp -d)
curl_live(){ curl -fsS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 "$@"; }
origin=https://makeyourstory.fr
curl_live -c "$scratch/cookies" "$origin/creer/modeles/joyeuses-fetes" >/dev/null
make_draft(){
  curl_live -b "$scratch/cookies" -c "$scratch/cookies" -H "Origin: $origin" \
    --data 'modele=joyeuses-fetes' -o /dev/null -w '%{redirect_url}' "$origin/creer/brouillons"
}
first=$(make_draft)
second=$(make_draft)
[[ "$first" == "$origin"/creer/brouillons/* && "$first" == "$second" ]]
studio=$(curl_live -b "$scratch/cookies" "$first")
grep -q 'mys-creation-stage--conversation' <<<"$studio"
grep -q 'mys-selfserve.js?v=20261204-direction-noel' <<<"$studio"
grep -q 'name="decorHeading"' <<<"$studio"
grep -q 'data-mys-guide-compose' <<<"$studio"
grep -q 'name="artWorld"' <<<"$studio"
grep -q 'name="artOrder"' <<<"$studio"
grep -q '20261204-direction-noel' <<<"$studio"
grep -q 'mys-selfserve.css?v=20261204-studio-pc' <<<"$studio"
resumption=$(curl_live -b "$scratch/cookies" "$origin/creer/modeles/joyeuses-fetes")
grep -q 'Reprendre ma carte' <<<"$resumption"
grep -q 'Créer une nouvelle carte' <<<"$resumption"
rm -rf -- "$scratch"; scratch=
echo 'DIRECTION_NOEL_EN_LIGNE'
