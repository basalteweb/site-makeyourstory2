#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
app=mys-recette-app-1
test "$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$app")" = mys-recette
docker exec "$app" node -e 'if(process.env.APP_MODE!=="test" || process.env.APP_URL!=="http://127.0.0.1:3000" || !/^r?k_test_|^sk_test_/.test(process.env.STRIPE_API_KEY||"")) process.exit(1)'
for file in server/payments.mjs server/selfserve.mjs bin/verifier-succes-stripe-recette.mjs; do
  docker cp "$file" "$app:/srv/makeyourstory/$file"
done
docker restart --time 15 "$app" >/dev/null
tries=0
until docker exec "$app" node -e 'fetch("http://127.0.0.1:3000/healthz").then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))'; do
  tries=$((tries+1))
  test "$tries" -lt 15
  sleep 2
done
docker exec "$app" node bin/verifier-succes-stripe-recette.mjs retour
