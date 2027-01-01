-- 031_adresy_kurzu.sql
--
-- Dřívější adresy produktů. Když správce změní adresu kurzu, stará z odkazů
-- a vyhledávačů dál funguje a přesměruje na novou.
--
-- Zpětná kompatibilita: nová tabulka, starší verze aplikace ji nepotřebuje.

CREATE TABLE IF NOT EXISTS produkty_adresy (
  slug VARCHAR(160) NOT NULL,
  produkt_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (slug),
  KEY idx_produkty_adresy_produkt (produkt_id),
  CONSTRAINT fk_produkty_adresy_produkt FOREIGN KEY (produkt_id)
    REFERENCES produkty (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
