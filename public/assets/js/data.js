/* ==========================================================================
   LSD — obsahová data webu
   ========================================================================== */

(function (global) {
  'use strict';

  var IMG = {
    hero:      'https://www.lsd-trip.cz/image/eshop/1512969318_image_gopr3595_00_00_49_00_49.jpg',
    tandem:    'https://www.lsd-trip.cz/image/eshop/1512893393_image_img_5635ab.jpeg',
    tandemCam: 'https://www.lsd-trip.cz/image/eshop/1512969318_image_gopr3595_00_00_49_00_49.jpg',
    iaff:      'https://www.lsd-trip.cz/image/carousel/1652266303_1_image_28350.jpg',
    zv:        'https://www.lsd-trip.cz/image/carousel/1512896173_1_image_zv2.jpg'
  };

  var GAL = [
    '1696490824_image_vlcsnap-2023-09-23-16h51m19s209.png',
    '1696490816_image_vlcsnap-2023-09-23-16h46m51s665.png',
    '1696490807_image_vlcsnap-2023-09-23-16h35m47s333.png',
    '1696490793_image_vlcsnap-2023-09-23-16h32m56s778.png',
    '1696490745_image_vlcsnap-2023-09-23-16h31m16s031.png',
    '1696490733_image_vlcsnap-2023-09-23-16h28m39s835.png',
    '1696490725_image_vlcsnap-2023-09-23-16h27m22s452.png',
    '1696490715_image_vlcsnap-2023-09-23-16h25m54s629.png',
    '1696490704_image_vlcsnap-2023-09-23-16h23m56s545.png',
    '1696490696_image_vlcsnap-2023-09-23-16h23m23s758.png'
  ].map(function (f) { return 'https://www.lsd-trip.cz/image/gallery/' + f; });

  var NAV = [
    { label: 'Tandem',   route: 'tandem'   },
    { label: 'Kurzy',    route: 'kurzy'    },
    { label: 'Kalendář', route: 'kalendar' },
    { label: 'Galerie',  route: 'galerie'  },
    { label: 'O nás',    route: 'onas'     },
    { label: 'FAQ',      route: 'faq'      },
    { label: 'Kontakt',  route: 'kontakt'  }
  ];

  var NEWS = [
    { title: 'Jihlava 4. — 6. 9. 2026', text: 'Teorie ZV v pátek od 10:00, start ve 13:30. Sobota starty 7:30 — 15:00 (15:30 seskok Křižanov), neděle od 9:00.', img: 'https://www.lsd-trip.cz/image/news/1787649526_1_image_srpen1.jpg' },
    { title: 'Jihlava 21. — 23. 8. 2026', text: 'Výcvik teorie v pátek od 10:00, seskoky od 14:00. Provoz sobota a neděle od 8:30.', img: 'https://www.lsd-trip.cz/image/news/1786465737_1_image_bc527bf2-415c-40dc-a6b9-db69180468aa.jpg' },
    { title: 'Jihlava 7. — 9. 8. 2026', text: 'ZV teorie v pátek od 10:00, start ve 14:00. Sobota a neděle od 8:30.', img: 'https://www.lsd-trip.cz/image/news/1785300889_1_image_vlcsnap-2026-07-28-17h53m57s259.jpg' }
  ];

  var TANDEM_STEPS = [
    { n: '01', title: 'Příjezd a papíry', text: 'Na letišti se ohlásíš u rezervací, podepíšeš prohlášení a dozvíš se čas svého startu.' },
    { n: '02', title: 'Instruktáž', text: 'Patnáct minut s instruktorem: poloha těla, výskok, otevření padáku, přistání.' },
    { n: '03', title: 'Postroj a nástup', text: 'Oblečeme ti postroj, zkontrolujeme upnutí a nasedáš do letadla. Výstup na 4 000 m trvá cca 15 minut.' },
    { n: '04', title: 'Volný pád', text: 'Padesát sekund, 200 km/h. Pak instruktor otevře padák a přijde ticho.' },
    { n: '05', title: 'Přistání a video', text: 'Pět minut plachtění nad Vysočinou, měkké přistání na nohy a předání videa.' }
  ];

  var TANDEM_SKUPINA = {
    title: 'Skupina 5+ osob', price: '−10 %',
    note: 'Firemní akce a oslavy, vlastní blok na letišti. Slevu domluvíme telefonem.'
  };

  var TEAM = [
    { name: 'Kateřina Fojtová', role: 'Zakladatelka spolku od 2009', bio: 'Vedení, plánování a vyjasňování cílů týmu. Stará se o to, abyste se u nás cítili skvěle.', img: '1372779154_image_jeseniky-2010-016.jpg' },
    { name: 'Markéta Svobodová', role: 'Instruktorka parašutismu, kameramanka', bio: 'Kategorie D, oprávnění H a H-AFF, trenérka I. a II. stupně. Na kontě 1200+ seskoků.', img: '1396448517_image_p1090735.jpg' },
    { name: 'Pavel „Líza“ Linhart', role: 'Instruktor parašutismu, kameraman', bio: 'Nejmladší člen týmu. Držitel kategorie D a speciálního oprávnění H.', img: '1434792026_image_liza.jpg' },
    { name: 'Eva Nováková', role: 'Parašutistka, balička, rezervace tandemů', bio: 'Se spolkem spolupracuje od roku 2015. Většinou právě ona ti potvrdí termín.', img: '1475007122_image_080.jpg' },
    { name: 'Andrea Průchová', role: 'Parašutistka, programová koordinátorka', bio: 'Ve spolku od 2012. Skákání i balení padáků. Momentálně žije na Bali.', img: '1470664660_image_13394115_10209817739028824_3442450487870716424_n.jpg' },
    { name: 'Pavlína Streichsbierová', role: 'Střihačka videí', bio: 'Stará se o stříhání tandemových videí — díky ní má seskok i pořádnou dohru.', img: '1469002345_image_img_7829--copy.jpg' }
  ].map(function (m) {
    return { name: m.name, role: m.role, bio: m.bio, img: 'https://www.lsd-trip.cz/image/member/' + m.img };
  });

  var FAQ = [
    { q: 'Musím mít nějakou zkušenost?', a: 'Ne. Na tandemový seskok stačí přijít — vše potřebné se dozvíš při instruktáži přímo na letišti. Zvládají to i lidé, kteří nikdy neletěli.' },
    { q: 'Jaký je váhový a věkový limit?', a: 'Na tandem do 110 kg a od 8 let, na kurzy do 100 kg a od 15 let. Do 18 let je potřeba písemný souhlas obou rodičů nebo zákonných zástupců. U tandemu se od 90 kg připlácí, částku uvidíš v rezervaci.' },
    { q: 'Co když bude špatné počasí?', a: 'Provoz závisí na počasí. Pokud se neskáče, termín přesuneme bez jakéhokoli poplatku — o startu informujeme SMS den předem.' },
    { q: 'Jak dlouho jsem na letišti?', a: 'U tandemu dvě až tři hodiny včetně čekání a předání videa. U základního kurzu jde o 48 hodin výuky rozdělených do dnů.' },
    { q: 'Můžu mít s sebou doprovod?', a: 'Ano a rádi. Doprovod má na letiště vstup zdarma a seskok pěkně vidí ze země.' },
    { q: 'Kdy dostanu video?', a: 'Sestříhané video z tandemu ti předáme ještě týž den, případně posíláme odkaz ke stažení do 48 hodin.' },
    { q: 'Jak funguje dárkový poukaz?', a: 'Objednáš ho na webu a po zaplacení si ho otevřeš, vytiskneš nebo uložíš do PDF. Termín si obdarovaný vybere sám a kód z poukazu zadá do přihlášky.' },
    { q: 'Je seskok pojištěný?', a: 'Ano, každý účastník je pojištěn v rámci provozu spolku. Doporučujeme si ověřit i vlastní cestovní pojištění pro adrenalinové sporty.' }
  ];

  var FILTERS = ['Vše', 'Volná místa'];

  global.LSD_DATA = {
    IMG: IMG,
    GAL: GAL,
    NAV: NAV,
    NEWS: NEWS,
    TANDEM_STEPS: TANDEM_STEPS,
    TANDEM_SKUPINA: TANDEM_SKUPINA,
    TEAM: TEAM,
    FAQ: FAQ,
    FILTERS: FILTERS
  };
})(window);
