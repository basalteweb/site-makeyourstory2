#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
MYS_RECETTE_SELFSERVE_ENABLED=true MYS_RECETTE_LEGACY_CHECKOUT_ENABLED=false sh bin/recette.sh --stripe
docker compose --project-name mys-recette --env-file .env.recette -f compose.yml -f compose.recette.yml exec -T app node bin/verifier-recette-autonome.mjs
