-- 029_heslo_od_spravce.sql
--
-- Správce může účtu zadat heslo ručně. Zná ho pak i někdo jiný než majitel
-- účtu, proto si ho člověk při prvním přihlášení musí změnit.
--
-- Zpětná kompatibilita: nový sloupec s výchozí hodnotou, stará verze o něm neví.

ALTER TABLE uzivatele
  ADD COLUMN IF NOT EXISTS zmenit_heslo TINYINT(1) NOT NULL DEFAULT 0 AFTER heslo_hash;
