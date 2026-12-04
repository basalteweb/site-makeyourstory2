#!/bin/bash
set -euo pipefail
umask 077
production=/home/debian/mys-production
test -d "$production/.runtime/sauvegardes"
work=$(mktemp -d)
container=mys-verification-restauration-$$
cleanup(){
  docker rm -f -v "$container" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
shopt -s nullglob
archives=("$production"/.runtime/sauvegardes/makeyourstory-*.tar)
test "${#archives[@]}" -ge 1
archive=${archives[-1]}
tar -xf "$archive" -C "$work" ./SHA256SUMS ./database.dump ./medias.tar.gz
(
  cd "$work"
  grep -E '  (database\.dump|medias\.tar\.gz)$' SHA256SUMS > selection
  test "$(wc -l < selection)" = 2
  sha256sum --strict -c selection
  tar -tzf medias.tar.gz >/dev/null
)
docker image inspect postgres:17-bookworm >/dev/null
docker run --pull never --detach --name "$container" --network none --tmpfs /var/lib/postgresql/data:rw,size=256m   -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=makeyourstory -e POSTGRES_DB=makeyourstory postgres:17-bookworm >/dev/null
ready=0
for attempt in $(seq 1 36); do
  if [ "$(docker exec "$container" cat /proc/1/comm 2>/dev/null || true)" = postgres ] &&
    docker exec "$container" pg_isready -q -U makeyourstory -d makeyourstory; then ready=1; break; fi
  sleep 2
done
test "$ready" = 1
docker exec -i "$container" pg_restore --exit-on-error --no-owner --no-acl -U makeyourstory -d makeyourstory < "$work/database.dump"
docker exec "$container" psql -X -qAt -v ON_ERROR_STOP=1 -U makeyourstory -d makeyourstory \
  -c "select case when (select count(*) from makeyourstory.products)>0 then 'CATALOGUE_RESTAURE_OK' else 'CATALOGUE_VIDE' end" | grep -Fx CATALOGUE_RESTAURE_OK
printf 'RESTAURATION_NOEL_OK : base restaurée hors réseau, catalogue lisible et archive médias intacte.\n'
