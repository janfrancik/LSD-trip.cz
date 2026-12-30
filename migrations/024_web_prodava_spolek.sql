-- 024_web_prodava_spolek.sql
--
-- Všechno na webu prodává spolek, Helitour s.r.o. prodává jen přes Slevomat.
-- Rozhodl Jan 30. 12. 2026.
--
-- Mění se jen nabídka. Přihlášky a poukazy mají vlastní kopii prodávajícího,
-- takže rozběhnutá platba zůstává na účtu, na který ji zákazník dostal.
-- Sazba DPH se nemění, u tandemu pod spolkem ještě není rozhodnutá.

UPDATE produkty SET prodavajici = 'spolek' WHERE prodavajici = 'helitour';
