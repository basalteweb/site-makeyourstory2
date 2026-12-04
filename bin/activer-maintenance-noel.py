from pathlib import Path
import os,shutil,subprocess,tempfile,time
def run(*a): return subprocess.check_output(a,text=True).strip()
def status(path): return run('curl','-sS','--max-time','8','--resolve','makeyourstory.fr:443:127.0.0.1','-o','/dev/null','-w','%{http_code}','https://makeyourstory.fr'+path)
p=Path('/etc/caddy/Caddyfile')
original=p.read_text()
tag='# MYS MAINTENANCE 2026-12-04'
anchor='makeyourstory.fr {\n'
assert original.count('\n'+anchor)+(1 if original.startswith(anchor) else 0)==1 and tag not in original and status('/healthz')=='200'
backup=Path(str(p)+'.before-mys-'+time.strftime('%Y%m%d-%H%M%S'))
shutil.copy2(p,backup)
backup.chmod(0o600)
mode=p.stat().st_mode & 0o777
fd,tmp=tempfile.mkstemp(prefix='Caddyfile.mys-',dir=p.parent)
os.close(fd)
tmp=Path(tmp)
swapped=False
try:
 active=original.replace(anchor,anchor+'\t'+tag+'\n'+'@mysMaintenance path_regexp mysMaintenance ^/((index\\.html|commander\\.html|tarifs\\.html|faire-parts\\.html)/?|commande(/.*)?|creer(/modeles(/.*)?)?/?|creer/brouillons(/[^/]+/payer)?/?|paiement/reprendre/?|pro/offres/(acheter|paiements/[^/]+/reprendre)/?)?$\nhandle @mysMaintenance {\n\theader {\n\t\tContent-Type "text/html; charset=utf-8"\n\t\tCache-Control "no-store"\n\t\tRetry-After "900"\n\t\tX-Content-Type-Options "nosniff"\n\t\tContent-Security-Policy "default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'; frame-ancestors \'none\'"\n\t}\n\trespond <<HTML\n\t<!doctype html>\n\t<html lang="fr">\n\t<head>\n\t  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n\t  <meta name="robots" content="noindex,nofollow"><title>On prépare la suite · MakeYourStory</title>\n\t  <style>\n\t    *{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:clamp(16px,5vw,56px);background:radial-gradient(ellipse at 75% 9%,#3e252a,#141116 68%);color:#fff6ee;font:16px/1.65 system-ui,sans-serif}\n\t    main{width:min(100%,46rem);padding:clamp(28px,7vw,72px);border:1px solid #cfae7777;box-shadow:0 24px 70px #0005;background:#21181a;text-align:center}\n\t    .brand,.status{letter-spacing:.18em;text-transform:uppercase;font-size:.72rem;color:#f0d7a4}h1{font:400 clamp(2.5rem,8vw,5.1rem)/.99 Georgia,serif;letter-spacing:-.05em;margin:1.15rem 0}h1 em{color:#f0d7a4;font-weight:400}.intro{max-width:37ch;margin:1.1rem auto 1.65rem;color:#e4d6ce}\n\t    a{color:#fff1cf;text-underline-offset:.25em}.space{display:inline-flex;min-height:44px;align-items:center;padding:.5rem 1rem;border:1px solid #d6b78185;border-radius:99px;text-decoration:none}.space:hover{background:#523d36}a:focus-visible{outline:2px solid #f0d7a4;outline-offset:3px}.details{font-size:.87rem;color:#decfc7;margin:1.1rem auto 0}\n\t  </style>\n\t</head>\n\t<body><main>\n\t  <p class="brand">MakeYourStory</p><p class="status">Une nouvelle version se prépare</p>\n\t  <h1>Votre histoire, <em>bientôt à vous de l’écrire.</em></h1>\n\t  <p class="intro">Nous préparons le nouveau studio pour créer et voir votre faire-part avant de payer. Les nouvelles commandes sont suspendues pendant les travaux.</p>\n\t  <a class="space" href="/espace/">Accéder à mon espace</a>\n\t  <p class="details">Les liens d’invitations déjà partagés restent accessibles. Une question ? <a href="mailto:contact@makeyourstory.fr">Écrivez-nous</a>.</p>\n\t</main></body></html>\n\tHTML 503\n}'+'\n',1)
 tmp.write_text(active)
 tmp.chmod(mode)
 run('caddy','validate','--config',str(tmp),'--adapter','caddyfile')
 os.replace(tmp,p)
 swapped=True
 run('systemctl','reload','caddy')
 assert status('/')=='503' and status('/healthz')=='200' and status('/espace/') in ['200','303','302']
 print('MYS_MAINTENANCE_OK',backup.name)
except BaseException:
 if swapped:
  shutil.copyfile(backup,tmp)
  tmp.chmod(mode)
  os.replace(tmp,p)
  run('systemctl','reload','caddy')
 print('MYS_MAINTENANCE_FAILED')
 raise
finally:
 tmp.unlink(missing_ok=True)
