// Pomocné moduly administrace musí jít opravdu zavolat, ne jen přečíst.
//
// Vzniklo z chyby, kterou odhalil až test na testovacím webu: ui.js posílal
// `sklon` dál přes `export { … } from './cas.js'`, jenže takový zápis jméno
// jen propustí ven a v souboru samotném ho nezaloží. `strankovani()` ho volalo
// a spadlo na „sklon is not defined" - ale až ve chvíli, kdy měl seznam víc
// než jednu stranu. Do té doby se funkce vracela prázdným řetězcem dřív, než
// se k volání dostala, takže šest obrazovek (Přihlášky, Kurzy, Termíny, Audit,
// Poptávky, E-maily) umřelo teprve tím, jak dat přibylo.
//
// Statická kontrola v casy-moduly.test.js tohle chytit nemohla: čte soubory
// jako text. Tady se ui.js opravdu importuje a volá.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const zdrojJs = path.join(rootDir, 'public', 'admin', 'assets', 'js');

// Administrace si cas.js nedrží u sebe, servíruje ho server ze src/cas.js
// vedle ostatních souborů (viz src/app.js). V dočasném adresáři to musíme
// poskládat stejně, jinak by se import './cas.js' neměl o co opřít.
function pripravKopii() {
  const koren = mkdtempSync(path.join(tmpdir(), 'lsd-admin-js-'));
  cpSync(zdrojJs, koren, { recursive: true });
  copyFileSync(path.join(rootDir, 'src', 'cas.js'), path.join(koren, 'cas.js'));
  return koren;
}

// Soubory .js ve složce; s `doHloubky` i ve všech podsložkách.
function vypisJs(adresar, doHloubky = false) {
  const nalezene = [];
  for (const polozka of readdirSync(adresar, { withFileTypes: true })) {
    const cesta = path.join(adresar, polozka.name);
    if (polozka.isDirectory()) {
      if (doHloubky) nalezene.push(...vypisJs(cesta, true));
    } else if (polozka.name.endsWith('.js')) {
      nalezene.push(cesta);
    }
  }
  return nalezene;
}

test('stránkování vykreslí druhou stranu, ne výjimku', async () => {
  const koren = pripravKopii();
  try {
    const { strankovani } = await import(pathToFileURL(path.join(koren, 'ui.js')).href);

    // Jedna strana se nevykresluje vůbec - právě proto chyba tak dlouho spala.
    assert.equal(strankovani({ strana: 1, na_strane: 20, celkem: 20 }), '');

    const vice = strankovani({ strana: 2, na_strane: 20, celkem: 45 });
    assert.match(vice, /Strana 2 z 3/);
    assert.match(vice, /45 záznamů/, 'počet záznamů se skloňuje přes sklon() z cas.js');

    assert.match(strankovani({ strana: 1, na_strane: 1, celkem: 2 }), /2 záznamy/);
    assert.match(strankovani({ strana: 1, na_strane: 20, celkem: 21 }), /21 záznamů/);
  } finally {
    rmSync(koren, { recursive: true, force: true });
  }
});

// ------------------------------------------- aby se táž past nevrátila jinde

test('co modul posílá dál, si nejdřív naimportuje', () => {
  // `export { x } from './y.js'` je v pořádku, dokud soubor sám `x` nepoužije.
  // Jakmile ho použije, musí ho mít i naimportovaný - jinak je to chyba, která
  // se ukáže až za běhu a jen na některých datech.
  // Administrace, veřejný web i server - na serveru by taková chyba shodila
  // rovnou požadavek, takže se nehlídá jen tam, kde se to stalo.
  const soubory = [
    ...vypisJs(zdrojJs),
    ...vypisJs(path.join(zdrojJs, 'obrazovky')),
    ...vypisJs(path.join(rootDir, 'public', 'assets', 'js')),
    ...vypisJs(path.join(rootDir, 'src'), true),
  ];

  assert.ok(soubory.length > 40, 'moduly se nenašly — změnila se struktura složek?');

  for (const cesta of soubory) {
    const soubor = path.relative(rootDir, cesta);
    const obsah = readFileSync(cesta, 'utf8');

    for (const blok of obsah.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"][^'"]+['"]/g)) {
      const zbytek = obsah.slice(0, blok.index) + obsah.slice(blok.index + blok[0].length);

      for (const kus of blok[1].split(',')) {
        // `a as b` posílá ven jméno b, ale v souboru nezakládá ani jedno.
        const jmeno = kus.trim().split(/\s+as\s+/)[0].trim();
        if (!jmeno) continue;

        const pouziva = new RegExp(`(?<![\\w$.])${jmeno}\\s*\\(`).test(zbytek);
        assert.ok(
          !pouziva,
          `${soubor} volá ${jmeno}(), ale jen ho posílá dál přes "export … from" — ` +
            'takový zápis jméno v souboru nezaloží a za běhu spadne na ' +
            `"${jmeno} is not defined". Naimportuj ho a reexportuj zvlášť.`
        );
      }
    }
  }
});
