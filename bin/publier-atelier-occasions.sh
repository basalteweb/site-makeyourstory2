#!/bin/bash
set -Eeuo pipefail
umask 077
prod=/home/debian/mys-production
stage=/home/debian/mys-atelier-occasions
cd "$prod"
gitp(){ runuser -u debian -- git -C "$prod" "$@"; }
dc(){ docker compose --env-file .env --project-name makeyourstory "$@"; }
http(){ curl -fsS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 15 "https://makeyourstory.fr$1"; }
rev=${1:?revision}
[[ $EUID -eq 0 && $rev =~ ^[0-9a-f]{40}$ ]]
test "$(runuser -u debian -- git -C "$stage" rev-parse HEAD)" = "$rev"
test -z "$(gitp status --porcelain --untracked-files=no)"
install -d -m 0700 .runtime/backups
exec 9>.runtime/deploiement.lock
flock -n 9
old=$(gitp rev-parse HEAD)
gitp merge-base --is-ancestor "$old" "$rev"
http /healthz >/dev/null
image="makeyourstory-atelier:${rev:0:8}"
docker image inspect "$image" >/dev/null
# Confirm that the tested image serves the same source revision as the checkout.
mapfile -t artwork < <(gitp ls-tree -r --name-only "$rev" -- assets | grep -E '^assets/(mys-edition[^/]*|mys-mariage-cafe|mys-noel-estampe)\.(css|webp|woff2)$')
sources=(server/selfserve.mjs server/selfserve-catalogue.mjs server/public-studio.mjs server/template-joyeuses-fetes.mjs server/occasion-guide.mjs server/occasion-conversation.mjs server/occasion-photo-offer.mjs server/christmas-photo-offer.mjs server/occasion-rewrite.mjs server/story-dialogue.mjs server/christmas-fidelity.mjs server/christmas-scene-choices.mjs server/christmas-keepsake.mjs server/occasion-designs.mjs server/occasion-art.mjs assets/mys-direction.css assets/mys-atelier.css assets/mys-selfserve.js)
paths=("${sources[@]}" "${artwork[@]}")
actual=$(docker run --rm "$image" sha256sum "${paths[@]}")
expected=$(for path in "${paths[@]}"; do hash=$(gitp show "$rev:$path" | sha256sum); printf '%s  %s\n' "${hash%% *}" "$path"; done)
test "$actual" = "$expected"
orig=$(docker inspect --format '{{.Image}}' "$(dc ps -q app)")
tag=$(docker inspect --format '{{.Config.Image}}' "$(dc ps -q app)")
[[ $tag == makeyourstory-app || $tag == makeyourstory-app:latest ]]
backup=".runtime/backups/atelier-$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 0700 "$backup"
printf '%s\n' "$old" > "$backup/revision"
docker tag "$orig" "makeyourstory-app:avant-atelier-${old:0:8}"
dc exec -T database pg_dump -U makeyourstory -d makeyourstory -Fc > "$backup/base.dump"
dc exec -T database pg_restore --list < "$backup/base.dump" >/dev/null
echo SAUVEGARDE_VALIDEE
changed=0
rollback(){
  rc=$?
  trap - EXIT
  if ((rc && changed)); then
    gitp checkout --detach "$old"
    docker tag "$orig" "$tag"
    dc up -d --no-deps --no-build --wait --wait-timeout 120 app
    http /healthz >/dev/null
    echo VERSION_PRECEDENTE_RETABLIE
  fi
  exit "$rc"
}
trap rollback EXIT
dc exec -T database psql -X -v ON_ERROR_STOP=1 --single-transaction -U makeyourstory -d makeyourstory < "$stage/db/011-occasion-templates.sql"
changed=1
gitp checkout --detach "$rev"
docker tag "$image" "$tag"
dc up -d --no-deps --no-build --wait --wait-timeout 120 app
http /healthz >/dev/null
home=$(http /)
for slug in eternite joyeuses-fetes premiers-jours confettis billet-doux a-table; do
  grep -q "/creer/modeles/$slug" <<<"$home"
  model=$(http "/creer/modeles/$slug")
  grep -q 'Personnaliser gratuitement' <<<"$model"
  grep -q 'class="mys-edition-frame"' <<<"$model"
  if [[ $slug == joyeuses-fetes ]]; then grep -q 'mf-edition' <<<"$model"; else grep -q 'edition-folio' <<<"$model"; fi
  http "/assets/mys-edition-mini-$slug.webp" >/dev/null
done
for path in "${artwork[@]}"; do http "/$path" >/dev/null; done
for path in images/hero-couple.webp assets/mys-atelier.css assets/mys-occasions.css assets/mys-direction.css assets/mys-confettis-nuit.webp assets/mys-anniversaire-danse.webp assets/mys-{naissance,amour,table,mariage}-decor.webp assets/mys-naissance-{portrait,detail}.webp; do http "/$path" >/dev/null; done
echo ATELIER_SIX_OCCASIONS_EN_LIGNE
