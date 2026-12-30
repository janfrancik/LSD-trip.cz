-- 026_kurzy_dph_21.sql
--
-- Kurzy mají 21 % DPH stejně jako tandemy. Rozhodl Jan 30. 12. 2026.
-- Ceny jsou konečné a nemění se. Přihlášky a poukazy mají vlastní kopii
-- sazby z chvíle prodeje, ta zůstává.

UPDATE produkty
   SET dph_sazba_id = (SELECT id FROM dph_sazby WHERE kod = 'zakladni21')
 WHERE dph_sazba_id = (SELECT id FROM dph_sazby WHERE kod = 'snizena12');
