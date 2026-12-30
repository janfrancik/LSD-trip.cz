// src/api/admin/vouchery.js
//
// Vouchery od jiných prodejců v administraci. Pravidla drží src/vouchery.js.
// Kód voucheru se do auditu nepíše: kdo ho zná, může ho uplatnit.

import express from 'express';
import { z } from 'zod';
import pool from '../../db.js';
import { asyncHandler } from '../../chyby.js';
import { zvaliduj, schemaSeznam, schemaEmail, schemaTelefon } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import { isoDatum } from '../../cas.js';
import { PRODAVAJICI } from '../../prodavajici.js';
import { prectiKod } from '../../poukazy.js';
import {
  STAVY_VOUCHERU, jeProslyVoucher, nactiProdejce, zalozProdejce, nactiSluzby, importujVouchery,
  nactiImporty, opravSluzbuImportu, upravVoucher, uplatniVoucher, vratVoucher, stornujVoucher,
  nactiVoucher,
} from '../../vouchery.js';

const router = express.Router();

const volitelnyText = (max, zprava) =>
  z.string().trim().max(max, zprava).nullish().transform((v) => v || null);
const volitelnyEmail = schemaEmail.or(z.literal('')).nullish().transform((v) => v || null);
const schemaId = (zprava) => z.coerce.number({ error: zprava }).int(zprava).min(1, zprava);
const volitelneDatum = z.iso.date('Vyber datum.')
  .refine((v) => v >= '2000-01-01' && v < '2100-01-01', 'Zkontroluj rok.')
  .or(z.literal('')).nullish().transform((v) => v || null);

const schemaImport = z.object({
  prodejce_id: schemaId('Vyber, kdo vouchery prodává.'),
  produkt_id: schemaId('Vyber, na co vouchery jsou.'),
  platnost_do: volitelneDatum.refine(
    (v) => !v || v >= isoDatum(new Date()), 'Tohle datum už minulo. Zkontroluj rok.'),
  nazev_souboru: z.string({ error: 'Vyber soubor.' }).trim().min(1, 'Vyber soubor.')
    .transform((v) => v.slice(0, 200)),
  obsah: z.string({ error: 'Vyber soubor.' }).min(1, 'Soubor je prázdný.'),
  nahled: z.boolean().default(false),
});

const schemaUprava = z.object({
  jmeno: volitelnyText(160, 'Jméno je příliš dlouhé.'),
  email: volitelnyEmail,
  telefon: schemaTelefon,
  poznamka: volitelnyText(500, 'Poznámka může mít nejvýš 500 znaků.'),
  platnost_do: volitelneDatum,
});

// GET /api/admin/vouchery?stav=&prodejce=&q=
router.get(
  '/',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    const { strana, na_strane, q } = zvaliduj(schemaSeznam, req.query);
    const { stav } = req.query;
    const prodejceId = Number(req.query.prodejce);
    const kde = ['1 = 1'];
    const params = [];

    if (stav === 'prosly' || stav === 'neuplatneny') {
      kde.push(stav === 'prosly'
        ? "v.stav = 'neuplatneny' AND v.platnost_do < ?"
        : "v.stav = 'neuplatneny' AND (v.platnost_do IS NULL OR v.platnost_do >= ?)");
      params.push(isoDatum(new Date()));
    } else if (STAVY_VOUCHERU.includes(stav)) {
      kde.push('v.stav = ?');
      params.push(stav);
    }
    if (Number.isInteger(prodejceId) && prodejceId > 0) {
      kde.push('v.prodejce_id = ?');
      params.push(prodejceId);
    }
    if (q) {
      const kod = prectiKod(q);
      const podle = ['v.jmeno LIKE ?', 'v.email LIKE ?', 'v.telefon LIKE ?', 'v.nazev_snapshot LIKE ?'];
      params.push(...podle.map(() => `%${q}%`));
      if (kod) {
        podle.push('v.kod LIKE ?');
        params.push(`${kod}%`);
      }
      kde.push(`(${podle.join(' OR ')})`);
    }

    const zdroj = `FROM vouchery v JOIN voucher_prodejci d ON d.id = v.prodejce_id
                   WHERE ${kde.join(' AND ')}`;
    const [[{ celkem }]] = await pool.query(`SELECT COUNT(*) AS celkem ${zdroj}`, params);
    const [rows] = await pool.query(
      `SELECT v.id, v.kod, v.stav, v.nazev_snapshot, v.platnost_do, v.jmeno, v.telefon,
              v.uplatneno_at, d.nazev AS prodejce
         ${zdroj} ORDER BY v.id DESC LIMIT ? OFFSET ?`,
      [...params, na_strane, (strana - 1) * na_strane]
    );
    res.json({
      data: rows.map((v) => ({ ...v, prosly: jeProslyVoucher(v) })), celkem, strana, na_strane,
    });
  })
);

// GET /api/admin/vouchery/moznosti - prodejci, služby a poslední importy
router.get(
  '/moznosti',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    const [prodejci, sluzby, importy] = await Promise.all([
      nactiProdejce(), nactiSluzby(), nactiImporty(),
    ]);
    res.json({ prodejci, sluzby, importy });
  })
);

router.post(
  '/prodejci',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const vstup = zvaliduj(
      z.object({
        nazev: z.string({ error: 'Napiš název prodejce.' }).trim()
          .min(2, 'Napiš název prodejce.').max(120, 'Název je příliš dlouhý.'),
        prodavajici: z.enum(Object.keys(PRODAVAJICI), { error: 'Vyber, za koho prodává.' }),
        email: volitelnyEmail,
        telefon: schemaTelefon,
      }),
      req.body ?? {}
    );
    const id = await zalozProdejce(vstup);
    await zapisAudit({
      req, akce: 'vytvoreni', entita: 'voucher_prodejce', entitaId: id,
      popis: `prodejce voucherů ${vstup.nazev}`,
    });
    res.status(201).json({ id });
  })
);

// POST /api/admin/vouchery/import - s `nahled: true` jen spočítá výsledek
router.post(
  '/import',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const vstup = zvaliduj(schemaImport, req.body ?? {});
    const vysledek = await importujVouchery({
      prodejceId: vstup.prodejce_id,
      produktId: vstup.produkt_id,
      platnostDo: vstup.platnost_do,
      nazevSouboru: vstup.nazev_souboru,
      obsah: vstup.obsah,
      nahled: vstup.nahled,
      uzivatelId: req.uzivatel.id,
    });
    if (!vysledek.import_id) return res.json(vysledek);
    await zapisAudit({
      req, akce: 'vytvoreni', entita: 'voucher_import', entitaId: vysledek.import_id,
      popis: `import voucherů ${vysledek.prodejce} — ${vysledek.sluzba}, nových ${vysledek.novych}`,
    });
    return res.status(201).json(vysledek);
  })
);

router.patch(
  '/importy/:id(\\d+)',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const vstup = zvaliduj(
      z.object({ produkt_id: schemaId('Vyber, na co vouchery jsou.') }), req.body ?? {}
    );
    const vysledek = await opravSluzbuImportu(id, {
      produktId: vstup.produkt_id, uzivatelId: req.uzivatel.id,
    });
    await zapisAudit({
      req, akce: 'zmena', entita: 'voucher_import', entitaId: id,
      popis: `oprava služby na ${vysledek.sluzba}, voucherů ${vysledek.zmeneno}`,
    });
    res.json(vysledek);
  })
);

router.get(
  '/:id(\\d+)',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    res.json(await nactiVoucher(Number(req.params.id)));
  })
);

async function odpovez(req, res, id, popis) {
  const voucher = await nactiVoucher(id);
  await zapisAudit({
    req, akce: 'zmena', entita: 'voucher', entitaId: id,
    popis: `voucher ${voucher.prodejce} — ${popis}`, po: { stav: voucher.stav },
  });
  res.json(voucher);
}

router.patch(
  '/:id(\\d+)',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await upravVoucher(id, zvaliduj(schemaUprava, req.body ?? {}), { uzivatelId: req.uzivatel.id });
    await odpovez(req, res, id, 'úprava');
  })
);

router.post(
  '/:id(\\d+)/uplatnit',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { poznamka } = zvaliduj(
      z.object({ poznamka: volitelnyText(500, 'Poznámka může mít nejvýš 500 znaků.') }), req.body ?? {}
    );
    await uplatniVoucher(id, { poznamka, uzivatelId: req.uzivatel.id });
    await odpovez(req, res, id, 'uplatnění');
  })
);

router.post(
  '/:id(\\d+)/vratit',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await vratVoucher(id, { uzivatelId: req.uzivatel.id });
    await odpovez(req, res, id, 'vrácení uplatnění');
  })
);

router.post(
  '/:id(\\d+)/storno',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { duvod } = zvaliduj(
      z.object({
        duvod: z.string({ error: 'Napiš důvod storna.' }).trim()
          .min(3, 'Napiš důvod storna.').max(500, 'Důvod je příliš dlouhý.'),
      }),
      req.body ?? {}
    );
    await stornujVoucher(id, { duvod, uzivatelId: req.uzivatel.id });
    await odpovez(req, res, id, 'storno');
  })
);

export default router;
