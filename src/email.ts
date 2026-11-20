// Envoi de la confirmation et ajout au fichier client, via l'API Brevo.
import type { Env, Reservation } from './types';
import { ADRESSE, T, codeLisible, esc, type Lang } from './textes';
import { libelleCreneau } from './creneaux';

const BREVO = 'https://api.brevo.com/v3';

async function brevo(env: Env, path: string, body: unknown): Promise<Response> {
  return fetch(BREVO + path, {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
}

export function contenuEmail(env: Env, r: Reservation) {
  const t = T[r.lang as Lang] ?? T.fr;
  const site = env.SITE_URL.replace(/\/$/, '');
  const qr = `${site}/api/qr/${r.code}.png`;
  const billet = `${site}/billet/${r.code}`;
  const quand = t.quand(libelleCreneau(r.creneau, r.lang));
  const domaine = new URL(site).host;
  const html = `<!doctype html><html lang="${r.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(t.sujet)}</title></head>
<body style="margin:0;background:#F9EDDC;font-family:Helvetica,Arial,sans-serif;color:#121416">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9EDDC"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #D99125">
<tr><td style="background:#7F0F28;padding:22px 28px;color:#F9EDDC;font-family:Georgia,serif;font-size:20px;letter-spacing:3px;text-transform:uppercase">Atelier Paris Burger</td></tr>
<tr><td style="padding:28px 28px 8px;font-size:16px;line-height:1.55">
<p style="margin:0 0 12px">${esc(t.bonjour(r.prenom))}</p>
<p style="margin:0 0 18px">${esc(t.note)}</p>
<p style="margin:0;font-family:Georgia,serif;font-size:22px;color:#7F0F28">${esc(quand)}</p>
<p style="margin:4px 0 0;color:#555">${esc(ADRESSE)}</p>
</td></tr>
<tr><td align="center" style="padding:20px 28px 8px">
<p style="margin:0 0 12px;font-weight:bold">${esc(t.montrer)}</p>
<img src="${qr}" width="240" height="240" alt="QR code ${codeLisible(r.code)}" style="display:block;width:240px;height:240px;border:0">
<p style="margin:12px 0 0;font-size:13px;color:#555">${esc(t.code)}</p>
<p style="margin:2px 0 0;font-family:'Courier New',monospace;font-size:26px;letter-spacing:4px;color:#7F0F28">${codeLisible(r.code)}</p>
</td></tr>
<tr><td style="padding:18px 28px 26px;font-size:15px;line-height:1.5">
<p style="margin:0 0 6px;font-weight:bold">${esc(t.payer)}</p>
<p style="margin:0 0 18px">${esc(t.unParPersonne)}</p>
<a href="${billet}" style="display:inline-block;background:#7F0F28;color:#F9EDDC;text-decoration:none;padding:12px 20px;font-weight:bold">${esc(t.lienBillet)}</a>
</td></tr>
</table>
<p style="max-width:520px;margin:14px auto 0;font-size:12px;color:#777;line-height:1.5">${esc(t.pied(domaine))}</p>
</td></tr></table></body></html>`;
  const text = [
    t.bonjour(r.prenom), t.note, '', quand, ADRESSE, '', `${t.code} : ${codeLisible(r.code)}`, t.payer, t.unParPersonne, '',
    `${t.lienBillet} : ${billet}`,
  ].join('\n');
  return { sujet: t.sujet, html, text };
}

/** Envoie la confirmation. Retourne null si OK, sinon le message d'erreur. */
export async function envoyerConfirmation(env: Env, r: Reservation): Promise<string | null> {
  const { sujet, html, text } = contenuEmail(env, r);
  const res = await brevo(env, '/smtp/email', {
    sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
    to: [{ email: r.email, name: r.prenom }],
    subject: sujet,
    htmlContent: html,
    textContent: text,
    tags: ['apb-ouverture'],
  });
  return res.ok ? null : `${res.status} ${(await res.text()).slice(0, 300)}`;
}

/** Ajoute (ou met à jour) le contact dans la liste Brevo : c'est le fichier client du restaurant. */
export async function ajouterContact(env: Env, r: Reservation): Promise<string | null> {
  const attrs: Record<string, string> = { [env.BREVO_ATTR_PRENOM || 'PRENOM']: r.prenom, SMS: r.tel };
  const corps = (a: Record<string, string>) => ({
    email: r.email,
    attributes: a,
    listIds: env.BREVO_LIST_ID ? [Number(env.BREVO_LIST_ID)] : [],
    updateEnabled: true,
  });
  let res = await brevo(env, '/contacts', corps(attrs));
  if (!res.ok) {
    // Le plus fréquent : numéro refusé (déjà utilisé par un autre contact, ou format). On réessaie sans.
    delete attrs.SMS;
    res = await brevo(env, '/contacts', corps(attrs));
  }
  return res.ok ? null : `${res.status} ${(await res.text()).slice(0, 300)}`;
}
