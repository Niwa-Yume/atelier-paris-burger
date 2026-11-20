-- Réservations des burgers à 2 CHF (ouverture Genève)
CREATE TABLE reservations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT    NOT NULL UNIQUE,            -- code du QR, ex. K7M2Q9XP
  prenom        TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,            -- en minuscules
  tel           TEXT    NOT NULL UNIQUE,            -- normalisé, ex. +41791234567
  creneau       TEXT    NOT NULL,                   -- ex. 11h30
  lang          TEXT    NOT NULL DEFAULT 'fr',      -- fr | en | es
  accord_at     TEXT    NOT NULL,                   -- horodatage de la case « J'accepte »
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  servi_at      TEXT,                               -- NULL = réservé, sinon servi
  email_statut  TEXT    NOT NULL DEFAULT 'en_attente', -- en_attente | envoye | erreur | desactive
  email_erreur  TEXT,
  contact_statut TEXT   NOT NULL DEFAULT 'en_attente'  -- ajout à la liste Brevo
);

CREATE INDEX idx_reservations_creneau ON reservations (creneau);

-- Tentatives de PIN ratées sur le back-office (anti force brute)
CREATE TABLE echecs_pin (
  ip TEXT    NOT NULL,
  at INTEGER NOT NULL  -- epoch ms
);
CREATE INDEX idx_echecs_pin ON echecs_pin (ip, at);
