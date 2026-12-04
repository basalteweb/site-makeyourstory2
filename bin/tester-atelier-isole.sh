#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
rev=${1:?revision}
scope=${2:-complet}
[[ $scope == complet || $scope == noel ]] || { echo 'Recette attendue : complet ou noel' >&2; exit 2; }
suite=mys-atelier-test-$rev-$$
net=$suite-net
db=$suite-db
app=$suite-app
image=makeyourstory-atelier:$rev
password=$(openssl rand -hex 24)
cleanup(){ docker rm -f -v "$app" "$db" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker build --quiet -t "$image" .
docker run --rm -v "$PWD/tests:/srv/makeyourstory/tests:ro" "$image" node --test tests/occasion-guide.test.mjs tests/occasion-conversation.test.mjs tests/occasion-photo-offer.test.mjs tests/story-dialogue.test.mjs tests/occasion-art.test.mjs tests/occasion-rewrite.test.mjs tests/collection-edition.test.mjs tests/christmas-photo-offer.test.mjs tests/winter-edition-render.test.mjs tests/christmas-fidelity.test.mjs tests/christmas-scene-choices.test.mjs tests/christmas-keepsake.test.mjs
docker network create "$net" >/dev/null
docker run -d --name "$db" --network "$net" -e POSTGRES_PASSWORD="$password" postgres:17-bookworm >/dev/null
for i in {1..45}; do docker exec "$db" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
# Inject only the three AI settings already used by the running service.
docker run -d --name "$app" --network "$net" --env-file <(docker exec makeyourstory-app-1 printenv | grep -E '^MYS_DIALOGUE_(MODEL|OPENAI_KEY|TRANSCRIPTION)=') \
  -e APP_MODE=test -e MYS_RECETTE_DIAGNOSTIC_NOEL=true -e MAIL_MODE=outbox -e APP_URL=http://127.0.0.1:3000 -e CHECKOUT_ENABLED=false -e SELFSERVE_ENABLED=true -e LEGACY_CHECKOUT_ENABLED=false \
  -e DATABASE_URL="postgres://postgres:$password@$db:5432/postgres" "$image" >/dev/null
for i in {1..45}; do docker exec "$app" node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1))" >/dev/null 2>&1 && break; sleep 1; done
if [[ $scope == complet ]]; then docker exec "$app" node bin/verifier-atelier-occasions.mjs; fi
status=0
docker exec "$app" node bin/verifier-noel-recit.mjs || status=$?
docker logs "$app" 2>&1 | grep -F 'RECETTE_REDACTION_NOEL' || true
exit "$status"
