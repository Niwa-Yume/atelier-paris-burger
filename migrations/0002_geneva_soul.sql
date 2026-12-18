-- Case facultative : inscription à la newsletter Geneva Soul (partenaire de l'ouverture)
ALTER TABLE reservations ADD COLUMN geneva_soul_at TEXT; -- NULL = pas d'accord, sinon horodatage de la case
