import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';

export const readyOrder=order=>Boolean((order.paid_at || order.source==='professional' && order.payment_status==='included') && order.payment_status!=='refunded');

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function assert(value, status, message) {
  if (!value) throw new HttpError(status, message);
  return value;
}
export function configFrom(env = process.env) {
  const mode = env.APP_MODE || 'local';
  assert(['local', 'test', 'production'].includes(mode), 500, 'APP_MODE invalide.');
  const live = mode === 'production';
  const origin = new URL(env.APP_URL || 'http://localhost:3000');
  const databaseUrl = env.DATABASE_URL;
  const secret = env.APP_SECRET || (live ? '' : randomBytes(48).toString('hex'));
  const stripeKey = env.STRIPE_API_KEY || '';
  const publicCheckout = env.CHECKOUT_ENABLED === 'true';
  const selfserveEnabled = env.SELFSERVE_ENABLED === 'true';
  const legacyCheckout = !selfserveEnabled || env.LEGACY_CHECKOUT_ENABLED !== 'false';
  const mediator = env.CONSUMER_MEDIATOR?.trim() || '';
  const mediatorUrl = httpsUrl(env.CONSUMER_MEDIATOR_URL);
  const mediatorAddress = env.CONSUMER_MEDIATOR_ADDRESS?.trim() || '';
  const mediatorEmail = env.CONSUMER_MEDIATOR_EMAIL?.trim() ? emailAddress(env.CONSUMER_MEDIATOR_EMAIL) : '';
  const mediatorPhone = env.CONSUMER_MEDIATOR_PHONE?.trim() || '';
  assert(!mediatorPhone || /^\+?[\d ().-]{6,30}$/.test(mediatorPhone), 500, 'Téléphone du médiateur invalide.');
  const deliveryDays = !env.DELIVERY_HOURS && env.DELIVERY_BUSINESS_DAYS
    ? integer(env.DELIVERY_BUSINESS_DAYS, 1, 90) : null;
  const deliveryHours = deliveryDays === null ? integer(env.DELIVERY_HOURS || '72', 1, 2160) : null;
  const deliveryLabel = deliveryHours
    ? `${deliveryHours} ${deliveryHours === 1 ? 'heure' : 'heures'}`
    : `${deliveryDays} ${deliveryDays === 1 ? 'jour ouvré' : 'jours ouvrés'}`;
  const adminEmails = (env.ADMIN_EMAILS || '').split(',').filter(Boolean).map(emailAddress);
  const mailMode = env.MAIL_MODE || 'outbox';
  const testRecipients = (env.TEST_EMAIL_ALLOWLIST || '').split(',').filter(Boolean).map(emailAddress);
  const storageDir = resolve(env.MEDIA_DIR || '.runtime/media');
  assert(!live || (origin.protocol === 'https:' && ['makeyourstory.fr','www.makeyourstory.fr'].includes(origin.hostname)
    && databaseUrl && secret.length >= 40 && env.MEDIA_DIR && adminEmails.length && env.HOSTING_NAME),
  500, 'Origine, PostgreSQL, médias persistants, secret, hébergeur et accès administrateur requis en production.');
  assert(!stripeKey || new RegExp(live ? '^[sr]k_live_' : '^(?:[sr]k|rkcs)_test_').test(stripeKey),
    500, 'Mode de la clé Stripe incompatible.');
  assert(['outbox', 'resend', 'ovh'].includes(mailMode) && (!live || mailMode !== 'outbox'), 500, 'Service de messagerie incompatible.');
  assert(mailMode === 'outbox' || (env.MAIL_FROM && (live || testRecipients.length)),
    500, 'Expéditeur et destinataires de test requis.');
  assert(mailMode !== 'resend' || env.RESEND_API_KEY, 500, 'Clé Resend requise.');
  const mailFrom = mailMode === 'ovh' ? emailAddress(env.MAIL_FROM) : env.MAIL_FROM;
  const passwordHex = env.OVH_MAIL_PASSWORD_HEX;
  assert(!passwordHex || /^(?:[a-f\d]{2})+$/i.test(passwordHex), 500, 'Mot de passe OVH encodé invalide.');
  const ovhMailPassword = passwordHex ? Buffer.from(passwordHex, 'hex').toString('utf8') : env.OVH_MAIL_PASSWORD;
  assert(mailMode !== 'ovh' || (mailFrom.endsWith('@makeyourstory.fr') && ovhMailPassword),
    500, 'Boîte SMTP OVH MakeYourStory et mot de passe requis.');
  assert(!publicCheckout || (stripeKey && env.STRIPE_WEBHOOK_SECRET), 500, 'Stripe et secret du webhook requis.');
  assert(!live || !publicCheckout || (env.TERMS_VERSION && mediator && mediatorUrl && mediatorAddress && env.ADMIN_NOTIFY_EMAIL),
    500, 'Version des CGV, coordonnées du médiateur et adresse de notification requises.');
  return {
    mode, live, origin: origin.origin, databaseUrl, secret, publicCheckout, selfserveEnabled, legacyCheckout, adminEmails, mailMode,
    port: Number(env.PORT || 3000), storageDir, migrate: !live || env.MIGRATE === 'true',
    databasePath: mode === 'test' ? 'memory://' : resolve(env.LOCAL_DATABASE_PATH || '.runtime/postgresql'),
    stripeKey, stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    resendKey: env.RESEND_API_KEY, mailFrom, ovhMailPassword,
    mailAllowlist: testRecipients,
    adminNotify: env.ADMIN_NOTIFY_EMAIL ? emailAddress(env.ADMIN_NOTIFY_EMAIL) : adminEmails[0],
    termsVersion: env.TERMS_VERSION || '2026-11-18',
    mediator, mediatorUrl, mediatorAddress, mediatorEmail, mediatorPhone,
    hostingName: env.HOSTING_NAME || '',
    proxyHops: Number(env.TRUST_PROXY_HOPS || 0), deliveryDays, deliveryHours, deliveryLabel,
    vatNotice: env.BILLING_VAT_NOTICE || ''
  };
}

export function value(input, max = 200, required = false) {
  const text = typeof input === 'string' ? input.trim() : '';
  assert(text.length <= max && (!required || text.length) && !text.includes('\0'), 400,
    `Vérifiez les champs obligatoires et la limite de ${max} caractères.`);
  return text;
}
export function emailAddress(input) {
  const email = value(input, 254, true).toLowerCase();
  assert(/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email), 400, 'Saisissez une adresse e-mail valide.');
  return email;
}
export function uuid(input) {
  assert(typeof input === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(input), 404, 'Élément introuvable.');
  return input;
}
export function dateValue(input) {
  if (!input) return null;
  assert(typeof input === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(input), 400, 'Vérifiez la date saisie.');
  const d = new Date(input);
  assert(Number.isFinite(+d) && d.toISOString().slice(0, 10) === input, 400, 'Vérifiez la date saisie.');
  return input;
}
export function integer(input, min, max) {
  const n = Number(input);
  assert(input !== '' && input != null && Number.isInteger(n) && n >= min && n <= max,
    400, `Saisissez un nombre compris entre ${min} et ${max}.`);
  return n;
}
export const checked = (input) => input === 'on' || input === 'oui' || input === true;
export const digest = (text) => createHash('sha256').update(text).digest('hex');
export const mac = (secret, text) => createHmac('sha256', secret).update(text).digest('base64url');
export const token = () => randomBytes(32).toString('base64url');
export const validToken = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t);
export function sameToken(a, b) {
  return typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b)
    && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
export function httpsUrl(input, hostname) {
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && !url.username && !url.password && (!hostname || url.hostname === hostname)) return url.href;
  } catch { /* Missing external link. */ }
  return null;
}
export function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').flatMap((part) => {
    const separator = part.indexOf('=');
    if (separator < 0) return [];
    return [[part.slice(0, separator).trim(), part.slice(separator + 1)]];
  }));
}
export function privatePage(res) {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'same-origin' });
}
