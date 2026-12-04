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
gitp merge-base --is-ancestor "$previous" "$rev"
[[ "$previous" == a12da193bd43ad3c163044e47c41870abb9e01da || "$previous" == fb86e5757ea73eed9059a71fb76d430356d36bcb ]]
test -z "$(gitp diff --name-only "$previous" "$rev" -- db)"
test "$(gitp show "$rev:server/selfserve-catalogue.mjs" | grep -c 'amount:990,')" = 2
check_http / >/dev/null
app=$(dc ps -q app)
test -n "$app"
image=$(docker inspect --format '{{.Image}}' "$app")
tag=$(docker inspect --format '{{.Config.Image}}' "$app")
[[ "$tag" =~ ^makeyourstory-app(:[a-zA-Z0-9._-]+)?$ ]]
stamp=$(date -u +%Y%m%dT%H%M%SZ)
save=".runtime/backups/dialogue-revelation-$stamp"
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
restarting=0
rollback(){
  local rc=$?
  trap - EXIT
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
privacy_markup=$(check_http /confidentialite.html)
grep -q 'id="guide-ia"' <<<"$privacy_markup"
status=$(curl -sS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 -o /dev/null -w '%{http_code}' https://makeyourstory.fr/creer/atelier-test)
[[ "$status" == 404 ]]
echo 'DIALOGUE_DIRECT_EN_LIGNE'
