#!/bin/bash
set -Eeuo pipefail
set +x
umask 077
prod=/home/debian/mys-production
stage=/home/debian/mys-noel
rev=${1:-}
[[ $EUID -eq 0 && $rev =~ ^[0-9a-f]{40}$ ]]
cd "$prod"
gitp(){ runuser -u debian -- git -C "$prod" "$@"; }
dc(){ docker compose --env-file .env --project-name makeyourstory "$@"; }
check_http(){ curl -fsS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 "https://makeyourstory.fr$1"; }
test -f .env && test ! -L .env && grep -qx 'APP_URL=https://makeyourstory.fr' .env
[[ -f "$stage/.env.recette.dialogue" && ! -L "$stage/.env.recette.dialogue" ]]
[[ "$(stat -c '%a:%u' "$stage/.env.recette.dialogue")" == 600:0 ]]
install -d -m 0700 .runtime/backups
exec 9>.runtime/deploiement.lock
flock -n 9
test -z "$(gitp status --porcelain --untracked-files=no)"
previous=$(gitp rev-parse HEAD)
gitp merge-base --is-ancestor "$previous" "$rev"
gitp merge-base --is-ancestor 9fdaef61a2b52c43a36827f659df3eed8313c602 "$rev"
test -z "$(gitp diff --name-only "$previous" "$rev" -- db)"
test "$(gitp show "$rev:server/selfserve-catalogue.mjs" | grep -c 'amount:990,')" = 2
check_http / >/dev/null
app=$(dc ps -q app)
test -n "$app"
image=$(docker inspect --format '{{.Image}}' "$app")
tag=$(docker inspect --format '{{.Config.Image}}' "$app")
[[ "$tag" =~ ^makeyourstory-app(:[a-zA-Z0-9._-]+)?$ ]]
stamp=$(date -u +%Y%m%dT%H%M%SZ)
save=".runtime/backups/atelier-pilote-$stamp"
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
python3 - "$stage/.env.recette.dialogue" <<'PY'
import os, re, secrets, stat, sys, tempfile
from pathlib import Path
target = Path('.env')
existing = target.read_bytes()
assert not re.search(br'(?m)^\s*(?:export +)?MYS_DIALOGUE_', existing), 'Configuration IA déjà présente : ne pas l’écraser.'
source = Path(sys.argv[1]).read_bytes()
key = re.search(br'(?m)^MYS_DIALOGUE_OPENAI_KEY=(sk-(?:proj-)?[A-Za-z0-9_-]{20,})\r?$', source)
assert key is not None, 'Clé de recette invalide.'
properties = target.stat()
code = secrets.token_urlsafe(32).encode()
text = existing.rstrip(b'\r\n') + b'\nMYS_DIALOGUE_TRANSCRIPTION=openai\nMYS_DIALOGUE_OPENAI_KEY=' + key[1]
text += b'\nMYS_DIALOGUE_MODEL=gpt-5.4-mini\nMYS_DIALOGUE_PUBLIC_ENABLED=true\nMYS_DIALOGUE_PILOT_REQUIRED=true\nMYS_DIALOGUE_PILOT_TOKEN=' + code + b'\n'
with tempfile.NamedTemporaryFile(dir='.', prefix='.env.pilot-', delete=False) as out:
    os.fchown(out.fileno(), properties.st_uid, properties.st_gid)
    os.fchmod(out.fileno(), min(stat.S_IMODE(properties.st_mode), 0o600))
    out.write(text)
    out.flush()
    os.fsync(out.fileno())
os.replace(out.name, target)
PY
dc config --quiet
restarting=1
dc up -d --force-recreate --no-deps --no-build --wait --wait-timeout 120 app
check_http /healthz >/dev/null
check_http / >/dev/null
pilot_markup=$(check_http /creer/atelier-test)
grep -q 'Code de test' <<<"$pilot_markup"
[[ "$(check_http /creer/modeles/eternite | grep -c 'Personnaliser gratuitement')" -ge 1 ]]
[[ "$(check_http /creer/modeles/joyeuses-fetes | grep -c 'data-mys-guide' || true)" -eq 0 ]]
echo 'ATELIER_PILOTE_EN_LIGNE'
echo 'Adresse privée de test : https://makeyourstory.fr/creer/atelier-test'
sed -n 's/^MYS_DIALOGUE_PILOT_TOKEN=/Code à garder pour vous : /p' .env
