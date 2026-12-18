# Atelier Paris Burger · Genève

Site de l'ouverture (1er décembre 2026) + réservation des **200 burgers à 2 CHF**.
Pas de caisse, pas de paiement en ligne : le client réserve, reçoit un QR code par e-mail, paie 2 CHF au comptoir.

Base du site : essai 4 de Nouvelle Ardoise (PR MalikPas7a/nouvelle-ardoise-site#280), commande en ligne via Lightspeed (Order Anywhere) depuis la page Genève.

## Architecture

Un seul projet Cloudflare Workers (gratuit) : le site statique, l'API et la base vivent ensemble, déploiement depuis GitHub avec une URL de preview par branche.

```
public/              site statique (FR / EN / ES), servi tel quel
  reserver/          formulaire branché sur /api/reserver
  admin/             back-office du comptoir (PIN)
  confidentialite/   confidentialité + conditions de l'offre (aussi en/privacy, es/privacidad)
  _redirects         /commander/* → /reserver/
src/index.ts         API (Hono) : /api/* et /billet/*
src/qr.ts            QR code en PNG (lisible dans Gmail / Outlook)
src/email.ts         Brevo : e-mail de confirmation + ajout au fichier client
migrations/          schéma D1 (SQLite)
test/                tests de bout en bout
```

| Route | Rôle |
| --- | --- |
| `GET /api/etat` | places restantes, fenêtre ouverte ou non |
| `POST /api/reserver` | refuse doublon e-mail / téléphone, refuse au-delà de `CAPACITE`, vérifie Turnstile |
| `GET /api/qr/CODE.png` | QR code (contient `SITE_URL/admin/#c=CODE`) |
| `GET /billet/CODE` | page billet (lien dans l'e-mail, si les images sont bloquées) |
| `/api/admin/*` | connexion PIN, liste, « Servi », renvoi d'e-mail, export CSV |

La capacité est garantie par une seule requête SQL (comptage + insertion atomiques dans D1) : testée avec des inscriptions simultanées.

**Au comptoir** : ouvrir `/admin/` sur le téléphone, entrer le PIN. Scanner le QR du client avec l'appareil photo du téléphone : la fiche s'ouvre avec « Servi ». Un deuxième scan affiche « Déjà servi à HH:MM ». Sur Chrome Android, un bouton « Scanner » intégré apparaît aussi.

## Développement

```bash
npm install
cp .dev.vars.example .dev.vars      # PIN 123456, captcha de test, pas d'e-mail
npm run db:migrate:local
npm run dev                         # http://localhost:8787
```

Sans `BREVO_API_KEY`, aucun e-mail ne part : le lien du billet s'affiche dans la console.

Tests (base vide, capacité réduite à 3) :

```bash
npx wrangler d1 migrations apply apb --local --persist-to .wrangler/test
npx wrangler dev --port 8788 --var CAPACITE:3 --persist-to .wrangler/test
BASE=http://localhost:8788 npm test
```

## Mise en production (une fois)

1. **Base** : `npx wrangler login` puis `npx wrangler d1 create apb` → copier le `database_id` dans `wrangler.jsonc`, puis `npm run db:migrate:remote`.
2. **Turnstile** : tableau de bord Cloudflare → Turnstile → ajouter le domaine → `TURNSTILE_SITE_KEY` dans `wrangler.jsonc`, et `npx wrangler secret put TURNSTILE_SECRET`.
3. **Brevo** : compte gratuit, authentifier le domaine (SPF / DKIM / DMARC, sinon les e-mails tombent en spam), créer une liste de contacts.
   - `npx wrangler secret put BREVO_API_KEY`
   - `BREVO_SENDER_EMAIL` (adresse du domaine authentifié), `BREVO_LIST_ID`, `BREVO_ATTR_PRENOM` (PRENOM sur un compte en français, FIRSTNAME en anglais) dans `wrangler.jsonc`.
4. **PIN du comptoir** : `npx wrangler secret put ADMIN_PIN` (6 chiffres minimum ; 8 essais ratés = blocage 15 min).
5. **Déploiement depuis GitHub** : Cloudflare → Workers & Pages → Create → Import a repository → ce dépôt. Commande de build : `npm ci`, commande de déploiement : `npm run deploy`. Chaque branche a son URL de preview.
6. **Domaine** : passer le DNS du domaine sur Cloudflare (ou ajouter un enregistrement chez Infomaniak), puis Worker → Settings → Domains & Routes → Custom domain. HTTPS automatique.
7. **URL du site** : remplacer `SITE_URL` dans `wrangler.jsonc`, et `https://SITE_URL/` dans les fichiers HTML :
   `grep -rl 'https://SITE_URL/' public | xargs sed -i '' 's#https://SITE_URL/#https://le-domaine.ch/#g'` (macOS)

## Réglages (wrangler.jsonc → vars)

| Variable | Défaut |
| --- | --- |
| `CAPACITE` | 200 |
| `CAPACITE_PAR_CRENEAU` | 0 (pas de limite par créneau) |
| `CRENEAUX` | vide = pas de choix d'heure. Pour remettre des créneaux : `11h30,12h30,…` ici **et** le `<fieldset>` des 3 pages Réserver (voir l'historique git) |
| `OUVERTURE_RESA` / `FERMETURE_RESA` | 24 nov. 2026 00:00 → 1er déc. 2026 20:30 (heure de Genève) |

Avant l'ouverture, le formulaire affiche « Les réservations ouvrent le 24 novembre » ; une fois complet, « C'est complet ».

## À compléter avant la mise en ligne

- [x] Raison sociale (Atelier Paris Burger, succursale de Restaurant du Lac SA) et e-mail de contact dans les 3 pages confidentialité.
- [ ] Créneaux confirmés par le restaurant (et limite par créneau ?).
- [ ] Nom de domaine définitif, et qui le possède.
- [ ] Limite Brevo gratuite : 300 e-mails / jour. 200 confirmations passent ; pas de rappel le même jour si tout part en un jour.
