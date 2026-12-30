// src/api/admin/galerie.js
//
// Fotogalerie webu. Samotné nahrání souboru jde přes /api/admin/soubory,
// tady se s nahranou fotkou jen pracuje.

import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../chyby.js';
import { zvaliduj } from '../../validace.js';
import { vyzaduje } from '../../auth/opravneni.js';
import { zapisAudit } from '../../audit.js';
import {
  nactiGalerii, pridejFotku, vymenFotku, upravPopis, seradFotky, odeberFotku,
  FOTEK_NA_UVODU, MAX_FOTEK,
} from '../../galerie.js';

const router = express.Router();
const schemaId = z.number({ error: 'Chybí fotka.' }).int().positive();

async function posliGalerii(res, stav = 200) {
  res.status(stav).json({ data: await nactiGalerii(), na_uvodu: FOTEK_NA_UVODU });
}

router.get(
  '/',
  vyzaduje('galerie'),
  asyncHandler(async (req, res) => posliGalerii(res))
);

router.post(
  '/',
  vyzaduje('galerie', 'menit'),
  asyncHandler(async (req, res) => {
    const { soubor_id: souborId } = zvaliduj(z.object({ soubor_id: schemaId }), req.body ?? {});
    const id = await pridejFotku({ souborId, uzivatelId: req.uzivatel.id });
    await zapisAudit({
      req, akce: 'vytvoreni', entita: 'galerie', entitaId: id,
      popis: 'fotka v galerii', po: { soubor_id: souborId },
    });
    await posliGalerii(res, 201);
  })
);

// PUT /api/admin/galerie/poradi - celé pořadí najednou
router.put(
  '/poradi',
  vyzaduje('galerie', 'menit'),
  asyncHandler(async (req, res) => {
    const { poradi } = zvaliduj(z.object({ poradi: z.array(schemaId).max(MAX_FOTEK) }), req.body ?? {});
    const pred = await seradFotky({ poradi, uzivatelId: req.uzivatel.id });
    await zapisAudit({
      req, akce: 'zmena', entita: 'galerie', popis: 'pořadí fotek', pred: { poradi: pred }, po: { poradi },
    });
    await posliGalerii(res);
  })
);

// PUT /api/admin/galerie/:id/fotka - výměna fotky na stejném místě
router.put(
  '/:id(\\d+)/fotka',
  vyzaduje('galerie', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { soubor_id: souborId } = zvaliduj(z.object({ soubor_id: schemaId }), req.body ?? {});
    const pred = await vymenFotku({ id, souborId, uzivatelId: req.uzivatel.id });
    await zapisAudit({
      req, akce: 'zmena', entita: 'galerie', entitaId: id, popis: 'výměna fotky',
      pred: { soubor_id: pred.soubor_id, vestavena: pred.vestavena, popis: pred.popis },
      po: { soubor_id: souborId },
    });
    await posliGalerii(res);
  })
);

router.patch(
  '/:id(\\d+)',
  vyzaduje('galerie', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { popis } = zvaliduj(
      z.object({
        popis: z.string({ error: 'Chybí popis.' }).trim().max(255, 'Popis je příliš dlouhý.')
          .transform((v) => v || null),
      }),
      req.body ?? {}
    );
    const pred = await upravPopis({ id, popis, uzivatelId: req.uzivatel.id });
    await zapisAudit({
      req, akce: 'zmena', entita: 'galerie', entitaId: id, popis: 'popis fotky',
      pred: { popis: pred.popis }, po: { popis },
    });
    await posliGalerii(res);
  })
);

router.delete(
  '/:id(\\d+)',
  vyzaduje('galerie', 'menit'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const pred = await odeberFotku({ id, uzivatelId: req.uzivatel.id });
    await zapisAudit({
      req, akce: 'smazani', entita: 'galerie', entitaId: id, popis: pred.popis ?? 'fotka v galerii',
      pred: { soubor_id: pred.soubor_id, vestavena: pred.vestavena },
    });
    await posliGalerii(res);
  })
);

export default router;
