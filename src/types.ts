export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;

  // Variables (wrangler.jsonc → vars)
  SITE_URL: string;              // https://domaine.ch, sans / final
  CAPACITE: string;              // nombre total de burgers, ex. "100"
  CAPACITE_PAR_CRENEAU: string;  // "0" = pas de limite par créneau
  CRENEAUX: string;              // "11h30,12h30,18h30,19h30" ; vide = pas de choix d'heure
  OUVERTURE_RESA: string;        // ISO 8601, ex. "2026-11-24T00:00:00+01:00"
  FERMETURE_RESA: string;        // ISO 8601
  TURNSTILE_SITE_KEY: string;
  BREVO_SENDER_EMAIL: string;
  BREVO_SENDER_NAME: string;
  BREVO_LIST_ID?: string;
  BREVO_ATTR_PRENOM?: string;    // nom de l'attribut prénom dans Brevo (PRENOM en français, FIRSTNAME en anglais)

  // Secrets (wrangler secret put …)
  TURNSTILE_SECRET?: string;
  BREVO_API_KEY?: string;
  ADMIN_PIN?: string;

  // Développement local uniquement (.dev.vars)
  TURNSTILE_DESACTIVE?: string;
}

export interface Reservation {
  id: number;
  code: string;
  prenom: string;
  email: string;
  tel: string;
  creneau: string;
  lang: string;
  accord_at: string;
  geneva_soul_at: string | null;
  created_at: string;
  servi_at: string | null;
  email_statut: string;
  email_erreur: string | null;
  contact_statut: string;
}
