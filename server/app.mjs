import {filmRoutes,pruneFilms} from './films.mjs';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFrom, assert, HttpError, privatePage } from './common.mjs';
import { openDatabase, customerByEmail, many, one } from './db.mjs';
import { authMiddleware } from './auth.mjs';
import { stripePayments } from './payments.mjs';
import { commerce } from './commerce.mjs';
import { selfserveRoutes, pruneSelfserveDrafts, monthsFor } from './selfserve.mjs';
import { renderStudioVitrine, studioRetired, studioSitemap, studioVitrineHas, studioVitrineLegal } from './public-studio.mjs';
import { clientPortal } from './portal.mjs';
import { adminPortal } from './admin.mjs';
import { guestRsvp } from './rsvp.mjs';
import { invitationRoutes } from './invitations.mjs';
import { mediaStore } from './media.mjs';
import { companySettings } from './projects.mjs';
import { studioRoutes } from './studio.mjs';
import { guestConversations } from './guest-messages.mjs';
import { professionalPortal, adminProfessionals } from './professionals.mjs';
import { professionalBillingRoutes } from './professional-billing-view.mjs';
import { draftsPath, escapeHtml as e, formProblem, mediationDetails } from './ui.mjs';
import { flushMail, pruneData } from './mail.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const staticFiles = new Set(['robots.txt','sitemap.xml']);
const publicFolders = ['assets/','images/','audio/','stories/demo/','categories/'];
const assetTypes = new Set(['.css','.js','.webp','.png','.jpg','.jpeg','.svg','.mp3','.mp4','.ico','.woff2']);

export async function createApp(config = configFrom(), { stripeClient } = {}) {
  const db = await openDatabase(config);
  const selfserveAvailable=Boolean((await one(db,"select exists(select 1 from information_schema.columns where table_schema='makeyourstory' and table_name='selfserve_drafts' and column_name='venue_photo') as installed")).installed);
  assert(!config.selfserveEnabled||selfserveAvailable,500,'Appliquez la migration du studio autonome avant de l’activer.');
  config.selfserveAvailable=selfserveAvailable;
  if (config.live && config.publicCheckout) {
    const business = await companySettings(db);
    assert(business.business_name && business.business_siret && business.business_address && config.vatNotice,500,
      'Renseignez les coordonnées de facturation avant l’ouverture des paiements.');
  }
  const storage = mediaStore(config);
  await storage.prepare();
  if (config.adminEmails.length) await db.transaction(async tx=>{
    for (const email of config.adminEmails) {
      const user = await customerByEmail(tx,email);
      await tx.query('insert into administrators (customer_id) values ($1) on conflict do nothing',[user.id]);
    }
  });
  const auth = authMiddleware(db,config);
  const stripe = stripePayments(db,config,stripeClient);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.proxyHops);
  app.use((req,res,next)=>{
    res.set({
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'; frame-src 'self'; form-action 'self' https://checkout.stripe.com; base-uri 'none'; object-src 'none'"
    });
    if (config.live) res.set('Strict-Transport-Security','max-age=15552000');
    next();
  });
  app.get('/healthz',async(req,res)=>{
    await db.query('select 1');
    res.set('Cache-Control','no-store').json({status:'ok'});
  });
  app.post('/webhooks/stripe',express.raw({type:'application/json',limit:'256kb'}),async(req,res)=>{
    try {
      assert(Buffer.isBuffer(req.body),400,'Corps Stripe invalide.');
      await stripe.webhook(req.body,req.get('stripe-signature'));
      res.json({received:true});
    } catch (error) {
      const status=error instanceof HttpError && error.status===400 ? 400 : 503;
      if (status===503) console.error('stripe_webhook_retry', error.type || error.code || error.name);
      res.status(status).json({received:false});
    }
  });
  app.use((req,res,next)=>{
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const sentOrigin=req.get('origin');
      let sameSiteStudio=false;
      // Some browsers omit Origin for this same-origin multipart fetch.
      // Limit the fallback to the authenticated/private editor route, not ordinary POSTs.
      if(sentOrigin===undefined && req.method==='POST' && req.get('x-studio')==='1'
          && req.get('sec-fetch-site')==='same-origin' && /^\/creer\/brouillons\/[a-f0-9-]{36}\/(?:enregistrer|conversation|direction-photo)$/.test(req.path)) {
        const referer=req.get('referer');
        if(referer) try { sameSiteStudio=new URL(referer).origin===config.origin; } catch {}
      }
      assert(sentOrigin===config.origin || sameSiteStudio,403,'Rechargez le formulaire depuis MakeYourStory avant de réessayer.');
      privatePage(res);
    }
    next();
  });
  app.use(express.urlencoded({extended:false,limit:'110kb',parameterLimit:125}));
  app.use(express.json({limit:'110kb'}));
  app.use(['/espace','/admin','/pro','/retractation','/creer'],auth.load);
  auth.register(app);
  const ctx = { db, auth, config, stripe, storage };
  await filmRoutes(app,ctx);
  if(process.env.FILM_STUDIO==='true'){
    const base=resolve(root,'films');
    app.use('/media',express.static(resolve(base,'media'),{index:false,dotfiles:'deny',maxAge:3600000,fallthrough:false}));
    app.get(['/style.css','/film.js'],(req,res)=>res.sendFile(resolve(base,req.path.toLowerCase().endsWith('.css')?'style.css':'film.js')));
    app.get(['/','/index.html'],async(_req,res)=>{
      const doc=await readFile(resolve(base,'index.html'),'utf8');
      res.set('Cache-Control','no-cache').type('html').send(doc.replace('data-studio="preview"','data-studio="server"'));
    });
    app.get(['/cgv.html','/confidentialite.html','/mentions-legales.html'],async(req,res)=>{
      const settings=await companySettings(db);
      const html=await readFile(resolve(base,req.path.slice(1).toLowerCase()),'utf8');
      const business=e([settings.business_name||'BASALTE-WEB',settings.business_siret?'SIRET '+settings.business_siret:'',settings.business_address].filter(Boolean).join(' · '));
      res.set('Cache-Control','no-cache').type('html').send(html
        .replaceAll('{{BUSINESS}}',()=>business).replaceAll('{{HOST}}',()=>e(config.hostingName||'OVH'))
        .replaceAll('{{MEDIATOR}}',()=>mediationDetails(config)||'Coordonnées à confirmer avant l’ouverture des commandes.')
        .replaceAll('{{VAT_NOTICE}}',()=>e(config.vatNotice||'')).replaceAll('{{TERMS}}',()=>e(config.termsVersion||'')));
    });
    app.get('/sitemap.xml',(_req,res)=>res.type('application/xml').send('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+e(config.origin)+'/</loc></url></urlset>'));
    app.get(['/creer/','/commande/','/tarifs.html','/commander.html','/faire-parts.html','/album-emotion.html','/categories.html','/invitation-anniversaire.html','/faire-part-naissance.html','/invitation-mariage.html','/annonce-deces.html','/a-propos.html','/demande-personnalisee.html','/exemples.html','/professionnels.html','/stories/demo/','/stories/demo/index.html','/stories/demo/album-emotion.html','/faq.html','/comment-ca-marche.html','/avis.html','/categories/:type'],(req,res)=>res.redirect(302,req.path==='/faq.html'?'/#questions':req.path==='/exemples.html'?'/#extrait':'/'));
    app.get('/politique-cookies.html',(_req,res)=>res.redirect(302,'/confidentialite.html'));
    app.get('/contact.html',(_req,res)=>res.redirect(302,'/#questions'));
    app.post(['/commande/recapitulatif','/commande/paiement'],(_req,res)=>res.redirect(303,'/'));
  }
  if (config.selfserveAvailable) selfserveRoutes(app,ctx);
  else app.get(draftsPath, (req,res) => res.redirect(302,'/espace/'));
  commerce(app,ctx);
  clientPortal(app,ctx);
  adminPortal(app,ctx);
  studioRoutes(app,ctx);
  professionalBillingRoutes(app,ctx);
  professionalPortal(app,ctx);
  adminProfessionals(app,ctx);
  guestRsvp(app,ctx);
  guestConversations(app,ctx);
  invitationRoutes(app,ctx);
  app.get('/access.html',(req,res)=>res.redirect(302,'/espace/'));
  app.get('/{*site}', async (req,res)=>{
    const segments=req.params.site || [];
    const path = segments.join('/') || 'index.html';
    assert(segments.every(s=>/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(s)),404,'Page introuvable.');
    const studioShowcase=config.selfserveEnabled && !config.legacyCheckout;
    if(studioShowcase && (['stories/demo','stories/demo/index.html','stories/demo/album-emotion.html'].includes(path) ||
      /^categories\/[a-z-]+\.html$/.test(path))) return res.redirect(302,'/faire-parts.html');
    if(studioShowcase && studioRetired.has(path)) return res.redirect(302,studioRetired.get(path));
    if(studioShowcase && path==='sitemap.xml')return res.type('application/xml').send(studioSitemap());

    const publicFolder = publicFolders.some(p=>path.startsWith(p));
    const ext=extname(path);
    const filePath=resolve(root,path);
    if ((publicFolder && assetTypes.has(ext))||staticFiles.has(path)) {
      return new Promise((resolve,reject) => res.sendFile(filePath,{maxAge:3600000,dotfiles:'deny'},error=>error?reject(error):resolve()));
    }
    const documentPath = path === 'stories/demo' ? 'stories/demo/index.html' : path;
    if (!documentPath.endsWith('.html') || !(publicFolder || segments.length<=1)) return missingPage(req,res,studioShowcase);
    const newPage=studioShowcase&&studioVitrineHas(path);
    let doc;
    if(newPage&&!studioVitrineLegal(path)) {
      doc=renderStudioVitrine(path,{months:['faq.html','tarifs.html'].includes(path)?await monthsFor(db):undefined});
    } else {
    try { doc=await readFile(resolve(root,documentPath),'utf8'); }
    catch(e) { if(e.code==='ENOENT') return missingPage(req,res,studioShowcase); throw e; }
    if (path === 'index.html' && config.selfserveEnabled) {
      doc=doc.replace(/<!-- MYS_SELFSERVE_HERO_START -->[\s\S]*?<!-- MYS_SELFSERVE_HERO_END -->/,`
        <p class="hero-lead">Créez gratuitement votre <strong>faire-part ou votre carte de vœux</strong>.
          Personnalisez votre modèle, découvrez le résultat complet et payez uniquement si vous souhaitez le publier.</p>
        <div class="hero-actions">
          <a class="button button--pink" href="/creer/">Créer mon faire-part gratuitement <span aria-hidden="true">→</span></a>
          <a class="button button--ghost" href="/creer/modeles/joyeuses-fetes">Voir « Joyeuses fêtes » <span aria-hidden="true">▷</span></a>
        </div>
        <div class="hero-meta"><span>Aperçu privé</span><span>Sans carte pour créer</span><span>Lien et QR code après publication</span></div>`);
    }
    if (config.selfserveEnabled && path === 'index.html') {
      doc = doc.replace(/(<a\s+class="(?:nav-cta|mobile-primary)"\s+href=")[^"]+(")/g,'$1/creer/$2');
    }
    if (!path.startsWith('stories/demo')) {
      doc = doc.replace(/(<nav\b[^>]*\bclass="main-nav"[^>]*>.*?)(<\/nav>)/s,'$1<a href="/espace/">Mon espace</a>$2')
        .replace(/(<div\b[^>]*\bdata-mobile-menu[^>]*>.*?)(<\/div>)/s,'$1<a href="/espace/">Mon espace</a>$2');
    }
    if (path === 'cgv.html' || path === 'mentions-legales.html' || path === 'confidentialite.html') {
      const settings=await companySettings(db);
      doc=doc.replaceAll('{{MEDIATOR}}',() => mediationDetails(config) || 'Les coordonnées du médiateur seront publiées avant l’ouverture des commandes')
        .replaceAll('{{HOST}}',e(config.hostingName || 'GitHub Pages'))
        .replaceAll('{{BUSINESS}}',e([settings.business_name || 'BASALTE-WEB',settings.business_siret ? `SIRET ${settings.business_siret}` : '',settings.business_address].filter(Boolean).join(' · ')))
        .replaceAll('{{PREVIEW_DELAY}}',e(config.deliveryLabel))
        .replaceAll('{{VAT_NOTICE}}',e(config.vatNotice))
        .replaceAll('{{TERMS}}',e(config.termsVersion));
      res.set('Cache-Control','no-cache');
    }
    if (doc.includes('{{NUMBER_')) {
      const prices=await many(db,'select id,amount,active,category from products');
      const invitations=prices.filter(p=>p.active&&p.category!=='album');
      const minimum=invitations.length ? Math.min(...invitations.map(p=>p.amount)) : null;
      const format = new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
      const offers = { ...Object.fromEntries(prices.map(p=>[p.id,p.active?p.amount:null])), 'faire-part':minimum };
      doc=doc.replace(/\{\{NUMBER_([a-z-]+)\}\}(\s*€(?: TTC)?|<small>€ TTC<\/small>)?/g,(_,id,suffix='')=>{
        const amount=offers[id];
        return amount == null ? 'sur demande' : format.format(amount/100)+suffix;
      });
    }
    if(newPage) {
      const legalContent=assert(doc.match(/<main\b[\s\S]*?<\/main>/i)?.[0],500,'Informations légales indisponibles.');
      doc=renderStudioVitrine(path,{legalContent});
    }
    }
    res.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'");
    res.status(path==='404.html'?404:200).type('html').send(doc);
  });
  app.use((req,res) => formProblem(res,new HttpError(404,'Ce formulaire est introuvable.'),'/',req.user));
  app.use((error,req,res,next)=>{
    if (res.headersSent) return next(error);
    const id=randomUUID();
    const status=error.status||error.statusCode;
    if (!(status>=400&&status<500) && !error.code?.startsWith('LIMIT_')) console.error('app_error',id,error.code||error.name);
    const normalized = error instanceof HttpError ? error : status===401 ? new HttpError(401,'Votre session a expiré. Connectez-vous à nouveau.') :
      error.code?.startsWith('LIMIT_') || status===413 ? new HttpError(413,'Le formulaire ou le fichier dépasse la taille acceptée.') :
      status===404 || error.code==='ENOENT' ? new HttpError(404,'Ce fichier ou cette page est introuvable.') :
      status===400 ? new HttpError(400,'Vérifiez les informations saisies.') : new HttpError(503,'Service indisponible.');
    privatePage(res);
    if(req.get('x-upload')==='1' || req.get('x-studio')==='1') return res.status(normalized.status).json({error:normalized.status===503?'Le service est momentanément indisponible.':normalized.message});
    const referer = req.get('referer');
    const retryLogin = /^\/espace\/ouvrir\/?$/i.test(req.path);
    let back = retryLogin ? '/espace/connexion' : req.user ? '/espace/' : '/';
    if (referer && !retryLogin) {
      try {
        const url = new URL(referer);
        if (url.origin===config.origin && !url.pathname.startsWith('/contenus/')) back=url.pathname+url.search;
      } catch { /* Ignore malformed referer. */ }
    }
    formProblem(res,normalized,back,req.user,retryLogin ? 'Recevoir un nouveau lien' : undefined);
  });
  let working=false;
  const work = async()=>{
    if (working) return;
    working=true;
    try { await flushMail(db,config); await pruneData(db); await pruneFilms(ctx); if (config.selfserveAvailable) await pruneSelfserveDrafts(db); }
    catch (error) { console.error('background_job_retry',error.code||error.name); }
    finally { working=false; }
  };
  return { app,db,work };
}

async function missingPage(req,res,studioShowcase=false) {
  if(studioShowcase)return res.status(404).type('html').send(renderStudioVitrine('404.html'));
  const html=await readFile(resolve(root,'404.html'),'utf8');
  res.status(404).type('html').send(html);
}

