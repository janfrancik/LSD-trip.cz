-- 018_akceptace_testeri_vybrani.sql
--
-- "Kdo verzi testuje" se dosud poznávalo jen podle toho, jestli v tabulce
-- akceptace_testeri nějaký řádek je. Odebrání posledního testera se tím samo
-- zrušilo: tabulka zůstala prázdná, platil zase výchozí výběr ("testují
-- všichni, kdo na to mají právo") a odebraný člověk byl v seznamu zpátky,
-- a s ním i všichni ostatní. Prázdný výběr proto musí být uložený fakt,
-- ne jen nepřítomnost řádků.

ALTER TABLE akceptace_verze
  ADD COLUMN IF NOT EXISTS testeri_vybrani TINYINT(1) NOT NULL DEFAULT 0;

-- Verze, které už někoho vybraného mají, si výběr ponechají. Bez toho by se
-- po nasazení tvářily jako nevybrané a čekalo by se zase na všechny.
UPDATE akceptace_verze v
   SET testeri_vybrani = 1
 WHERE EXISTS (SELECT 1 FROM akceptace_testeri t WHERE t.verze_id = v.id);
