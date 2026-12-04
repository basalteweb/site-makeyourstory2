#!/bin/bash
set -Eeuo pipefail
umask 077
prod=/home/debian/mys-production
revision=${1:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ && "$EUID" == 0 ]]
cd "$prod"
git_prod(){ runuser -u debian -- git -C "$prod" "$@"; }
compose(){ docker compose --env-file .env --project-name makeyourstory "$@"; }
test -z "$(git_prod status --porcelain --untracked-files=no)"
previous=$(git_prod rev-parse HEAD)
git_prod merge-base --is-ancestor "$previous" "$revision"
test "$(git_prod show "$revision:server/selfserve-catalogue.mjs" | grep -c 'amount:990,')" = 2
test "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 https://makeyourstory.fr/)" = 200
existing=$(compose ps -q app)
test -n "$existing"
image=$(docker inspect --format '{{.Image}}' "$existing")
tag=$(docker inspect --format '{{.Config.Image}}' "$existing")
[[ "$tag" =~ ^makeyourstory-app(:[a-zA-Z0-9._-]+)?$ ]]
safeTag="makeyourstory-app:avant-apercu-$(date -u +%s)"
docker image tag "$image" "$safeTag"
changed=0
restore(){
  local code=$?
  trap - EXIT
  if [[ "$code" != 0 && "$changed" == 1 ]]; then
    set +e
    git_prod checkout --detach "$previous"
    docker image tag "$safeTag" "$tag"
    compose up -d --force-recreate --no-deps --no-build --wait --wait-timeout 120 app
    echo 'RETOUR_APERCU'
  fi
  exit "$code"
}
trap restore EXIT
trap 'printf "ECHEC_LIGNE %s : %s\n" "$LINENO" "${BASH_COMMAND%% *}" >&2' ERR
changed=1
git_prod checkout --detach "$revision"
bash bin/deployer-studio.sh
status=$(curl -fsS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 https://makeyourstory.fr/faq.html)
grep -q 'Aucun compte ni lien de connexion' <<<"$status"
test "$(curl -sS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 -o /dev/null -w '%{http_code}' https://makeyourstory.fr/creer/reprendre)" = 200
test "$(curl -sS --noproxy '*' --resolve makeyourstory.fr:443:127.0.0.1 --max-time 12 -o /dev/null -w '%{http_code}' https://makeyourstory.fr/stories/demo/mariage.html)" = 200
echo 'APERCU_ET_PAIEMENT_INVITE_EN_LIGNE'
