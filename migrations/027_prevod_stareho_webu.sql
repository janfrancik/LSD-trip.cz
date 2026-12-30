-- 027_prevod_stareho_webu.sql
--
-- Co ze starého webu už je převedené a kde to v novém systému je. Díky tomu
-- jde převod pustit znovu a nic se nezaloží podruhé.
--
-- Zpětná kompatibilita: jen nová tabulka.

CREATE TABLE IF NOT EXISTS prevod_stareho_webu (
  entita ENUM('voucher','termin','rezervace') NOT NULL,
  stare_id INT UNSIGNED NOT NULL,
  nove_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entita, stare_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
