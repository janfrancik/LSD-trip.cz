// Stránky webu: skládání ze sekcí, koncept, náhled, zveřejnění a historie.
//
// Koncept se ukládá sám chvíli po psaní. Na web se dostane až tlačítkem
// Zveřejnit, do té doby ho vidí jen správce v náhledu.

import { api, ChybaApi } from '../api.js';
import { esc, hlaska, potvrd, datumCas, formularModal, ukazChybyPoli } from '../ui.js';
import { nahrajFotku } from '../obrazky.js';
import { jdiNa } from '../admin.js';
import { vykresliNavod } from './stranky-navod.js';
import { htmlPoli, prazdnaData, vlozDoPole, vybranyText, ztucni, prepniOdrazky } from '../stranky-pole.js';

const PRODLEVA_ULOZENI_MS = 900;
const SIRKY_NAHLEDU = { pocitac: 1280, mobil: 390 };
const MOBIL = '(max-width: 1099px)';
const PUVODNI_VERZE = 0;

// Rozepsaná změna se dopíše, i když správce mezitím přejde na jinou obrazovku.
let dopisRozepsane = async () => {};

export async function vykresli(koren, { parametr }) {
  await dopisRozepsane();
  if (parametr === 'navod') return vykresliNavod(koren);
  return parametr ? editor(koren, parametr) : seznam(koren);
}

// ------------------------------------------------------------------ seznam

function stavTextem(s) {
  if (s.ma_koncept) return `Rozdělané změny: ${[s.koncept_upravil, datumCas(s.koncept_at)].filter(Boolean).join(', ')}`;
  if (s.verze === PUVODNI_VERZE) return 'Původní podoba, zatím beze změn';
  return `Verze ${s.verze}: ${[s.zverejnil, datumCas(s.zverejneno_at)].filter(Boolean).join(', ')}`;
}

const jeSkrytyKurz = (s) => Boolean(s.kurz && !s.kurz.aktivni);

function stitekStavu(s) {
  const koncept = s.ma_koncept ? '<span class="stitek stitek--prubeh">nezveřejněné změny</span>' : '';
  if (jeSkrytyKurz(s)) return `${koncept}<span class="stitek">skrytý kurz</span>`;
  return koncept || '<span class="stitek stitek--hotovo">na webu</span>';
}

const stitekUpozorneni = ({ upozorneni }) =>
  (upozorneni.length ? '<span class="stitek stitek--prubeh">doplnit fotky a popisy</span>' : '');

const radekStranky = (s) => `
      <a class="radek" href="/admin/stranky/${esc(s.klic)}" data-odkaz>
        <span class="radek__hlava"><span class="radek__nazev">${esc(s.nazev)}</span><span>${stitekUpozorneni(s)} ${stitekStavu(s)}</span></span>
        <span class="radek__ukazka">${esc(s.popis)}</span>
        <span class="radek__meta">${s.adresa ? `${esc(s.adresa)} · ` : ''}${esc(stavTextem(s))}</span>
      </a>`;

async function seznam(koren) {
  const { data } = await api.get('/stranky');
  koren.innerHTML = `
    <div class="radek__hlava" style="margin-bottom:10px">
      <h1 class="nadpis">Stránky</h1>
      <a class="btn btn--obrys btn--maly" href="/admin/stranky/navod" data-odkaz>Jak na to</a>
    </div>
    <p class="sekce__napoveda" style="margin-bottom:16px">
      Texty, fotky a skladba stránek. Ceny, limity a termíny se mění v Nabídce a v Termínech, stránky si je berou odtamtud.
    </p>
    <div class="seznam-karty">${data.filter((s) => !s.kurz).map(radekStranky).join('')}</div>
    <h2 class="sekce__nadpis" style="margin:26px 0 6px">Stránky kurzů</h2>
    <p class="sekce__napoveda" style="margin-bottom:12px">
      Nový kurz založíš v <a href="/admin/kurzy" data-odkaz>Nabídce</a>, jeho stránka se tu pak objeví sama.
    </p>
    <div class="seznam-karty">${data.filter((s) => s.kurz).map(radekStranky).join('')
      || '<p class="text-faint">Zatím tu žádný kurz není.</p>'}</div>`;
}

// ------------------------------------------------------------------ editor

async function editor(koren, klic) {
  const popis = await api.get(`/stranky/${klic}`);
  let { obsah } = popis;
  const otevrene = new Set();

  koren.innerHTML = `
    <button type="button" class="btn btn--obrys btn--maly" data-zpet style="margin-bottom:14px">← Všechny stránky</button>
    <div class="karta-hlavicka">
      <div class="karta-hlavicka__vrch">
        <h1 class="karta-hlavicka__nazev">${esc(popis.nazev)}</h1>
        <span data-stitek></span>
      </div>
      <div class="karta-hlavicka__akce">
        <button type="button" class="btn btn--obrys" data-historie>Historie</button>
        ${popis.kurz ? `<button type="button" class="btn btn--obrys" data-adresa>Změnit adresu</button>
        <a class="btn btn--obrys" href="/admin/kurzy/${popis.kurz.id}" data-odkaz>Kurz v Nabídce</a>` : ''}
        <a class="btn btn--obrys" href="/admin/stranky/navod" target="_blank" rel="noopener">Návod</a>
        ${jeSkrytyKurz(popis) || !popis.adresa ? ''
          : `<a class="btn btn--obrys" data-na-webu href="${esc(popis.adresa)}" target="_blank" rel="noopener">Otevřít na webu</a>`}
      </div>
    </div>
    ${popis.kurz ? `<p class="sekce__napoveda" style="margin-bottom:14px">
      Adresa na webu: <span class="mono" data-adresa-textem>${esc(popis.adresa)}</span>.
      ${jeSkrytyKurz(popis) ? 'Kurz je skrytý. Na web půjde, až ho zveřejníš v Nabídce.' : ''}
      Prázdná pole se šedým textem ukazují <a href="/admin/stranky/kurzy-spolecne" data-odkaz>společné texty kurzů</a>.
    </p>` : ''}
    <div data-upozorneni></div>

    <div class="zalozky editor__prepinac" role="group" aria-label="Co je vidět">
      <button type="button" class="zalozka zalozka--aktivni" data-pohled="upravy" aria-pressed="true">Úpravy</button>
      <button type="button" class="zalozka" data-pohled="nahled" aria-pressed="false">Náhled</button>
    </div>

    <div class="editor" data-editor data-ukazuje="upravy">
      <div class="editor__upravy" data-upravy></div>
      <div class="editor__nahled">
        <div class="editor__lista">
          <div class="zalozky" role="group" aria-label="Velikost náhledu">
            <button type="button" class="zalozka" data-sirka="pocitac">Počítač</button>
            <button type="button" class="zalozka" data-sirka="mobil">Mobil</button>
          </div>
          ${Object.keys(popis.nahledy).length > 1 ? `<select class="pole" data-podoba aria-label="Která podoba stránky">
            ${Object.entries(popis.nahledy).map(([h, n]) => `<option value="${esc(h)}">${esc(n)}</option>`).join('')}</select>` : ''}
          <a class="btn btn--obrys btn--maly" data-nahled-okno target="_blank" rel="noopener">Celá obrazovka</a>
        </div>
        <div class="editor__ram" data-ram><iframe title="Náhled stránky ${esc(popis.nazev)}"></iframe></div>
      </div>
    </div>

    <div class="ulozit-lista editor__ulozeni">
      <p class="editor__stav" data-stav role="status"></p>
      <button type="button" class="btn btn--obrys" data-zahodit>Zahodit změny</button>
      <button type="button" class="btn btn--hlavni" data-zverejnit>Zveřejnit</button>
    </div>`;

  const najdi = (vyber) => koren.querySelector(vyber);
  const upravy = najdi('[data-upravy]');
  const nahled = pripravNahled(koren, klic);

  // ------------------------------------------------------- stav a ukládání

  let casovac = null;
  let uklada = null;
  let zmeneno = false;
  let zastaveno = false;

  function ukazStav(text, chyba = false) {
    if (!upravy.isConnected) return;
    najdi('[data-stav]').textContent = text ?? (popis.ma_koncept
      ? 'Uloženo jako koncept. Na webu to bude, až to zveřejníš.'
      : `${jeSkrytyKurz(popis) ? 'Kurz je skrytý, návštěvníci stránku zatím nevidí.' : 'Na webu je to, co vidíš.'} ${stavTextem(popis)}.`);
    najdi('[data-stav]').classList.toggle('text-chyba', chyba);
    najdi('[data-stitek]').innerHTML = stitekStavu(popis);
    najdi('[data-zverejnit]').disabled = !popis.ma_koncept && !zmeneno;
    najdi('[data-zahodit]').disabled = !popis.ma_koncept && !zmeneno;
    ukazUpozorneni();
  }

  function ukazUpozorneni() {
    const polozka = (u) => `<li>${esc(u.text)} ${u.kurz_id
      ? `<a href="/admin/kurzy/${u.kurz_id}" data-odkaz>Otevřít kurz v Nabídce</a>`
      : `<button type="button" class="odkaz-tlacitko" data-otevrit="${esc(u.sekce)}">Otevřít</button>`}</li>`;
    najdi('[data-upozorneni]').innerHTML = popis.upozorneni.length
      ? `<div class="panel panel--tesny panel--pozor"><strong>Ještě by to chtělo doplnit</strong>
          <ul class="upozorneni-stranky">${popis.upozorneni.map(polozka).join('')}</ul></div>`
      : '';
  }

  function otevriSekci(id) {
    najdi('[data-pohled="upravy"]').click();
    const sekce = upravy.querySelector(`[data-sekce="${id}"]`);
    if (!sekce) return;
    sekce.open = true;
    sekce.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** Uloží koncept. Běží nejvýš jedno ukládání, další změny počkají na jeho konec. */
  async function uloz() {
    clearTimeout(casovac);
    while (uklada) await uklada.catch(() => {});
    if (!zmeneno || zastaveno) return !zastaveno;
    zmeneno = false;
    ukazStav('Ukládám…');
    uklada = api.put(`/stranky/${klic}/koncept`, { revize: popis.revize, obsah });
    try {
      Object.assign(popis, await uklada);
      if (upravy.isConnected) ukazChybyPoli(upravy, {});
      ukazStav();
      nahled.obnov();
      return true;
    } catch (chyba) {
      zmeneno = true;
      ukazStav(`Neuloženo. ${chyba.message}`, true);
      if (chyba.status === 409) {
        zastaveno = true;
        await nabidniNovouPodobu(chyba.message);
      } else if (upravy.isConnected && chyba.detaily) ukazChyby(chyba.detaily);
      return false;
    } finally {
      uklada = null;
    }
  }

  async function nabidniNovouPodobu(zprava) {
    const ano = await potvrd({
      nadpis: 'Stránku mezitím upravil někdo jiný', text: esc(zprava), potvrzeni: 'Načíst novou podobu', nebezpecne: false,
    });
    if (ano && upravy.isConnected) await editor(koren, klic);
  }

  function zmena() {
    zmeneno = true;
    ukazStav(zastaveno ? 'Neuloženo. Načti novou podobu stránky.' : 'Píšeš…', zastaveno);
    clearTimeout(casovac);
    casovac = setTimeout(uloz, PRODLEVA_ULOZENI_MS);
  }

  dopisRozepsane = async () => { if (zmeneno) await uloz(); };
  const predOdchodem = (e) => {
    if (!upravy.isConnected && !zmeneno) return window.removeEventListener('beforeunload', predOdchodem);
    if (zmeneno || uklada) e.preventDefault();
    return undefined;
  };
  window.addEventListener('beforeunload', predOdchodem);

  function prevezmi(novy) {
    Object.assign(popis, novy);
    obsah = popis.obsah;
    zmeneno = false;
    vykresliSekce();
    ukazStav();
    nahled.obnov();
  }

  // ------------------------------------------------- čtení a zápis podle klíče

  const najdiSekci = (id) => obsah.sekce.find((s) => s.id === id);

  /** „sekce.prubeh.kroky.2.text“ → objekt, ve kterém pole leží, a jeho jméno. */
  function misto(cesta) {
    const [oblast, id, ...zbytek] = cesta.split('.');
    if (oblast === 'stranka') return { kde: obsah, jmeno: id };
    const jmeno = zbytek.pop();
    return { kde: zbytek.reduce((o, cast) => o[cast], najdiSekci(id).data), jmeno };
  }
  const precti = (cesta) => { const { kde, jmeno } = misto(cesta); return kde[jmeno]; };
  const zapis = (cesta, hodnota) => { const { kde, jmeno } = misto(cesta); kde[jmeno] = hodnota; };

  function popisSeznamu(cesta) {
    const [, id, pole] = cesta.split('.');
    return popis.typy[najdiSekci(id).typ].pole[pole];
  }

  // ------------------------------------------------------------- vykreslení

  function ukazkaSekce(s) {
    const { nadpis, text, polozky } = s.data;
    const spolecny = popis.typy[s.typ].pole.nadpis?.zastupny;
    return String(nadpis || text || spolecny || polozky?.[0]?.text || '').replace(/[*[\]]/g, '').slice(0, 70);
  }

  function htmlSekce(s, i) {
    const typ = popis.typy[s.typ];
    const ukazka = ukazkaSekce(s);
    const pred = obsah.sekce[i - 1];
    const po = obsah.sekce[i + 1];
    const lzePosunout = (soused) => soused && !popis.typy[soused.typ].povinna;
    const akce = popis.pevna || typ.povinna ? '' : `<div class="polozka__akce editor__akce">
        <button type="button" class="btn btn--obrys btn--maly" data-sekce-posun="-1" data-id="${esc(s.id)}" ${lzePosunout(pred) ? '' : 'disabled'}
                aria-label="${esc(typ.nazev)}: posunout nahoru">↑</button>
        <button type="button" class="btn btn--obrys btn--maly" data-sekce-posun="1" data-id="${esc(s.id)}"
                ${lzePosunout(po) ? '' : 'disabled'} aria-label="${esc(typ.nazev)}: posunout dolů">↓</button>
        <button type="button" class="btn btn--obrys btn--maly" data-sekce-skryt="${esc(s.id)}">${s.skryta ? 'Ukázat' : 'Skrýt'}</button>
        <button type="button" class="btn btn--obrys btn--maly" data-sekce-smazat="${esc(s.id)}">Smazat</button>
      </div>`;
    return `<details class="sekce editor__sekce${s.skryta ? ' editor__sekce--skryta' : ''}" data-sekce="${esc(s.id)}"${
      otevrene.has(s.id) ? ' open' : ''}>
        <summary>
          <span class="editor__nazev">${esc(typ.nazev)}${s.skryta ? ' <span class="stitek">skrytá</span>' : ''}</span>
          ${ukazka ? `<span class="editor__ukazka">${esc(ukazka)}</span>` : ''}
        </summary>
        ${akce}
        ${typ.popis ? `<p class="sekce__napoveda editor__popis">${esc(typ.popis)}</p>` : ''}
        ${htmlPoli(typ.pole, s.data, `sekce.${s.id}`, popis)}
      </details>`;
  }

  function vykresliSekce() {
    upravy.innerHTML = `
      ${obsah.sekce.map(htmlSekce).join('')}
      ${popis.pevna || obsah.sekce.length >= popis.max_sekci ? ''
        : '<button type="button" class="btn btn--obrys btn--blok editor__pridat" data-sekce-pridat>+ Přidat sekci</button>'}
      ${Object.keys(popis.pole_stranky).length === 0 ? '' : `<details class="sekce editor__sekce" data-sekce="stranka"${otevrene.has('stranka') ? ' open' : ''}>
        <summary><span class="editor__nazev">Vyhledávače</span><span class="editor__ukazka">${esc(obsah.titulek)}</span></summary>
        ${htmlPoli(popis.pole_stranky, obsah, 'stranka', popis)}
      </details>`}`;
  }

  function ukazChyby(detaily) {
    for (const cesta of Object.keys(detaily)) {
      otevrene.add(cesta.startsWith('stranka.') ? 'stranka' : cesta.split('.')[1]);
    }
    vykresliSekce();
    ukazChybyPoli(upravy, detaily);
    const prvni = upravy.querySelector('.pole-skupina__chyba:not([hidden])')?.closest('.pole-skupina');
    prvni?.scrollIntoView({ block: 'center' });
    prvni?.querySelector('.pole')?.focus({ preventScroll: true });
  }

  const zaostri = (vyber) => upravy.querySelector(vyber)?.focus();

  // ------------------------------------------------------------------ sekce

  function posunSekci(id, smer) {
    const odkud = obsah.sekce.findIndex((s) => s.id === id);
    obsah.sekce.splice(odkud + smer, 0, ...obsah.sekce.splice(odkud, 1));
    vykresliSekce();
    zmena();
    zaostri(`[data-id="${id}"][data-sekce-posun="${smer}"]`);
  }

  async function smazSekci(id) {
    const s = najdiSekci(id);
    const ano = await potvrd({
      nadpis: `Smazat sekci „${popis.typy[s.typ].nazev}“?`,
      text: 'Zmizí i s textem a fotkami. Na webu zůstane, dokud stránku nezveřejníš. Když ji chceš jen na čas schovat, použij Skrýt.',
      potvrzeni: 'Smazat',
    });
    if (!ano) return;
    obsah.sekce = obsah.sekce.filter((x) => x.id !== id);
    vykresliSekce();
    zmena();
  }

  async function pridejSekci() {
    const typ = await vyberTyp(Object.entries(popis.typy).filter(([klicTypu, t]) =>
      !(t.jednou && obsah.sekce.some((s) => s.typ === klicTypu))));
    if (!typ) return;
    const id = `s-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
    const posledniJePevna = popis.typy[obsah.sekce.at(-1)?.typ]?.na_konci;
    obsah.sekce.splice(posledniJePevna ? -1 : obsah.sekce.length, 0,
      { id, typ, skryta: false, data: prazdnaData(popis.typy[typ].pole) });
    otevrene.add(id);
    vykresliSekce();
    zmena();
    upravy.querySelector(`[data-sekce="${id}"]`).scrollIntoView({ block: 'start', behavior: 'smooth' });
    upravy.querySelector(`[data-sekce="${id}"] .pole`)?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ položky, fotky

  function upravSeznam(cesta, prace) {
    prace(precti(cesta));
    vykresliSekce();
    zmena();
  }

  async function nahraj(vstup) {
    const cesta = vstup.dataset.soubor;
    const [soubor] = vstup.files;
    vstup.value = '';
    if (!soubor) return;
    const tlacitko = vstup.parentElement.querySelector('[data-nahrat]');
    tlacitko.disabled = true;
    tlacitko.textContent = 'Nahrávám…';
    try {
      const fotka = await nahrajFotku(soubor);
      popis.fotky[fotka.id] = fotka.url;
      // Popis patřil ke staré fotce, k nové se musí napsat znovu.
      zapis(cesta, { soubor_id: fotka.id, alt: fotka.alt ?? '' });
      zmena();
    } catch (chyba) {
      hlaska(chyba.message, 'chyba');
    }
    vykresliSekce();
    zaostri(`[data-klic="${cesta}.alt"]`);
  }

  async function vlozOdkaz(vstup) {
    const text = vybranyText(vstup);
    const [od, doKonce] = [vstup.selectionStart, vstup.selectionEnd];
    const data = await formularModal({
      nadpis: 'Vložit odkaz',
      potvrzeni: 'Vložit',
      polia: [
        { klic: 'text', popisek: 'Nápis odkazu', hodnota: text, povinne: true },
        { klic: 'stranka', popisek: 'Kam vede', typ: 'vyber', hodnota: '', moznosti: [
          { hodnota: '', popis: 'Jiná adresa' },
          ...Object.entries(popis.odkazy).map(([hodnota, nazev]) => ({ hodnota, popis: nazev })),
        ] },
        { klic: 'adresa', popisek: 'Jiná adresa', napoveda: 'Celá, i s https:// na začátku.' },
      ],
      zkontroluj: (d) => {
        if (!d.text.trim()) return { text: 'Napiš, co má být na odkazu vidět.' };
        if (!d.stranka && !/^(https?:\/\/|\/|mailto:|tel:)\S+$/i.test(d.adresa.trim())) {
          return { adresa: 'Vyber stránku, nebo zadej adresu začínající https://.' };
        }
        return null;
      },
    });
    if (!data) return;
    vstup.setSelectionRange(od, doKonce);
    vlozDoPole(vstup, `[${data.text.trim().replace(/[[\]]/g, '')}](${data.stranka || data.adresa.trim()})`);
  }

  const FORMATY = { tucne: ztucni, odrazky: prepniOdrazky, odkaz: vlozOdkaz };

  // -------------------------------------------------------------- zveřejnění

  async function zverejni() {
    if (!(await uloz())) return;
    const ano = await potvrd({
      nadpis: 'Zveřejnit stránku?',
      text: jeSkrytyKurz(popis)
        ? 'Kurz je skrytý, návštěvníci stránku uvidí, až ho zveřejníš v Nabídce. Dnešní podoba zůstane v historii.'
        : 'Změny uvidí návštěvníci webu hned. Dnešní podoba zůstane v historii a dá se vrátit.',
      potvrzeni: 'Zveřejnit', nebezpecne: false,
    });
    if (!ano) return;
    await provedNaServeru(() => api.post(`/stranky/${klic}/zverejnit`, { revize: popis.revize }),
      jeSkrytyKurz(popis) ? 'Podoba stránky je hotová. Kurz teď zveřejni v Nabídce.' : 'Zveřejněno, změny jsou na webu.');
  }

  async function zahod() {
    const ano = await potvrd({
      nadpis: 'Zahodit rozdělané změny?',
      text: 'Stránka se vrátí k tomu, co je teď na webu. Zahozené změny už obnovit nejdou.',
      potvrzeni: 'Zahodit',
    });
    if (!ano) return;
    clearTimeout(casovac);
    while (uklada) await uklada.catch(() => {});
    await provedNaServeru(() => api.post(`/stranky/${klic}/koncept/zahodit`, { revize: popis.revize }), 'Změny jsou zahozené.');
  }

  async function provedNaServeru(volani, zprava) {
    try {
      prevezmi(await volani());
      hlaska(zprava);
    } catch (chyba) {
      if (!(chyba instanceof ChybaApi)) throw chyba;
      if (chyba.status === 409) return nabidniNovouPodobu(chyba.message);
      if (chyba.detaily) ukazChyby(chyba.detaily);
      hlaska(chyba.message, 'chyba');
    }
    return undefined;
  }

  async function zmenAdresu() {
    const data = await formularModal({
      nadpis: 'Změnit adresu stránky',
      text: 'Nová adresa platí hned, nečeká na zveřejnění. Kdo přijde na starou, dostane se na novou.',
      potvrzeni: 'Změnit',
      polia: [{
        klic: 'slug', popisek: 'Adresa za lomítkem /kurz/', hodnota: popis.kurz.slug, povinne: true,
        napoveda: 'Háčky, čárky a mezery se upraví samy.',
      }],
      zkontroluj: (d) => (d.slug.trim() ? null : { slug: 'Napiš novou adresu.' }),
    });
    if (!data || data.slug.trim() === popis.kurz.slug) return;
    try {
      const { slug, adresa } = await api.post(`/stranky/${klic}/adresa`, { slug: data.slug.trim() });
      popis.kurz.slug = slug;
      popis.adresa = adresa;
      najdi('[data-adresa-textem]').textContent = adresa;
      najdi('[data-na-webu]')?.setAttribute('href', adresa);
      hlaska(`Stránka má novou adresu ${adresa}.`);
    } catch (chyba) {
      if (!(chyba instanceof ChybaApi)) throw chyba;
      hlaska(chyba.message, 'chyba');
    }
  }

  async function historie() {
    if (!(await uloz())) return;
    const { data } = await api.get(`/stranky/${klic}/verze`);
    const cislo = await vyberVerzi(klic, data);
    if (cislo === null) return;
    if (popis.ma_koncept) {
      const ano = await potvrd({
        nadpis: 'Nahradit rozdělané změny?',
        text: 'Máš tu změny, které ještě nejsou na webu. Starší podoba je přepíše.',
        potvrzeni: 'Nahradit',
      });
      if (!ano) return;
    }
    await provedNaServeru(
      () => api.post(`/stranky/${klic}/verze/${cislo}/obnovit`, { revize: popis.revize }),
      'Starší podoba je v konceptu. Prohlédni ji v náhledu a zveřejni.'
    );
  }

  // ---------------------------------------------------------------- události

  upravy.addEventListener('input', (e) => {
    const cesta = e.target.dataset.klic;
    if (!cesta) return;
    zapis(cesta, e.target.value);
    zmena();
  });
  upravy.addEventListener('change', (e) => {
    const { udaj, soubor } = e.target.dataset;
    if (soubor) nahraj(e.target);
    if (udaj && e.target.value) {
      const text = `{${e.target.value}}`;
      e.target.value = '';
      vlozDoPole(upravy.querySelector(`[data-klic="${udaj}"]`), text);
    }
  });
  upravy.addEventListener('toggle', (e) => {
    const { sekce } = e.target.dataset;
    if (e.target.open) otevrene.add(sekce);
    else otevrene.delete(sekce);
  }, true);
  upravy.addEventListener('click', (e) => {
    const tlacitko = e.target.closest('button');
    if (!tlacitko) return;
    const d = tlacitko.dataset;
    const poradi = Number(d.poradi);
    if (d.format) FORMATY[d.format](upravy.querySelector(`[data-klic="${d.cil}"]`));
    else if (d.nahrat) upravy.querySelector(`[data-soubor="${d.nahrat}"]`).click();
    else if (d.odebratFotku) { zapis(d.odebratFotku, null); vykresliSekce(); zmena(); }
    else if (d.sekcePosun) posunSekci(d.id, Number(d.sekcePosun));
    else if (d.sekceSmazat) smazSekci(d.sekceSmazat);
    else if (d.sekceSkryt) {
      const s = najdiSekci(d.sekceSkryt);
      s.skryta = !s.skryta;
      vykresliSekce();
      zmena();
      zaostri(`[data-sekce-skryt="${s.id}"]`);
    } else if ('sekcePridat' in d) pridejSekci();
    else if (d.polozkaPridat) {
      const cesta = d.polozkaPridat;
      upravSeznam(cesta, (p) => p.push(prazdnaData(popisSeznamu(cesta).pole)));
      const nova = `${cesta}.${precti(cesta).length - 1}`;
      upravy.querySelector(`[data-klic^="${nova}."], [data-nahrat^="${nova}."]`)?.focus();
    } else if (d.polozkaPosun) {
      const smer = Number(d.polozkaPosun);
      upravSeznam(d.seznam, (p) => p.splice(poradi + smer, 0, ...p.splice(poradi, 1)));
      zaostri(`[data-seznam="${d.seznam}"][data-poradi="${poradi + smer}"][data-polozka-posun="${smer}"]`);
    } else if ('polozkaSmazat' in d) upravSeznam(d.seznam, (p) => p.splice(poradi, 1));
  });

  najdi('[data-upozorneni]').addEventListener('click', (e) => {
    const { otevrit } = e.target.dataset;
    if (otevrit) otevriSekci(otevrit);
  });
  najdi('[data-zpet]').addEventListener('click', () => jdiNa('stranky'));
  najdi('[data-zverejnit]').addEventListener('click', zverejni);
  najdi('[data-zahodit]').addEventListener('click', zahod);
  najdi('[data-historie]').addEventListener('click', historie);
  najdi('[data-adresa]')?.addEventListener('click', zmenAdresu);
  koren.querySelectorAll('[data-pohled]').forEach((b) => b.addEventListener('click', () => {
    najdi('[data-editor]').dataset.ukazuje = b.dataset.pohled;
    koren.querySelectorAll('[data-pohled]').forEach((x) => {
      x.classList.toggle('zalozka--aktivni', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    nahled.srovnej();
  }));

  vykresliSekce();
  ukazStav();
  nahled.obnov();
}

// ------------------------------------------------------------------ náhled

function pripravNahled(koren, klic) {
  const ram = koren.querySelector('[data-ram]');
  const iframe = ram.querySelector('iframe');
  const podoba = koren.querySelector('[data-podoba]');
  const okno = koren.querySelector('[data-nahled-okno]');
  let sirka = window.matchMedia(MOBIL).matches ? 'mobil' : 'pocitac';
  let posun = 0;

  const adresa = () => `/admin/nahled/${klic}${podoba?.value ? `?podoba=${podoba.value}` : ''}`;

  // Stránka se kreslí v opravdové šířce počítače nebo mobilu a celá se zmenší.
  function srovnej() {
    if (!ram.clientWidth) return;
    const virtualni = SIRKY_NAHLEDU[sirka];
    const meritko = Math.min(1, ram.clientWidth / virtualni);
    iframe.style.width = `${virtualni}px`;
    iframe.style.height = `${ram.clientHeight / meritko}px`;
    iframe.style.transform = `translateX(${(ram.clientWidth - virtualni * meritko) / 2}px) scale(${meritko})`;
    koren.querySelectorAll('[data-sirka]').forEach((b) => {
      b.classList.toggle('zalozka--aktivni', b.dataset.sirka === sirka);
      b.setAttribute('aria-pressed', String(b.dataset.sirka === sirka));
    });
  }

  function obnov() {
    if (!iframe.isConnected) return;
    posun = iframe.contentWindow?.scrollY ?? 0;
    okno.href = adresa();
    iframe.contentWindow.location.replace(adresa());
  }

  iframe.addEventListener('load', () => {
    const dokument = iframe.contentDocument;
    if (!dokument) return;
    iframe.contentWindow.scrollTo({ top: posun, behavior: 'instant' });
    // Z náhledu se neodchází a formulář v něm nic neodešle.
    dokument.addEventListener('click', (e) => { if (e.target.closest('a[href]')) e.preventDefault(); }, true);
    dokument.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
  });
  podoba?.addEventListener('change', () => { posun = 0; obnov(); });
  koren.querySelectorAll('[data-sirka]').forEach((b) => b.addEventListener('click', () => {
    sirka = b.dataset.sirka;
    srovnej();
  }));
  new ResizeObserver(srovnej).observe(ram);

  return { obnov, srovnej };
}

// -------------------------------------------------------------- okna s výběrem

/** Okno se seznamem. Vrátí hodnotu data-vybrat stisknutého tlačítka, nebo null. */
function vyberZOkna(nadpis, vnitrek) {
  return new Promise((vyres) => {
    const nadoba = document.getElementById('modal');
    nadoba.innerHTML = `<div class="modal-pozadi" data-zavrit>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-nadpis">
          <h2 class="modal__nadpis" id="modal-nadpis">${esc(nadpis)}</h2>
          ${vnitrek}
          <div class="modal__akce" style="margin-top:16px"><button type="button" class="btn btn--obrys" data-ne>Zavřít</button></div>
        </div>
      </div>`;
    const zavri = (hodnota) => {
      nadoba.innerHTML = '';
      document.removeEventListener('keydown', naEsc);
      vyres(hodnota);
    };
    const naEsc = (e) => { if (e.key === 'Escape') zavri(null); };
    document.addEventListener('keydown', naEsc);
    nadoba.querySelector('[data-zavrit]').addEventListener('click', (e) => {
      const volba = e.target.closest('[data-vybrat]');
      if (volba) zavri(volba.dataset.vybrat);
      else if (e.target.closest('[data-ne]') || e.target.hasAttribute('data-zavrit')) zavri(null);
    });
    nadoba.querySelector('button').focus();
  });
}

const vyberTyp = (typy) => vyberZOkna('Přidat sekci', `<div class="seznam-karty">${typy.map(([klic, t]) => `
  <button type="button" class="radek" data-vybrat="${esc(klic)}">
    <span class="radek__nazev">${esc(t.nazev)}</span>
    <span class="radek__meta" style="display:block">${esc(t.popis)}</span>
  </button>`).join('')}</div>`);

async function vyberVerzi(klic, verze) {
  const cislo = await vyberZOkna('Historie stránky', `
    <p class="modal__text">Vrácená podoba se uloží jako koncept, na web půjde až po zveřejnění.</p>
    <div class="seznam-karty">${verze.map((v) => `
      <div class="radek">
        <span class="radek__hlava">
          <span class="radek__nazev">${v.cislo === PUVODNI_VERZE ? 'Původní podoba' : `Verze ${v.cislo}`}</span>
          ${v.na_webu ? '<span class="stitek stitek--hotovo">na webu</span>' : ''}
        </span>
        ${v.zverejneno_at ? `<span class="radek__meta" style="display:block">${esc([v.zverejnil, datumCas(v.zverejneno_at)].filter(Boolean).join(', '))}</span>` : ''}
        <span class="tlacitka-vedle">
          <a class="btn btn--obrys btn--maly" href="/admin/nahled/${esc(klic)}?verze=${v.cislo}" target="_blank" rel="noopener">Prohlédnout</a>
          ${v.na_webu ? '' : `<button type="button" class="btn btn--obrys btn--maly" data-vybrat="${v.cislo}">Vrátit tuhle podobu</button>`}
        </span>
      </div>`).join('')}</div>`);
  return cislo === null ? null : Number(cislo);
}
