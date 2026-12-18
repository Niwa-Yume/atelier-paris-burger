// Atelier Paris Burger : API des réservations (burgers à 2 CHF) + back-office.
// Le site statique est servi depuis /public par Workers Static Assets ;
// ce Worker ne reçoit que /api/* et /billet/* (voir run_worker_first dans wrangler.jsonc).
import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env, Reservation } from './types';
import { qrPng } from './qr';
import { ajouterContact, envoyerConfirmation } from './email';
import { libelleCreneau, listeCreneaux } from './creneaux';
import { ADRESSE, T, codeLisible, esc, type Lang } from './textes';

type C = Context<{ Bindings: Env }>;
const app = new Hono<{ Bindings: Env }>();

// ---------- Utilitaires ----------

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sans 0/O, 1/I/L : lisible au comptoir
const RE_CODE = /^[2-9A-HJKMNP-Z]{8}$/;

function nouveauCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join('');
}

/** Normalise un numéro : 079 123 45 67 → +41791234567. null si invalide. */
export function normTel(v: string): string | null {
  let s = v.trim().replace(/[\s.\/()\-]/g, '');
  if (!/^\+?\d+$/.test(s)) return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  else if (s.startsWith('0')) s = '+41' + s.slice(1);
  else if (!s.startsWith('+')) s = '+' + s;
  if (s.startsWith('+410')) s = '+41' + s.slice(4);
  const n = s.length - 1;
  return n >= 9 && n <= 15 ? s : null;
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function etatFenetre(env: Env, now = Date.now()): 'avant' | 'ouvert' | 'apres' {
  if (now < Date.parse(env.OUVERTURE_RESA)) return 'avant';
  if (now > Date.parse(env.FERMETURE_RESA)) return 'apres';
  return 'ouvert';
}

function json(c: C, body: unknown, status = 200) {
  c.header('cache-control', 'no-store');
  return c.json(body as object, status as 200);
}

async function compter(env: Env) {
  const total = Number(env.CAPACITE);
  const parCreneau = Number(env.CAPACITE_PAR_CRENEAU || 0);
  const rows = await env.DB.prepare('SELECT creneau, COUNT(*) AS n FROM reservations GROUP BY creneau').all<{ creneau: string; n: number }>();
  const par = Object.fromEntries(rows.results.map((r) => [r.creneau, r.n]));
  const pris = rows.results.reduce((s, r) => s + r.n, 0);
  return {
    total,
    restantes: Math.max(0, total - pris),
    creneaux: listeCreneaux(env.CRENEAUX).map((cle) => ({
      cle,
      restantes: parCreneau > 0 ? Math.max(0, parCreneau - (par[cle] ?? 0)) : null,
    })),
  };
}

async function verifierTurnstile(env: Env, token: string, ip: string | undefined): Promise<boolean> {
  if (env.TURNSTILE_DESACTIVE === '1') return true;
  if (!env.TURNSTILE_SECRET || !token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const d = (await r.json()) as { success: boolean };
  return d.success === true;
}

/** E-mail de confirmation + fichier client, après la réponse (ctx.waitUntil). */
async function suiteReservation(env: Env, r: Reservation) {
  if (!env.BREVO_API_KEY) {
    console.log(`[dev] e-mail non envoyé (pas de BREVO_API_KEY) → ${env.SITE_URL}/billet/${r.code}`);
    await env.DB.prepare("UPDATE reservations SET email_statut='desactive', contact_statut='desactive' WHERE id=?").bind(r.id).run();
    return;
  }
  const [errMail, errContact] = await Promise.all([
    envoyerConfirmation(env, r).catch((e) => String(e)),
    ajouterContact(env, r).catch((e) => String(e)),
  ]);
  await env.DB.prepare('UPDATE reservations SET email_statut=?, email_erreur=?, contact_statut=? WHERE id=?')
    .bind(errMail ? 'erreur' : 'envoye', errMail, errContact ? 'erreur' : 'ok', r.id)
    .run();
  if (errMail) console.error('Brevo e-mail', r.code, errMail);
  if (errContact) console.error('Brevo contact', r.code, errContact);
}

// ---------- Public ----------

app.get('/api/etat', async (c) => {
  const e = c.env;
  const n = await compter(e);
  const fenetre = etatFenetre(e);
  return json(c, {
    ...n,
    fenetre,
    ouvert: fenetre === 'ouvert' && n.restantes > 0,
    ouverture: e.OUVERTURE_RESA,
    turnstile: e.TURNSTILE_DESACTIVE === '1' ? null : e.TURNSTILE_SITE_KEY,
  });
});

app.post('/api/reserver', async (c) => {
  const e = c.env;
  let b: Record<string, unknown>;
  try {
    b = await c.req.json();
  } catch {
    return json(c, { erreur: 'requete' }, 400);
  }
  const s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

  const fenetre = etatFenetre(e);
  if (fenetre !== 'ouvert') return json(c, { erreur: 'ferme', fenetre }, 403);

  const prenom = s('prenom').replace(/\s+/g, ' ');
  const email = s('email').toLowerCase();
  const tel = normTel(s('tel'));
  const creneau = s('creneau');
  const lang: Lang = (['fr', 'en', 'es'] as const).includes(s('lang') as Lang) ? (s('lang') as Lang) : 'fr';

  if (prenom.length < 2 || prenom.length > 40) return json(c, { erreur: 'champ', champ: 'prenom' }, 400);
  if (!RE_EMAIL.test(email) || email.length > 254) return json(c, { erreur: 'champ', champ: 'email' }, 400);
  if (!tel) return json(c, { erreur: 'champ', champ: 'tel' }, 400);
  const creneaux = listeCreneaux(e.CRENEAUX); // vide = pas de choix d'heure
  if (creneaux.length ? !creneaux.includes(creneau) : creneau !== '') return json(c, { erreur: 'champ', champ: 'creneau' }, 400);
  if (b.accord !== true) return json(c, { erreur: 'champ', champ: 'accord' }, 400);

  const ip = c.req.header('cf-connecting-ip');
  if (!(await verifierTurnstile(e, s('turnstile'), ip))) return json(c, { erreur: 'captcha' }, 403);

  const total = Number(e.CAPACITE);
  const parCreneau = Number(e.CAPACITE_PAR_CRENEAU || 0);
  const accordAt = new Date().toISOString();
  const genevaSoulAt = b.geneva_soul === true ? accordAt : null; // case facultative

  // Une seule requête : D1 exécute les écritures l'une après l'autre, donc le comptage
  // et l'insertion sont atomiques. Impossible de dépasser la capacité, même à 100 clics simultanés.
  for (let essai = 0; essai < 3; essai++) {
    const code = nouveauCode();
    try {
      const r = await e.DB.prepare(
        `INSERT INTO reservations (code, prenom, email, tel, creneau, lang, accord_at, geneva_soul_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?10
         WHERE (SELECT COUNT(*) FROM reservations) < ?8
           AND (?9 = 0 OR (SELECT COUNT(*) FROM reservations WHERE creneau = ?5) < ?9)
         RETURNING *`,
      )
        .bind(code, prenom, email, tel, creneau, lang, accordAt, total, parCreneau, genevaSoulAt)
        .first<Reservation>();

      if (!r) {
        const n = await compter(e);
        return json(c, { erreur: n.restantes === 0 ? 'complet' : 'creneau_complet' }, 409);
      }
      c.executionCtx.waitUntil(suiteReservation(e, r));
      return json(c, { ok: true, code: r.code, prenom: r.prenom, creneau: r.creneau }, 201);
    } catch (err) {
      const m = String(err);
      if (m.includes('reservations.email')) return json(c, { erreur: 'doublon', champ: 'email' }, 409);
      if (m.includes('reservations.tel')) return json(c, { erreur: 'doublon', champ: 'tel' }, 409);
      if (m.includes('reservations.code')) continue; // collision de code : on en tire un autre
      throw err;
    }
  }
  return json(c, { erreur: 'serveur' }, 500);
});

app.get('/api/qr/:fichier', async (c) => {
  const code = c.req.param('fichier').replace(/\.png$/, '');
  if (!RE_CODE.test(code)) return c.notFound();
  const ok = await c.env.DB.prepare('SELECT 1 FROM reservations WHERE code=?').bind(code).first();
  if (!ok) return c.notFound();
  // Le QR contient l'adresse du back-office : scanné avec l'appareil photo du comptoir, il ouvre la fiche.
  const png = await qrPng(`${c.env.SITE_URL}/admin/#c=${code}`);
  return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' } });
});

app.get('/billet/:code', async (c) => {
  const code = c.req.param('code').toUpperCase().replace(/-/g, '');
  const r = RE_CODE.test(code)
    ? await c.env.DB.prepare('SELECT * FROM reservations WHERE code=?').bind(code).first<Reservation>()
    : null;
  const t = T[(r?.lang as Lang) ?? 'fr'] ?? T.fr;
  c.header('cache-control', 'no-store');
  c.header('x-robots-tag', 'noindex');
  const corps = r
    ? `<p class="eye">${esc(t.quand(libelleCreneau(r.creneau, r.lang)))}</p>
       <h1>${esc(t.billetTitre)}</h1>
       <p>${esc(r.prenom)}</p>
       ${r.servi_at ? `<p class="servi">${esc(t.billetServi)}</p>` : ''}
       <img src="/api/qr/${r.code}.png" width="280" height="280" alt="QR code">
       <p class="code">${codeLisible(r.code)}</p>
       <p>${esc(t.payer)}<br>${esc(ADRESSE)}</p>`
    : `<h1>${esc(t.introuvable)}</h1>`;
  return c.html(`<!doctype html><html lang="${r?.lang ?? 'fr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(t.billetTitre)} · Atelier Paris Burger</title><link rel="icon" href="/img/logo/apb-mark-or.svg" type="image/svg+xml">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#7F0F28;color:#F9EDDC;font:16px/1.5 system-ui,sans-serif;text-align:center}main{padding:32px 20px;max-width:380px}h1{font:600 30px/1.1 Georgia,serif;margin:8px 0}.eye{color:#E0A347;font-weight:700;margin:0}img{display:block;margin:18px auto;background:#fff;width:280px;height:280px}.code{font:600 28px monospace;letter-spacing:4px;margin:0}.servi{background:#F9EDDC;color:#7F0F28;font-weight:700;padding:8px}</style></head>
<body><main><img src="/img/logo/apb-logotype.svg" width="220" height="15" alt="Atelier Paris Burger" style="width:220px;height:auto;background:none;margin:0 auto 18px">${corps}</main></body></html>`);
});

// ---------- Back-office ----------

const COOKIE = 'apb_admin';
const DUREE_SESSION = 14 * 3600 * 1000; // une journée de service
const ESSAIS_MAX = 8;
const FENETRE_ESSAIS = 15 * 60 * 1000;

async function signer(env: Env, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('apb:' + env.ADMIN_PIN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, (x) => ({ '+': '-', '/': '_', '=': '' })[x]!);
}

function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sessionValide(c: C): Promise<boolean> {
  if (!c.env.ADMIN_PIN) return false;
  const v = getCookie(c, COOKIE);
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return egal(sig, await signer(c.env, exp));
}

app.post('/api/admin/login', async (c) => {
  const e = c.env;
  if (!e.ADMIN_PIN) return json(c, { erreur: 'pin_non_configure' }, 503);
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const depuis = Date.now() - FENETRE_ESSAIS;
  const n = await e.DB.prepare('SELECT COUNT(*) AS n FROM echecs_pin WHERE ip=? AND at>?').bind(ip, depuis).first<{ n: number }>();
  if ((n?.n ?? 0) >= ESSAIS_MAX) return json(c, { erreur: 'trop_essais' }, 429);

  const { pin } = await c.req.json<{ pin?: string }>().catch(() => ({ pin: '' }));
  if (!egal(String(pin ?? ''), e.ADMIN_PIN)) {
    await e.DB.batch([
      e.DB.prepare('INSERT INTO echecs_pin (ip, at) VALUES (?, ?)').bind(ip, Date.now()),
      e.DB.prepare('DELETE FROM echecs_pin WHERE at<?').bind(depuis),
    ]);
    return json(c, { erreur: 'pin' }, 401);
  }
  const exp = String(Date.now() + DUREE_SESSION);
  setCookie(c, COOKIE, `${exp}.${await signer(e, exp)}`, {
    httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Strict', path: '/', maxAge: DUREE_SESSION / 1000,
  });
  return json(c, { ok: true });
});

app.post('/api/admin/logout', (c) => {
  deleteCookie(c, COOKIE, { path: '/' });
  return json(c, { ok: true });
});

// Tout le reste de /api/admin exige une session, et du JSON pour les écritures (protection CSRF en plus de SameSite).
app.use('/api/admin/*', async (c, next) => {
  if (!(await sessionValide(c))) return json(c, { erreur: 'session' }, 401);
  if (c.req.method === 'POST' && !c.req.header('content-type')?.includes('application/json')) return json(c, { erreur: 'requete' }, 415);
  await next();
});

app.get('/api/admin/reservations', async (c) => {
  const r = await c.env.DB.prepare(
    'SELECT code, prenom, email, tel, creneau, lang, created_at, servi_at, email_statut, contact_statut FROM reservations ORDER BY created_at DESC',
  ).all();
  return json(c, { reservations: r.results, ...(await compter(c.env)) });
});

app.post('/api/admin/servi', async (c) => {
  const { code, servi } = await c.req.json<{ code: string; servi: boolean }>();
  const r = await c.env.DB.prepare(
    servi
      ? "UPDATE reservations SET servi_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE code=? AND servi_at IS NULL RETURNING code, servi_at"
      : 'UPDATE reservations SET servi_at=NULL WHERE code=? RETURNING code, servi_at',
  ).bind(code).first();
  if (!r) {
    const existe = await c.env.DB.prepare('SELECT servi_at FROM reservations WHERE code=?').bind(code).first<{ servi_at: string }>();
    return existe ? json(c, { erreur: 'deja_servi', servi_at: existe.servi_at }, 409) : json(c, { erreur: 'introuvable' }, 404);
  }
  return json(c, { ok: true, ...r });
});

app.post('/api/admin/renvoyer', async (c) => {
  const { code } = await c.req.json<{ code: string }>();
  const r = await c.env.DB.prepare('SELECT * FROM reservations WHERE code=?').bind(code).first<Reservation>();
  if (!r) return json(c, { erreur: 'introuvable' }, 404);
  await suiteReservation(c.env, r);
  const s = await c.env.DB.prepare('SELECT email_statut FROM reservations WHERE code=?').bind(code).first<{ email_statut: string }>();
  return json(c, { ok: true, email_statut: s?.email_statut });
});

app.get('/api/admin/export.csv', async (c) => {
  const r = await c.env.DB.prepare('SELECT * FROM reservations ORDER BY created_at').all<Reservation>();
  const cellule = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // pas de formule Excel injectée par un prénom
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lignes = [
    ['code', 'prenom', 'email', 'telephone', 'creneau', 'langue', 'accord_le', 'geneva_soul_le', 'reserve_le', 'servi_le', 'email'],
    ...r.results.map((x) => [codeLisible(x.code), x.prenom, x.email, x.tel, x.creneau, x.lang, x.accord_at, x.geneva_soul_at, x.created_at, x.servi_at, x.email_statut]),
  ].map((l) => l.map(cellule).join(';'));
  return new Response('﻿' + lignes.join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="apb-reservations-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store',
    },
  });
});

app.notFound((c) => (c.req.path.startsWith('/api/') ? json(c, { erreur: 'introuvable' }, 404) : c.env.ASSETS.fetch(c.req.raw)));
app.onError((err, c) => {
  console.error(err);
  return json(c, { erreur: 'serveur' }, 500);
});

export default app;
