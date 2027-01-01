// src/web/nahled.js
//
// Náhled stránky z administrace: koncept, nebo některá starší verze. Kreslí ho
// tentýž kód jako web, takže po zveřejnění vypadá stránka stejně.

import express from 'express';
import { asyncHandler } from '../chyby.js';
import { nactiSession } from '../auth/session.js';
import { maPravo } from '../auth/opravneni.js';
import { overKlic, nactiRozdelany, nactiVerzi } from '../stranky/uloziste.js';
import { strankaTandemu } from './stranky.js';
import { strankaRezervace } from './nakup.js';

const router = express.Router();

const VYKRESLENI = {
  tandem: (obsah) => strankaTandemu(obsah),
  'tandem-rezervace': (obsah, podoba) => strankaRezervace(obsah, {
    maVoucher: podoba === 'voucher', bezTerminu: podoba === 'bez-terminu',
  }),
};

// Administrace náhled vkládá do rámu. Zákaz rámování zůstává pro všechny
// ostatní weby i pro zbytek aplikace.
function povolRamVAdministraci(res) {
  const csp = res.getHeader('Content-Security-Policy');
  res.setHeader('Content-Security-Policy', csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
}

// GET /admin/nahled/:klic?verze=3&podoba=voucher
router.get('/:klic', asyncHandler(async (req, res) => {
  const session = await nactiSession(req);
  const uzivatel = session?.uzivatel;
  if (!uzivatel || uzivatel.zmenitHeslo || !maPravo(uzivatel.role, 'obsah')) return res.redirect('/admin');

  const klic = overKlic(req.params.klic);
  const verze = /^\d{1,9}$/.test(req.query.verze ?? '') ? Number(req.query.verze) : null;
  const obsah = verze === null ? await nactiRozdelany(klic) : await nactiVerzi(klic, verze);

  povolRamVAdministraci(res);
  res.setHeader('Cache-Control', 'no-store');
  return res.type('html').send(await VYKRESLENI[klic](
    { ...obsah, titulek: `Náhled: ${obsah.titulek}` }, req.query.podoba
  ));
}));

export default router;
