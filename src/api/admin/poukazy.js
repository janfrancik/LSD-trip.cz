// src/api/admin/poukazy.js
//
// Dárkové poukazy v administraci: ruční prodej, zaplacení, uplatnění,
// prodloužení a storno. Pravidla drží src/poukazy.js, tady je jen vstup,
// oprávnění, audit a e-mail.

import express from 'express';
import { z } from 'zod';
import pool from '../../db.js';
import { asyncHandler, chybaNenalezeno, chybaKonflikt } from '../../chyby.js';
import { zvaliduj, schemaSeznam, schemaEmail, schemaJmeno, schemaTelefon } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import { isoDatum } from '../../cas.js';
import {
  ZPUSOBY_PLATBY, STAVY_POUKAZU, MAX_OSOB, nactiNabidkuPoukazu, zalozPoukaz, oznacZaplaceny,
  uplatniRucne, vratRucne, prodluz, stornuj, nactiPoukaz, posliOPoukazu, prectiKod,
  formatujKod, jeProsly, odkazNaPoukaz,
} from '../../poukazy.js';

const router = express.Router();

const volitelnyText = (max, zprava) =>
  z.string().trim().max(max, zprava).nullish().transform((v) => v || null);

const schemaZpusob = z.enum(ZPUSOBY_PLATBY, { error: 'Vyber, jak bylo zaplaceno.' });

const schemaProdej = z.object({
  klic: z.uuid('Obnov stránku a zkus to znovu.'),
  slug: z.string({ error: 'Vyber, na co poukaz je.' }).trim().min(1, 'Vyber, na co poukaz je.').max(160),
  pocet_osob: z.coerce.number({ error: 'Zadej počet osob.' }).int('Zadej počet osob.')
    .min(1, 'Aspoň jedna osoba.').max(MAX_OSOB, `Nejvýš ${MAX_OSOB} osob na jeden poukaz.`).default(1),
  jmeno: schemaJmeno,
  // Kdo platí na letišti hotově, e-mail dávat nemusí - poukaz dostane vytištěný.
  email: schemaEmail.or(z.literal('')).nullish().transform((v) => v || null),
  telefon: schemaTelefon,
  pro_koho: volitelnyText(120, 'Jméno na poukazu je příliš dlouhé.'),
  vzkaz: volitelnyText(300, 'Vzkaz může mít nejvýš 300 znaků.'),
  zpusob_platby: schemaZpusob.or(z.literal('')).nullish().transform((v) => v || null),
  poslat_email: z.coerce.boolean().default(false),
});

function prosit(poukaz) {
  const { verejny_token, klic_odeslani, ...zbytek } = poukaz;
  return {
    ...zbytek,
    kod: formatujKod(poukaz.kod),
    prosly: jeProsly(poukaz),
    odkaz: odkazNaPoukaz(poukaz),
  };
}

async function detail(id) {
  const poukaz = await nactiPoukaz(id);
  if (!poukaz) throw chybaNenalezeno('Poukaz nenalezen.');
  const [pohyby] = await pool.query(
    `SELECT h.id, h.typ, h.castka_hal, h.zpusob_platby, h.poznamka, h.created_at,
            u.jmeno AS uzivatel_jmeno, r.kod AS rezervace_kod
       FROM poukaz_pohyby h
       LEFT JOIN uzivatele u ON u.id = h.uzivatel_id
       LEFT JOIN rezervace r ON r.id = h.rezervace_id
      WHERE h.poukaz_id = ? ORDER BY h.id`,
    [id]
  );
  return { ...prosit(poukaz), pohyby };
}

function vysledekEmailu(vysledek) {
  if (!vysledek) return 'neodesel';
  if (vysledek.doSchranky) return 've_schrance';
  return vysledek.odeslano ? 'odeslan' : 'neodesel';
}

async function odpovez(res, req, id, { popis, email = null, kod = 200 }) {
  const data = await detail(id);
  await zapisAudit({
    req, akce: kod === 201 ? 'vytvoreni' : 'zmena', entita: 'poukaz', entitaId: id,
    popis: `${data.cislo} — ${popis}`,
    po: { stav: data.stav, platnost_do: data.platnost_do },
  });
  res.status(kod).json({ ...data, email });
}

// GET /api/admin/poukazy?stav=&q=
router.get(
  '/',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    const { strana, na_strane, q } = zvaliduj(schemaSeznam, req.query);
    const dnes = isoDatum(new Date());
    const kde = ['1 = 1'];
    const params = [];

    if (req.query.stav === 'prosly') {
      kde.push("v.stav = 'zaplaceny' AND v.platnost_do < ?");
      params.push(dnes);
    } else if (req.query.stav === 'zaplaceny') {
      kde.push("v.stav = 'zaplaceny' AND v.platnost_do >= ?");
      params.push(dnes);
    } else if (STAVY_POUKAZU.includes(req.query.stav)) {
      kde.push('v.stav = ?');
      params.push(req.query.stav);
    }
    if (q) {
      kde.push(`(v.cislo LIKE ? OR v.kod = ? OR v.pro_koho LIKE ?
                 OR z.jmeno LIKE ? OR z.email LIKE ? OR z.telefon LIKE ?)`);
      params.push(`%${q}%`, prectiKod(q), `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }

    const spojeni = `FROM poukazy v JOIN zakaznici z ON z.id = v.zakaznik_id
                     WHERE ${kde.join(' AND ')}`;
    const [[{ celkem }]] = await pool.query(`SELECT COUNT(*) AS celkem ${spojeni}`, params);
    const [rows] = await pool.query(
      `SELECT v.id, v.cislo, v.kod, v.stav, v.nazev_snapshot, v.pocet_osob, v.cena_hal,
              v.prodavajici, v.pro_koho, v.platnost_do, v.zdroj, v.created_at,
              z.jmeno AS zakaznik_jmeno, z.email AS zakaznik_email
         ${spojeni}
        ORDER BY v.id DESC LIMIT ? OFFSET ?`,
      [...params, na_strane, (strana - 1) * na_strane]
    );
    res.json({
      data: rows.map((v) => ({ ...v, kod: formatujKod(v.kod), prosly: jeProsly(v) })),
      celkem, strana, na_strane,
    });
  })
);

// GET /api/admin/poukazy/nabidka - na co se dá poukaz prodat
router.get(
  '/nabidka',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    res.json({ data: await nactiNabidkuPoukazu() });
  })
);

router.get(
  '/:id(\\d+)',
  vyzaduje('poukazy'),
  asyncHandler(async (req, res) => {
    res.json(await detail(Number(req.params.id)));
  })
);

// POST /api/admin/poukazy - ruční prodej
router.post(
  '/',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const vstup = zvaliduj(schemaProdej, req.body ?? {});
    const { id, novy } = await zalozPoukaz({
      klic: vstup.klic,
      slug: vstup.slug,
      pocetOsob: vstup.pocet_osob,
      kontakt: { jmeno: vstup.jmeno, email: vstup.email, telefon: vstup.telefon },
      proKoho: vstup.pro_koho,
      vzkaz: vstup.vzkaz,
      zdroj: 'admin',
      zpusobPlatby: vstup.zpusob_platby,
      uzivatelId: req.uzivatel.id,
    });
    if (!novy) return res.json({ ...(await detail(id)), email: null });

    const email = vstup.poslat_email && vstup.email
      ? vysledekEmailu(await posliOPoukazu(
          vstup.zpusob_platby ? 'poukaz_vystaven' : 'poukaz_objednan', await nactiPoukaz(id)))
      : null;
    return odpovez(res, req, id, { popis: 'prodej', email, kod: 201 });
  })
);

router.post(
  '/:id(\\d+)/zaplaceno',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const vstup = zvaliduj(
      z.object({ zpusob_platby: schemaZpusob, poslat_email: z.coerce.boolean().default(false) }),
      req.body ?? {}
    );
    await oznacZaplaceny(id, { zpusobPlatby: vstup.zpusob_platby, uzivatelId: req.uzivatel.id });
    const poukaz = await nactiPoukaz(id);
    const email = vstup.poslat_email && poukaz.zakaznik_email
      ? vysledekEmailu(await posliOPoukazu('poukaz_vystaven', poukaz))
      : null;
    return odpovez(res, req, id, { popis: 'zaplaceno', email });
  })
);

// POST /api/admin/poukazy/:id/poslat - poukaz znovu e-mailem
router.post(
  '/:id(\\d+)/poslat',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const poukaz = await nactiPoukaz(id);
    if (!poukaz) throw chybaNenalezeno('Poukaz nenalezen.');
    if (!poukaz.zakaznik_email) throw chybaKonflikt('Kupující nemá e-mail. Poukaz mu vytiskni.');
    if (!['objednany', 'zaplaceny'].includes(poukaz.stav)) {
      throw chybaKonflikt('Uplatněný ani stornovaný poukaz se neposílá.');
    }
    const email = vysledekEmailu(await posliOPoukazu(
      poukaz.stav === 'zaplaceny' ? 'poukaz_vystaven' : 'poukaz_objednan', poukaz));
    return odpovez(res, req, id, { popis: 'e-mail kupujícímu', email });
  })
);

router.post(
  '/:id(\\d+)/uplatnit',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const vstup = zvaliduj(
      z.object({ poznamka: volitelnyText(500, 'Poznámka je příliš dlouhá.') }), req.body ?? {}
    );
    await uplatniRucne(id, { poznamka: vstup.poznamka, uzivatelId: req.uzivatel.id });
    return odpovez(res, req, id, { popis: 'uplatnění' });
  })
);

router.post(
  '/:id(\\d+)/vratit',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await vratRucne(id, { uzivatelId: req.uzivatel.id });
    return odpovez(res, req, id, { popis: 'vrácení uplatnění' });
  })
);

router.post(
  '/:id(\\d+)/prodlouzit',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const vstup = zvaliduj(
      z.object({
        platnost_do: z.iso.date('Vyber datum.').refine((v) => v < '2100-01-01', 'Datum je příliš daleko.'),
      }),
      req.body ?? {}
    );
    await prodluz(id, { platnostDo: vstup.platnost_do, uzivatelId: req.uzivatel.id });
    return odpovez(res, req, id, { popis: 'prodloužení' });
  })
);

router.post(
  '/:id(\\d+)/storno',
  vyzaduje('poukazy', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const vstup = zvaliduj(
      z.object({
        duvod: z.string({ error: 'Napiš důvod storna.' }).trim()
          .min(3, 'Napiš důvod storna.').max(500, 'Důvod je příliš dlouhý.'),
      }),
      req.body ?? {}
    );
    await stornuj(id, { duvod: vstup.duvod, uzivatelId: req.uzivatel.id });
    return odpovez(res, req, id, { popis: 'storno' });
  })
);

export default router;
