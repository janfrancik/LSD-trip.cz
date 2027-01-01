// src/web/nahled.js
//
// Náhled stránky z administrace: koncept, nebo některá starší verze. Kreslí ho
// tentýž kód jako web, takže po zveřejnění vypadá stránka stejně.

import express from 'express';
import { asyncHandler } from '../chyby.js';
import { nactiSession } from '../auth/session.js';
import { maPravo } from '../auth/opravneni.js';
import { nactiKurzProEditor } from '../kurzy.js';
import { overStranku } from '../stranky/katalog.js';
import { nactiRozdelany, nactiVerzi } from '../stranky/uloziste.js';
import { strankaTandemu } from './stranky.js';
import { strankaRezervace } from './nakup.js';
import { strankaPrehledu, strankaKurzu } from './kurzy.js';

const router = express.Router();

const VYKRESLENI = {
  tandem: (obsah) => strankaTandemu(obsah),
  'tandem-rezervace': (obsah, podoba) => strankaRezervace(obsah, {
    maVoucher: podoba === 'voucher', bezTerminu: podoba === 'bez-terminu',
  }),
  kurzy: (obsah, podoba) => strankaPrehledu(obsah, { bezKurzu: podoba === 'bez-kurzu' }),
};

async function vykresliKurz(id, obsah, podoba) {
  const kurz = await nactiKurzProEditor(id);
  return strankaKurzu(obsah, podoba === 'bez-terminu' ? { ...kurz, terminy: [] } : kurz);
}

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

  const { klic, kurz } = await overStranku(req.params.klic);
  const verze = /^\d{1,9}$/.test(req.query.verze ?? '') ? Number(req.query.verze) : null;
  const obsah = verze === null ? await nactiRozdelany(klic) : await nactiVerzi(klic, verze);

  povolRamVAdministraci(res);
  res.setHeader('Cache-Control', 'no-store');
  const html = kurz
    ? await vykresliKurz(kurz.id, obsah, req.query.podoba)
    : await VYKRESLENI[klic](obsah, req.query.podoba);
  return res.type('html').send(html.replace('<title>', '<title>Náhled: '));
}));

export default router;
