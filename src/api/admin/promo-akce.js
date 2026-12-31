// src/api/admin/promo-akce.js
//
// Vypsání cenových akcí. Pravidla drží src/promo-akce.js.

import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../chyby.js';
import { zvaliduj } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import {
  nactiAkce, nactiJednuAkci, nactiPolozkyProAkci, vypisAkci, upravAkci, ukonciAkci, smazAkci,
} from '../../promo-akce.js';

const router = express.Router();

const volitelnyText = (max, zprava) =>
  z.string().trim().max(max, zprava).nullish().transform((v) => v || null);
const schemaDen = (zprava) => z.iso.date(zprava)
  .refine((v) => v >= '2000-01-01' && v < '2100-01-01', 'Zkontroluj rok.');

const schemaAkce = z.object({
  nazev: z.string({ error: 'Napiš název akce.' }).trim()
    .min(2, 'Napiš název akce.').max(80, 'Název může mít nejvýš 80 znaků.'),
  text_web: volitelnyText(200, 'Text může mít nejvýš 200 znaků.'),
  darek: volitelnyText(120, 'Dárek popiš nejvýš 120 znaky.'),
  plati_od: schemaDen('Vyber, kdy akce začíná.'),
  plati_do: schemaDen('Vyber, kdy akce končí.'),
  polozky: z.array(z.object({
    produkt_id: z.coerce.number().int().min(1),
    cena_hal: z.number({ error: 'Cena musí být číslo.' }).int('Cena musí být v celých korunách.')
      .min(100, 'Cena musí být aspoň 1 Kč.').max(100_000_000, 'Cena je příliš vysoká.').nullable(),
  })).max(100)
    .refine((p) => new Set(p.map((x) => x.produkt_id)).size === p.length, 'Položka je v seznamu dvakrát.'),
});

const cislo = (req) => Number(req.params.id) || 0;
const proAudit = ({ nazev, text_web, darek, plati_od, plati_do, polozky }) => ({
  nazev, text_web, darek, plati_od, plati_do,
  polozky: polozky.map(({ produkt_id, cena_hal }) => ({ produkt_id, cena_hal })),
});

router.get('/', vyzaduje('produkty'), asyncHandler(async (req, res) => {
  const [akce, nabidka] = await Promise.all([nactiAkce(), nactiPolozkyProAkci()]);
  res.json({ data: akce, nabidka });
}));

router.post('/', vyzaduje('produkty', 'menit'), asyncHandler(async (req, res) => {
  const id = await vypisAkci(zvaliduj(schemaAkce, req.body ?? {}), req.uzivatel.id);
  const akce = await nactiJednuAkci(id);
  await zapisAudit({
    req, akce: 'vytvoreni', entita: 'promo_akce', entitaId: id, popis: akce.nazev, po: proAudit(akce),
  });
  res.status(201).json(akce);
}));

router.patch('/:id', vyzaduje('produkty', 'menit'), asyncHandler(async (req, res) => {
  const vstup = zvaliduj(schemaAkce, req.body ?? {});
  const pred = await nactiJednuAkci(cislo(req));
  await upravAkci(pred.id, vstup);
  const po = await nactiJednuAkci(pred.id);
  await zapisAudit({
    req, akce: 'zmena', entita: 'promo_akce', entitaId: pred.id, popis: po.nazev,
    pred: proAudit(pred), po: proAudit(po),
  });
  res.json(po);
}));

router.post('/:id/ukoncit', vyzaduje('produkty', 'menit'), asyncHandler(async (req, res) => {
  await ukonciAkci(cislo(req));
  const akce = await nactiJednuAkci(cislo(req));
  await zapisAudit({ req, akce: 'promo_akce_ukonceni', entita: 'promo_akce', entitaId: akce.id, popis: akce.nazev });
  res.json(akce);
}));

router.delete('/:id', vyzaduje('produkty', 'menit'), asyncHandler(async (req, res) => {
  const akce = await nactiJednuAkci(cislo(req));
  await smazAkci(akce.id);
  await zapisAudit({ req, akce: 'smazani', entita: 'promo_akce', entitaId: akce.id, popis: akce.nazev });
  res.json({ ok: true });
}));

export default router;
