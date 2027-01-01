// Návod k editoru stránek. Názvy tlačítek musí sedět s obrazovkou stranky.js.

const krok = (text) => `<li>${text}</li>`;

const UKOLY = [
  {
    nazev: 'Změnit text',
    kroky: [
      'V seznamu stránek klepni na tu, kterou chceš upravit.',
      'Klepni na část stránky, třeba <b>Text</b>. Rozbalí se její pole.',
      'Přepiš text. Úprava se sama uloží jako koncept, na webu se zatím nic nemění.',
      'V náhledu zkontroluj, jak stránka vypadá na počítači i na mobilu. Na malé obrazovce ho otevřeš tlačítkem <b>Náhled</b>.',
      'Klepni na <b>Zveřejnit</b>. Teprve teď změnu uvidí návštěvníci.',
    ],
    tip: 'Tlačítkem <b>B</b> text ztučníš, <b>Odkaz</b> vloží odkaz a <b>• Odrážky</b> udělá ze řádků seznam. Prázdný řádek začne nový odstavec.',
  },
  {
    nazev: 'Přidat nebo vyměnit fotku',
    kroky: [
      'Otevři část s fotkou a klepni na <b>Nahrát fotku</b> nebo <b>Vyměnit fotku</b>.',
      'Vyber fotku z počítače nebo mobilu. Zmenší se sama.',
      'Do pole <b>Co je na fotce</b> napiš krátký popis, třeba „Instruktor s účastníkem po přistání“. Bez popisu stránka zveřejnit nejde.',
      'Zkontroluj náhled a klepni na <b>Zveřejnit</b>.',
    ],
    tip: 'Nahoru na stránku se hodí fotka na šířku. Další fotky přidáš částí <b>Fotky</b> nebo <b>Text s fotkou</b>.',
  },
  {
    nazev: 'Přidat, přesunout nebo schovat část stránky',
    kroky: [
      'Pod poslední částí klepni na <b>+ Přidat sekci</b> a vyber druh.',
      'Vyplň pole. Nová část se hned ukáže v náhledu.',
      'Šipkami <b>↑</b> a <b>↓</b> ji posuň, kam patří.',
      'Část, kterou teď nepotřebuješ, schovej tlačítkem <b>Skrýt</b>. Texty v ní zůstanou a později ji zase ukážeš.',
      'Klepni na <b>Zveřejnit</b>.',
    ],
    tip: 'Nadpis stránky a u kurzu rámeček s cenou jsou vždycky na svém místě, skrýt ani posunout nejdou.',
  },
  {
    nazev: 'Vrátit předchozí podobu',
    kroky: [
      'Na stránce klepni na <b>Historie</b>.',
      'Tlačítkem <b>Prohlédnout</b> si starší verzi otevřeš vedle.',
      'U správné verze klepni na <b>Vrátit tuhle podobu</b>. Uloží se jako koncept.',
      'Zkontroluj náhled a klepni na <b>Zveřejnit</b>.',
    ],
    tip: 'Když chceš jen zahodit změny, které ještě nejsou na webu, stačí <b>Zahodit změny</b>.',
  },
  {
    nazev: 'Založit nový kurz',
    kroky: [
      'V <a href="/admin/kurzy" data-odkaz>Nabídce</a> klepni na <b>Nový kurz</b> a vyplň název, krátký popis, cenu a požadavky.',
      'Na kartě kurzu nahraj fotky a ulož je. První fotka se ukáže v přehledu kurzů i nahoře na stránce.',
      'V sekci <a href="/admin/stranky" data-odkaz>Stránky</a> otevři stránku nového kurzu.',
      'Doplň podrobné texty a vlastní části a klepni na <b>Zveřejnit</b>.',
      'Klepni na <b>Kurz v Nabídce</b>, zapni <b>Zveřejnit na webu</b> a ulož. Do té doby kurz na webu nikdo neuvidí.',
      'V <a href="/admin/terminy" data-odkaz>Termínech</a> vypiš první termín.',
    ],
  },
  {
    nazev: 'Změnit text, který je u všech kurzů stejný',
    kroky: [
      'Otevři <a href="/admin/stranky/kurzy-spolecne" data-odkaz>Společné texty kurzů</a>.',
      'Uprav nadpis, tlačítko nebo text formuláře a klepni na <b>Zveřejnit</b>. Změní se u všech kurzů najednou.',
      'Když má mít jeden kurz jiné znění, napiš ho do stejného pole na stránce toho kurzu.',
      'Ke společnému textu se vrátíš tím, že pole u kurzu zase smažeš.',
    ],
  },
  {
    nazev: 'Změnit adresu kurzu',
    kroky: [
      'Na stránce kurzu klepni na <b>Změnit adresu</b>.',
      'Napiš novou adresu. Háčky, čárky a mezery se upraví samy.',
      'Potvrď tlačítkem <b>Změnit</b>. Platí to hned, na zveřejnění se nečeká.',
    ],
    tip: 'Staré odkazy a letáky fungují dál, přesměrují na novou adresu.',
  },
];

const JINDE = [
  ['Ceny, limity, názvy a krátké popisy', '/admin/kurzy', 'Nabídka'],
  ['Termíny a volná místa', '/admin/terminy', 'Termíny'],
  ['Fotky ve fotogalerii', '/admin/galerie', 'Fotogalerie'],
  ['Telefon, e-mail a souhlasy u formulářů', '/admin/nastaveni', 'Nastavení'],
];

export function vykresliNavod(koren) {
  koren.innerHTML = `
    <a class="btn btn--obrys btn--maly" href="/admin/stranky" data-odkaz style="margin-bottom:14px">← Všechny stránky</a>
    <h1 class="nadpis" style="margin-bottom:10px">Jak upravovat stránky</h1>
    <p class="sekce__napoveda" style="margin-bottom:16px">
      Vyber, co chceš udělat. Dokud neklepneš na Zveřejnit, návštěvníci nic nepoznají, takže si všechno můžeš v klidu vyzkoušet.
    </p>
    ${UKOLY.map(({ nazev, kroky, tip }, i) => `<details class="sekce editor__sekce navod"${i === 0 ? ' open' : ''}>
      <summary><span class="editor__nazev navod__nazev">${nazev}</span></summary>
      <ol class="navod__kroky">${kroky.map(krok).join('')}</ol>
      ${tip ? `<p class="sekce__napoveda">${tip}</p>` : ''}
    </details>`).join('')}
    <h2 class="sekce__nadpis" style="margin:26px 0 10px">Co se mění jinde</h2>
    <div class="seznam-karty">${JINDE.map(([co, kam, nazev]) => `
      <a class="radek" href="${kam}" data-odkaz>
        <span class="radek__nazev">${nazev}</span>
        <span class="radek__meta" style="display:block">${co}</span>
      </a>`).join('')}</div>`;
}
