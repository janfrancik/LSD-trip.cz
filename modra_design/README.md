# Světle modrý návrh úvodní stránky

Statický náhled pro majitelku na `/modra-design/`. **Tohle není produkce:** web
zůstává v `public/`, z něj na návrh nic neodkazuje a stránka má `noindex`.

## Obsah složky

```
index.html             celá stránka včetně kreseb v SVG
assets/css/style.css   styly, zlomy 760 / 1085 / 1240 px
assets/js/app.js       mraky, dokreslování dráhy, výškoměr, zvětšení fotek, přepínač
assets/js/rezim.js     den nebo noc před prvním vykreslením
assets/img/            zmenšené fotky a logo ve WebP
assets/fonts/          Fredoka (nadpisy) a Archivo (texty), licence SIL OFL
```

Fredoka v originále nemá ř, ů, ě, č, ď, ť, ň. Soubory `fredoka-cz-*.woff2` je mají
doplněné skriptem `scripts/dopln-cestinu-fredoka.py`.

Tlačítka a menu vedou na stránky současného webu, sám návrh nic neprodává.

## Den a noc

Přepínač v hlavičce nastaví na `<html>` atribut `data-rezim` a volbu uloží do
`localStorage` pod klíčem `lsd-rezim`. První návštěva i stránka bez JavaScriptu
jsou denní. Barvy obou režimů jsou v proměnných na začátku `style.css`, noční
úpravy kreseb na jeho konci. `rezim.js` je zvlášť, protože musí běžet před
vykreslením a vložený skript zakazuje bezpečnostní politika webu.

Noc je nálada stránky, ne nabídka: web nikde netvrdí, že LSD pořádá noční seskoky.

## Původ obrázků

Majitelka 28. 12. 2026 vybrala jako finální vzhled přesně původní předlohu, jen
s modrožlutým letadlem OK-AJH místo bílého. Předlohu vytvořila umělá inteligence
(Gemini, 1530 × 2720 px). Karty, kroky a galerie mají od 30. 12. 2026 skutečné
fotky z alba LSD, které vybral Jan; majitelka je má na této stránce odsouhlasit.

| Soubor | Původ |
| --- | --- |
| `uvod.webp` | předloha bez textu, letadla a dráhy, po stranách prodloužená pro široké obrazovky |
| `uvod-noc.webp` | `uvod.webp` přebarvený na noc, s měsícem a hvězdami; dvojice je na stejném místě |
| `skokan.webp` | výřez z předlohy |
| `letadlo.webp` | skutečné OK-AJH, výřez z fotky `1653462816_image_unadjustednonraw_thumb_3555.jpg` překreslený do stylu předlohy |
| `*-foto.webp`, `galerie-*.webp` | skutečné fotky z alba LSD, zmenšené a oříznuté |

Práva k fotce letadla má majitelka teprve potvrdit.

`pinupka.webp` je kresba z `public/assets/img/pinup.png`. Text, který byl součástí
obrázku, je na stránce jako HTML; samotná kresba je beze změny. Autora a práva ke
kresbě má majitelka teprve potvrdit.

`logo.webp` je `public/assets/img/logo-mark.png` přebarvené na tmavě modrou.
