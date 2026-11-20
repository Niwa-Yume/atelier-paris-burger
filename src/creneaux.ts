// Créneaux de retrait : clé "11h30" → créneau d'une heure.
export function listeCreneaux(conf: string): string[] {
  return conf.split(',').map((s) => s.trim()).filter((s) => /^\d{1,2}h\d{2}$/.test(s));
}

export function libelleCreneau(cle: string, lang: string): string {
  const m = /^(\d{1,2})h(\d{2})$/.exec(cle);
  if (!m) return cle;
  const h = Number(m[1]), mn = m[2];
  return lang === 'fr' ? `${h} h ${mn} – ${h + 1} h ${mn}` : `${h}:${mn} – ${h + 1}:${mn}`;
}
