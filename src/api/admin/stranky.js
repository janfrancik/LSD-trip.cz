// src/api/admin/stranky.js
//
// Úpravy stránek webu: koncept, zveřejnění a návrat ke starší podobě.
// Právo `obsah` má jen správce.

import express from 'express';
import { z } from 'zod';
import { asyncHandler, chybaNenalezeno } from '../../chyby.js';
import { zvaliduj } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import { zmenAdresu } from '../../adresy-kurzu.js';
import { SEKCE, POLE_STRANKY, ODKAZY, MAX_SEKCI, VESTAVENE_FOTKY } from '../../stranky/registr.js';
import { overStranku, vsechnyStranky } from '../../stranky/katalog.js';
import { nabidkaUdaju } from '../../stranky/udaje.js';
import { fotkyObsahu } from '../../stranky/kontrola.js';
import { nactiSpolecne, seSpolecnymiTexty } from '../../stranky/spolecne.js';
import { upozorneniStranky } from '../../stranky/upozorneni.js';
import { nactiAdresyFotek } from '../../web/sekce.js';
import {
  stavStranky, nactiRozdelany, seznamVerzi,
  ulozKoncept, zahodKoncept, zverejniKoncept, obnovVerzi, PUVODNI_VERZE,
} from '../../stranky/uloziste.js';

const router = express.Router();

const revize = z.number({ error: 'Chybí číslo úpravy. Načti stránku znovu.' }).int().min(0);
const schemaRevize = z.object({ revize });
const schemaAdresa = z.object({
  slug: z.string({ error: 'Napiš novou adresu.' }).trim().min(1, 'Napiš novou adresu.').max(160, 'Adresa je moc dlouhá.'),
});
const schemaKoncept = z.object({ revize, obsah: z.unknown() });

/** Typy sekcí stránky a jejich pole, podle kterých se kreslí formulář. */
async function typySekci(stranka) {
  const spolecne = stranka.kurz ? await nactiSpolecne() : null;
  return Object.fromEntries(stranka.sekce.map((typ) => [typ, spolecne ? seSpolecnymiTexty(typ, spolecne) : SEKCE[typ]]));
}

async function detail(stranka) {
  const { klic } = stranka;
  const obsah = await nactiRozdelany(klic);
  const nahrane = await nactiAdresyFotek([...fotkyObsahu(obsah).keys()]);
  return {
    ...(await stavStranky(klic)),
    obsah,
    upozorneni: await upozorneniStranky(stranka, obsah),
    fotky: Object.fromEntries([...nahrane].map(([id, f]) => [id, f.url])),
  };
}

// GET /api/admin/stranky
router.get('/', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  const data = await Promise.all((await vsechnyStranky()).map(async (s) => ({
    ...(await stavStranky(s.klic)), nazev: s.nazev, adresa: s.adresa ?? null, popis: s.popis, kurz: s.kurz ?? null,
    upozorneni: await upozorneniStranky(s, await nactiRozdelany(s.klic)),
  })));
  res.json({ data });
}));

// GET /api/admin/stranky/:klic - obsah k úpravě a popis polí, podle kterého se kreslí formulář
router.get('/:klic', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  const stranka = await overStranku(req.params.klic);
  const [obsah, udaje, vsechny, typy] = await Promise.all([
    detail(stranka), nabidkaUdaju(stranka), vsechnyStranky(), typySekci(stranka),
  ]);
  const kurzy = vsechny.filter((s) => s.kurz?.aktivni).map((s) => [s.adresa, s.nazev]);
  res.json({
    ...obsah,
    kurz: stranka.kurz ?? null,
    nazev: stranka.nazev,
    adresa: stranka.adresa ?? null,
    pevna: Boolean(stranka.pevna),
    nahledy: stranka.nahledy,
    typy,
    pole_stranky: stranka.pole_stranky ?? POLE_STRANKY,
    max_sekci: MAX_SEKCI,
    odkazy: { ...ODKAZY, ...Object.fromEntries(kurzy) },
    udaje,
    vestavene_fotky: Object.fromEntries(Object.entries(VESTAVENE_FOTKY).map(([jmeno, f]) => [jmeno, f.url])),
  });
}));

// PUT /api/admin/stranky/:klic/koncept - ukládá se samo při psaní, proto bez auditu
router.put('/:klic/koncept', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const stranka = await overStranku(req.params.klic);
  const vstup = zvaliduj(schemaKoncept, req.body ?? {});
  await ulozKoncept({ klic: stranka.klic, ...vstup, uzivatelId: req.uzivatel.id });
  res.json({
    ...(await stavStranky(stranka.klic)),
    upozorneni: await upozorneniStranky(stranka, await nactiRozdelany(stranka.klic)),
  });
}));

// DELETE by nesl tělo, proto POST: revize musí přijít i sem.
router.post('/:klic/koncept/zahodit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const stranka = await overStranku(req.params.klic);
  const { klic, nazev } = stranka;
  await zahodKoncept({ klic, ...zvaliduj(schemaRevize, req.body ?? {}) });
  await zapisAudit({ req, akce: 'stranka_zahozeni', entita: 'stranka', entitaId: klic, popis: nazev });
  res.json(await detail(stranka));
}));

router.post('/:klic/zverejnit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const stranka = await overStranku(req.params.klic);
  const { klic, nazev } = stranka;
  const { verze: pred } = await stavStranky(klic);
  const verze = await zverejniKoncept({
    klic, ...zvaliduj(schemaRevize, req.body ?? {}), uzivatelId: req.uzivatel.id,
  });
  await zapisAudit({
    req, akce: 'stranka_zverejneni', entita: 'stranka', entitaId: klic,
    popis: `${nazev}, verze ${verze}`, pred: { verze: pred }, po: { verze },
  });
  res.json(await detail(stranka));
}));

router.get('/:klic/verze', vyzaduje('obsah'), asyncHandler(async (req, res) => {
  res.json({ data: await seznamVerzi((await overStranku(req.params.klic)).klic) });
}));

router.post('/:klic/verze/:cislo(\\d{1,9})/obnovit', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const stranka = await overStranku(req.params.klic);
  const { klic, nazev } = stranka;
  const cislo = Number(req.params.cislo);
  await obnovVerzi({ klic, cislo, ...zvaliduj(schemaRevize, req.body ?? {}), uzivatelId: req.uzivatel.id });
  await zapisAudit({
    req, akce: 'stranka_navrat', entita: 'stranka', entitaId: klic,
    popis: `${nazev}, ${cislo === PUVODNI_VERZE ? 'původní podoba' : `verze ${cislo}`}`,
  });
  res.json(await detail(stranka));
}));

// POST /api/admin/stranky/kurz-12/adresa - stará adresa dál funguje a přesměruje
router.post('/:klic/adresa', vyzaduje('obsah', 'menit'), asyncHandler(async (req, res) => {
  const { kurz, nazev } = await overStranku(req.params.klic);
  if (!kurz) throw chybaNenalezeno('Adresa téhle stránky se měnit nedá.');
  const { slug } = zvaliduj(schemaAdresa, req.body ?? {});
  const { stara, nova } = await zmenAdresu({ id: kurz.id, adresa: slug, uzivatelId: req.uzivatel.id });
  if (stara !== nova) {
    await zapisAudit({
      req, akce: 'zmena', entita: 'produkt', entitaId: kurz.id,
      popis: `${nazev}, adresa na webu`, pred: { slug: stara }, po: { slug: nova },
    });
  }
  res.json({ slug: nova, adresa: `/kurz/${nova}` });
}));

export default router;
