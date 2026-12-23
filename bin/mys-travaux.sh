#!/usr/bin/env bash
# Aperçu : bash mys-travaux.sh apercu /etc/caddy/Caddyfile
# VPS : sudo bash mys-travaux.sh activer  ou  sudo bash mys-travaux.sh retablir
set -Eeuo pipefail
umask 077
conf=/etc/caddy/Caddyfile
state=/var/backups/mys-travaux
die(){ printf '%s\n' "$*" >&2; exit 1; }

build(){
python3 - "$1" <<'PY'
import re,sys,pathlib
cfg=pathlib.Path(sys.argv[1]).read_bytes().decode('utf-8')
def require(test,reason):
    if not test: sys.exit('Interruption sans modification. '+reason)
def block(host):
    found=list(re.finditer(r'(?m)^'+re.escape(host)+r'[ \t]+\{[ \t]*\n((?:[ \t]+[^\n]*\n|\n)*)\}[ \t]*$',cfg))
    require(len(found)==1,'Bloc dédié introuvable ou ambigu pour '+host)
    return found[0]
require('MYS_TRAVAUX' not in cfg,'Mode travaux déjà présent.')
site=block('makeyourstory.fr')
www=block('www.makeyourstory.fr')
require(re.fullmatch(r'\s*redir\s+https://makeyourstory\.fr\{uri\}\s+permanent\s*',www[1]),'Redirection www différente du modèle.')
rest=cfg.replace(site[0],'').replace(www[0],'')
require(not re.search(r'(?mi)^(?![ \t]*#)[^\n]*\bmakeyourstory\.fr\b',rest),'Autre déclaration du domaine.')
require(not re.search(r'(?m)^\s*import\s',cfg),'Import Caddy externe à contrôler.')
body=site[1]
active='\n'.join(line for line in body.splitlines() if not line.strip().startswith('#'))
require(re.fullmatch(r'\s*(?:encode[ \t]+(?:zstd[ \t]+gzip|gzip[ \t]+zstd|gzip)\s+)?reverse_proxy[ \t]+127\.0\.0\.1:3000\s*(?:handle_errors 502 503 504 \{\s*header \{[^{}]*\}\s*respond <<HTML\n.*?\n[ \t]*HTML 503\s*\})?\s*',active,re.S),'Les directives du domaine diffèrent du modèle attendu.')
require(active.count('reverse_proxy')==1 and active.count('<<HTML')==active.count('HTML 503')<=1,'Plusieurs routes ou réponses.')
route="""	# MYS_TRAVAUX
	route {
		@mysStripe {
			method POST
			path /webhooks/stripe
		}
		reverse_proxy @mysStripe 127.0.0.1:3000
		@mysAdmin path /admin /admin/* /espace/connexion /espace/ouvrir /espace/deconnexion
		reverse_proxy @mysAdmin 127.0.0.1:3000
		@mysStatic {
			method GET HEAD
			path /healthz /assets/site.css /assets/plateforme.css /assets/mys-maison.css /assets/plateforme.js
		}
		reverse_proxy @mysStatic 127.0.0.1:3000
		header {
			Content-Type "text/html; charset=utf-8"
			Cache-Control "no-store"
			Retry-After "3600"
			X-Content-Type-Options nosniff
			X-Robots-Tag "noindex, nofollow"
			Content-Security-Policy "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
		}
		respond <<MYSHTML
			<!doctype html>
			<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
			<title>Travaux en cours · MakeYourStory</title>
			<style>
			*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;min-height:100svh;color:#261c4c;background:radial-gradient(ellipse at 2% 2%,#fff5cd,transparent 42%),radial-gradient(ellipse at 90% 92%,#e0d9ff,transparent 55%),#faf7ff;font:17px/1.6 system-ui,sans-serif}
			main{text-align:center;width:min(95vw,44rem);padding:3rem 1rem}strong{font-size:1.42rem;letter-spacing:-.06em}strong span{color:#7343d3}
			svg{display:block;width:min(54vw,14rem);margin:2rem auto 1rem;filter:drop-shadow(0 10px 12px #7343d326)}
			h1{font:700 clamp(2.2rem,7vw,4rem)/1.07 Georgia,serif;letter-spacing:-.05em;margin:.4em 0}
			p{max-width:29rem;margin:1.35rem auto;color:#51486c}a{display:inline-block;background:#5b32b1;color:white;padding:.8rem 1.2rem;border-radius:4rem;text-decoration:none;font-weight:650;font-size:1rem;overflow-wrap:anywhere;max-width:100%}a:hover,a:focus{background:#402386}
			</style></head>
			<body><main><strong>Make<span>Your</span>Story</strong>
			<svg viewBox="0 0 240 162" aria-hidden="true" fill="none" stroke="#362659" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
			<path d="M22 47Q73 29 120 59Q167 29 218 47V144Q162 129 120 155Q78 129 22 144Z" fill="#bea2ff"/>
			<path d="M32 36Q82 22 120 51Q158 22 208 36V133Q158 119 120 148Q82 119 32 133Z" fill="#fffcf5"/>
			<path d="M120 51V148M49 73Q76 68 99 82M49 92Q72 87 99 100M146 99Q167 86 189 90M146 114Q167 101 189 105" stroke="#b09ce2"/>
			<path d="M141 9Q143 45 181 49Q143 53 141 89Q137 53 101 49Q137 45 141 9Z" fill="#ffd257"/>
			<path d="M71 5L75 18L88 22L75 26L71 39L67 26L54 22L67 18Z" fill="#ff9773"/></svg>
			<h1>Travaux en cours</h1><p>Notre atelier prépare de nouvelles histoires. Les commandes sont en pause et nous serons bientôt de retour.</p>
			<p>Une question sur votre commande&nbsp;?</p><a href="mailto:contact@makeyourstory.fr">contact@makeyourstory.fr</a>
			</main></body></html>
			MYSHTML 503
	}"""
new=re.sub(r'(?m)^[ \t]+reverse_proxy[ \t]+127\.0\.0\.1:3000[ \t]*$',lambda _:route,body,count=1)
require(new!=body,'Proxy introuvable.')
sys.stdout.buffer.write((cfg[:site.start(1)]+new+cfg[site.end(1):]).encode())
PY
}

case ${1:-} in
  apercu) build "${2:-$conf}"; exit;;
  activer|retablir) ;;
  *) die "Utilisation : bash $0 apercu [fichier] | activer | retablir";;
esac
[[ $EUID == 0 && $# == 1 ]] || die 'Exécuter avec sudo et une seule action.'
[[ -f $conf && ! -L $conf && ! -L $state ]] || die 'Chemin de configuration inhabituel.'
for bin in caddy systemctl flock python3 runuser; do command -v "$bin" >/dev/null || die "$bin manquant"; done
install -d -m 700 "$state"
exec 9>"$state/lock"; flock -n 9 || die 'Autre intervention en cours.'
systemctl is-active --quiet caddy || die 'Caddy inactif.'
[[ $(systemctl show -p ExecStart --value caddy) == *"/etc/caddy/Caddyfile"* ]] || die 'Le service utilise une autre configuration.'
validate(){ runuser -u caddy -- caddy validate --config "$1" --adapter caddyfile; }
validate "$conf"
dir=$(mktemp -d "$state/lot.XXXXXXXX")
tmp=$(mktemp /etc/caddy/.mys.XXXXXXXX)
pending=0
cleanup(){
  status=$?
  trap - EXIT INT TERM HUP
  if ((pending)); then
    echo 'Échec. Restauration du fichier précédent.' >&2
    if cmp -s "$conf" "$dir/after"; then
      cp -p "$dir/before" "$tmp" && mv -fT "$tmp" "$conf" && systemctl reload caddy ||
        echo "Contrôler Caddy immédiatement. Copie : $dir/before" >&2
    else
      echo "Changement concurrent. Contrôler $conf et $dir/before." >&2
    fi
  fi
  rm -f "$tmp"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
cp -p "$conf" "$dir/before"
cp -p "$conf" "$tmp"
if [[ $1 == activer ]]; then
  [[ ! -e $state/active ]] || die 'Un lot est déjà actif.'
  build "$dir/before" > "$tmp"
else
  [[ -f $state/active ]] || die 'Aucune sauvegarde active.'
  old=$(cat "$state/active")
  [[ $old == "$state"/lot.* && -f $old/before && -f $old/after ]] || die 'Sauvegarde manquante.'
  cmp -s "$dir/before" "$old/after" || die 'Configuration modifiée depuis activation. Restauration automatique refusée.'
  cp -p "$old/before" "$tmp"
fi
validate "$tmp"
cp -p "$tmp" "$dir/after"
cmp -s "$conf" "$dir/before" || die 'Modification concurrente.'
mv -fT "$tmp" "$conf"
pending=1
systemctl reload caddy
systemctl is-active --quiet caddy
if [[ $1 == activer ]]; then
  echo "$dir" > "$dir/current"
  mv -fT "$dir/current" "$state/active"
else
  rm "$state/active"
fi
pending=0
echo "Caddy rechargé. Sauvegarde : $dir/before"
