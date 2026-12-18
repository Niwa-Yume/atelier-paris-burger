// Test de bout en bout contre un `wrangler dev` lancé avec une capacité réduite :
//   npx wrangler dev --port 8788 --var CAPACITE:3 --persist-to .wrangler/test
//   BASE=http://localhost:8788 ADMIN_PIN=123456 npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'http://localhost:8788';
const PIN = process.env.ADMIN_PIN ?? '123456';
const run = Date.now().toString(36);
const post = (p, b, h = {}) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
const resa = (i, extra = {}) => ({ prenom: 'Test ' + i, email: `t${i}.${run}@exemple.ch`, tel: `079 ${String(run.length * 100 + i).padStart(3, '0')} ${run.slice(-2).replace(/\D/g, '1').padStart(2, '0')} ${String(10 + i)}`.replace(/[a-z]/g, '1'), creneau: '', lang: 'fr', accord: true, turnstile: 'x', ...extra });

let cookie = '';
let codes = [];

test('état initial', async () => {
  const d = await (await fetch(BASE + '/api/etat')).json();
  assert.equal(d.fenetre, 'ouvert');
  assert.ok(d.restantes > 0, 'il faut une base vide : supprimez .wrangler/test');
});

test('champs refusés', async () => {
  assert.equal((await post('/api/reserver', resa(0, { email: 'pas-un-email' }))).status, 400);
  assert.equal((await post('/api/reserver', resa(0, { tel: '12' }))).status, 400);
  assert.equal((await post('/api/reserver', resa(0, { creneau: '03h00' }))).status, 400);
  const r = await post('/api/reserver', resa(0, { accord: false }));
  assert.equal(r.status, 400);
  assert.equal((await r.json()).champ, 'accord');
});

test('réservation, puis doublons e-mail et téléphone', async () => {
  const r = await post('/api/reserver', resa(1, { geneva_soul: true }));
  assert.equal(r.status, 201);
  const d = await r.json();
  assert.match(d.code, /^[2-9A-HJKMNP-Z]{8}$/);
  codes.push(d.code);

  const e = await post('/api/reserver', resa(1, { tel: '+33 6 12 34 56 78', email: resa(1).email.toUpperCase() }));
  assert.equal(e.status, 409);
  assert.deepEqual(await e.json(), { erreur: 'doublon', champ: 'email' });

  const t = await post('/api/reserver', resa(1, { email: `autre.${run}@exemple.ch`, tel: resa(1).tel.replace(/^0/, '+41 ') }));
  assert.equal(t.status, 409);
  assert.deepEqual(await t.json(), { erreur: 'doublon', champ: 'tel' });
});

test('capacité : jamais plus que CAPACITE, même en rafale', async () => {
  const { restantes } = await (await fetch(BASE + '/api/etat')).json();
  const rs = await Promise.all(Array.from({ length: restantes + 4 }, (_, k) => post('/api/reserver', resa(10 + k))));
  const ok = rs.filter((r) => r.status === 201);
  assert.equal(ok.length, restantes);
  for (const r of ok) codes.push((await r.json()).code);
  const ko = rs.filter((r) => r.status === 409);
  assert.equal(ko.length, 4);
  assert.equal((await ko[0].json()).erreur, 'complet');
  const d = await (await fetch(BASE + '/api/etat')).json();
  assert.equal(d.restantes, 0);
  assert.equal(d.ouvert, false);
});

test('QR code PNG et billet', async () => {
  const q = await fetch(`${BASE}/api/qr/${codes[0]}.png`);
  assert.equal(q.status, 200);
  assert.equal(q.headers.get('content-type'), 'image/png');
  const b = new Uint8Array(await q.arrayBuffer());
  assert.deepEqual([...b.slice(1, 4)], [80, 78, 71]); // "PNG"
  assert.equal((await fetch(`${BASE}/api/qr/ZZZZZZZZ.png`)).status, 404);
  const html = await (await fetch(`${BASE}/billet/${codes[0]}`)).text();
  assert.ok(html.includes(codes[0].slice(0, 4) + '-'));
});

test('back-office : PIN, liste, servi, double passage, CSV', async () => {
  assert.equal((await fetch(BASE + '/api/admin/reservations')).status, 401);
  assert.equal((await post('/api/admin/login', { pin: '000000' })).status, 401);
  const l = await post('/api/admin/login', { pin: PIN });
  assert.equal(l.status, 200);
  cookie = l.headers.get('set-cookie').split(';')[0];
  const h = { cookie };

  const liste = await (await fetch(BASE + '/api/admin/reservations', { headers: h })).json();
  assert.equal(liste.reservations.length, codes.length);

  assert.equal((await post('/api/admin/servi', { code: codes[0], servi: true }, h)).status, 200);
  const deux = await post('/api/admin/servi', { code: codes[0], servi: true }, h);
  assert.equal(deux.status, 409);
  assert.equal((await deux.json()).erreur, 'deja_servi');
  assert.equal((await post('/api/admin/servi', { code: codes[0], servi: false }, h)).status, 200);

  const brut = new Uint8Array(await (await fetch(BASE + '/api/admin/export.csv', { headers: h })).arrayBuffer());
  assert.deepEqual([...brut.slice(0, 3)], [0xef, 0xbb, 0xbf]); // BOM : Excel lit les accents
  const csv = new TextDecoder().decode(brut);
  assert.equal(csv.trim().split('\r\n').length, codes.length + 1);
  assert.ok(csv.startsWith('code;prenom;email'));
  // Geneva Soul : case facultative, cochée par une seule réservation
  const lignes = csv.trim().split('\r\n').map((l) => l.split(';'));
  const col = lignes[0].indexOf('geneva_soul_le');
  assert.ok(col > 0);
  assert.equal(lignes.slice(1).filter((l) => l[col]).length, 1);
});

test('back-office : écriture sans JSON refusée', async () => {
  const r = await fetch(BASE + '/api/admin/servi', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'code=x' });
  assert.equal(r.status, 415);
});
