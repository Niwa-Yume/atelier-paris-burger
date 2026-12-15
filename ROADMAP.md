# Go-live roadmap: 200 burgers at 2 CHF

State checked on **Wed 25 Nov 2026**. Opening is **Tue 1 Dec**, so there are 6 days left.

## Already done (no need to redo)

- Site FR/EN/ES, reservation form, counter back-office (`/admin/`, PIN), QR code, ticket page, privacy pages.
- Atomic capacity of 200, refusal of duplicate e-mail or phone, Turnstile, end-to-end tests.
- No time-slot choice (decided in the last commit; the README item "Créneaux confirmés" is now moot).
- Cloudflare: Worker deployed at `atelier-paris-burger.julien-castro.workers.dev`, D1 database created and migrated (0 reservations), secrets `ADMIN_PIN` and `TURNSTILE_SECRET` set, Turnstile widget created.
- Domain `atelier-paris-burger.com`: registered at Infomaniak (expires 22 Jan 2027), DNS on Cloudflare, `info@` mailbox at Infomaniak.

## What's missing

### P0: without these, nobody gets their QR code

| # | Task | Who | Detail |
|---|---|---|---|
| 1 | **Create the Brevo account** | you | Free plan, sender `info@atelier-paris-burger.com`. |
| 2 | **Authenticate the domain in Brevo** | together | Add Brevo's DKIM and `brevo-code` records in Cloudflare DNS, and change the SPF to `v=spf1 include:spf.infomaniak.ch include:spf.brevo.com -all`. Your DMARC is `p=reject`, so **without this step Gmail and Outlook will refuse the e-mails outright**. |
| 3 | Brevo contact list + key | together | `BREVO_LIST_ID` in `wrangler.jsonc`, `npx wrangler secret put BREVO_API_KEY`, and check that the first-name attribute is `PRENOM`. As things stand, every reservation is saved with `email_statut=desactive` and no e-mail is sent. |
| 4 | **Domain: WordPress stays for now** | decided | The WordPress "coming soon" page stays on the .com. Everything is tested on workers.dev first. The new site and the 2 CHF reservation only go on the .com once the e-mails are confirmed working. Brevo only needs DNS records, so it has no effect on the WordPress site. |
| 5 | Turnstile: add the final domain | me | Otherwise the captcha fails on the .com and the form is blocked. |
| 6 | `SITE_URL` = final domain, then redeploy | me | It **has to be set before the first real reservation**: the URL is baked into every QR code. |
| 7 | Legal name in the 3 privacy pages | you, then me | `[… EXPLOITANT]` is still in FR, EN and ES. I need the company name and its legal form. |
| 8 | **New opening date for reservations** | you | `OUVERTURE_RESA` was set to 24 Nov, which has passed, but the site isn't on the domain. Pick the date of the announcement. Brevo free plan: 300 e-mails a day, which covers 200. |

### P1: before the announcement

| # | Task | Detail |
|---|---|---|
| 9 | Real test in production | Reserve with your own Gmail and Outlook addresses, check that the mail lands in the inbox and not in spam, scan the QR on the counter phone, press "Servi", scan again ("Déjà servi"). |
| 10 | Clean up the test rows | Test reservations use up places out of the 200, so delete them from D1 afterwards. |
| 11 | Commit and push | `wrangler.jsonc` is modified but not committed. Optional: automatic deploys from GitHub. |
| 12 | Security audit | Personal data, a public API and PIN login are all involved, so it's worth running before the announcement (`security-audit` skill). |

### P2: counter on 1 Dec

| # | Task | Detail |
|---|---|---|
| 13 | Counter phone + PIN | Pass the PIN on to the staff, then delete `PIN-COMPTOIR.txt` (it's stored in plain text). |
| 14 | Plan B if there's no network | That morning, export the CSV from `/admin/` and print the list. |
| 15 | Staff briefing | Scan, "Servi", collect 2 CHF in cash or TWINT; the burger is refused if the screen shows "Déjà servi". |
| 16 | After the event | Personal data retention under the nLPD: delete or anonymise the list after a set period, which the privacy page should state. |

## Proposed schedule

- **Wed 25**: Brevo account, DNS (SPF/DKIM), domain decision, legal name.
- **Thu 26**: domain switch, Turnstile, `SITE_URL`, deploy, real test, cleanup.
- **Fri 27**: open reservations and make the announcement.
- **Mon 30**: CSV export, staff briefing.
- **Tue 1 Dec**: opening.
