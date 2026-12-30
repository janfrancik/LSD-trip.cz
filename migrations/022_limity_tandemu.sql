-- 022_limity_tandemu.sql
--
-- Limity tandemu podle lsd-trip.cz, rozhodl Jan 30. 12. 2026: od 8 let
-- a do 110 kg. Mění se jen původní hodnoty z migrací 019 a 021.

UPDATE produkty SET min_vek = 8
 WHERE typ = 'tandem' AND min_vek = 15;
UPDATE produkty SET max_vaha_kg = 110
 WHERE typ = 'tandem' AND max_vaha_kg = 95;
