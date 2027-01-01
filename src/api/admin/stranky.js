// src/api/admin/stranky.js
//
// Úpravy stránek webu: koncept, zveřejnění a návrat ke starší podobě.
// Právo `obsah` má jen správce.

import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../chyby.js';
import { zvaliduj } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import { SEKCE, STRANKY, POLE_STRANKY, ODKAZY, MAX_SEKCI, VESTAVENE_FOTKY } from '../../stranky/registr.js';
import { UDAJE, nactiUdaje } from '../../stranky/udaje.js';
import { fotkyObsahu } from '../../stranky/kontrola.js';
import { nactiAdresyFotek } from '../../web/sekce.js';
import {
  overKlic, stavStranky, nactiRozdelany, seznamVerzi,
  ulozKoncept, zahodKoncept, zverejniKoncept, obnovVerzi, PUVODNI_VERZE,
} from '../../stranky/uloziste.js';

const router = express.Router();

const revize = z.number({ error: 'Chybí číslo úpravy. Načti stránku znovu.' }).int().min(0);
const schemaRevize = z.object({ revize });
const schemaKoncept = z.object({ revize, obsah: z.unknown() });

const nazev = (klic) => STRANKY[klic].nazev;

async function detail(klic) {
  const obsah = await nactiRozdelany(klic);
  const nahrane = await nactiAdresyFotek([...fotkyObsahu(obsah).keys()]);
  return {
    ...(await stavStranky(klic)),
    obsah,
    fotky: Object.fromEntries([...nahrane].map(([id, f]) => [id, f.url])),
  };
}

// GET /api/admin/stranky
router.get('/', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  const data = await Promise.all(Object.entries(STRANKY).map(async ([klic, s]) => ({
    ...(await stavStranky(klic)), nazev: s.nazev, adresa: s.adresa, popis: s.popis,
  })));
  res.json({ data });
}));

// GET /api/admin/stranky/:klic - obsah k úpravě a popis polí, podle kterého se kreslí formulář
router.get('/:klic', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  const klic = overKlic(req.params.klic);
  const stranka = STRANKY[klic];
  const hodnotyUdaju = await nactiUdaje();
  res.json({
    ...(await detail(klic)),
    nazev: stranka.nazev,
    adresa: stranka.adresa,
    pevna: Boolean(stranka.pevna),
    nahledy: stranka.nahledy,
    typy: Object.fromEntries(stranka.sekce.map((typ) => [typ, SEKCE[typ]])),
    pole_stranky: POLE_STRANKY,
    max_sekci: MAX_SEKCI,
    odkazy: ODKAZY,
    udaje: Object.entries(UDAJE).map(([jmeno, u]) => ({ jmeno, popisek: u.popisek, hodnota: hodnotyUdaju[jmeno] })),
    vestavene_fotky: Object.fromEntries(Object.entries(VESTAVENE_FOTKY).map(([jmeno, f]) => [jmeno, f.url])),
  });
}));

// PUT /api/admin/stranky/:klic/koncept - ukládá se samo při psaní, proto bez auditu
router.put('/:klic/koncept', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const klic = overKlic(req.params.klic);
  const vstup = zvaliduj(schemaKoncept, req.body ?? {});
  await ulozKoncept({ klic, ...vstup, uzivatelId: req.uzivatel.id });
  res.json(await stavStranky(klic));
}));

// DELETE by nesl tělo, proto POST: revize musí přijít i sem.
router.post('/:klic/koncept/zahodit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const klic = overKlic(req.params.klic);
  await zahodKoncept({ klic, ...zvaliduj(schemaRevize, req.body ?? {}) });
  await zapisAudit({ req, akce: 'stranka_zahozeni', entita: 'stranka', entitaId: klic, popis: nazev(klic) });
  res.json(await detail(klic));
}));

router.post('/:klic/zverejnit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const klic = overKlic(req.params.klic);
  const { verze: pred } = await stavStranky(klic);
  const verze = await zverejniKoncept({
    klic, ...zvaliduj(schemaRevize, req.body ?? {}), uzivatelId: req.uzivatel.id,
  });
  await zapisAudit({
    req, akce: 'stranka_zverejneni', entita: 'stranka', entitaId: klic,
    popis: `${nazev(klic)}, verze ${verze}`, pred: { verze: pred }, po: { verze },
  });
  res.json(await detail(klic));
}));

router.get('/:klic/verze', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  res.json({ data: await seznamVerzi(overKlic(req.params.klic)) });
}));

router.post('/:klic/verze/:cislo(\\d{1,9})/obnovit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const klic = overKlic(req.params.klic);
  const cislo = Number(req.params.cislo);
  await obnovVerzi({ klic, cislo, ...zvaliduj(schemaRevize, req.body ?? {}), uzivatelId: req.uzivatel.id });
  await zapisAudit({
    req, akce: 'stranka_navrat', entita: 'stranka', entitaId: klic,
    popis: `${nazev(klic)}, ${cislo === PUVODNI_VERZE ? 'původní podoba' : `verze ${cislo}`}`,
  });
  res.json(await detail(klic));
}));

export default router;
