# Světle modrý návrh úvodní stránky

Statický náhled pro majitelku na `/modra-design/`. **Tohle není produkce:** web
zůstává v `public/`, z něj na návrh nic neodkazuje a stránka má `noindex`.

## Obsah složky

```
index.html             celá stránka včetně kreseb v SVG
assets/css/style.css   styly, zlomy 760 / 1085 / 1240 px
assets/js/app.js       mraky, dokreslování dráhy, výškoměr, zvětšení fotek
assets/img/            zmenšené fotky a logo ve WebP
assets/fonts/          Fredoka (nadpisy) a Archivo (texty), licence SIL OFL
```

Fredoka v originále nemá ř, ů, ě, č, ď, ť, ň. Soubory `fredoka-cz-*.woff2` je mají
doplněné skriptem `scripts/dopln-cestinu-fredoka.py`.

Tlačítka a menu vedou na stránky současného webu, sám návrh nic neprodává.

## Původ fotek

Všechny fotky jsou ze starého webu lsd-trip.cz a práva k nim má majitelka teprve
potvrdit. V nejlepší dostupné kvalitě mají 800 px na delší straně.

| Soubor | Místo na stránce | Původní soubor (album) |
| --- | --- | --- |
| `hero-tandem.webp` | úvod, výřez bez pozadí | `1686813095_image_mai3.jpeg` (Jihlava 26.–28. 5.) |
| `tandem.webp` | karta Tandem | `1512969318_image_gopr3595_00_00_49_00_49.jpg` (e-shop) |
| `kurzy.webp` | karta Kurzy | `1685887889_image_dsc_3076.jpg` (Jihlava 26.–28. 5.) |
| `priprava.webp` | Příprava | `1659179809_image_img_4750.jpg` (Jihlava 22.–24. 7.) |
| `let.webp` | Let | `1670590588_image_vlcsnap-2022-10-09-09h26m58s998.png` (Jihlava 7.–9. 10.) |
| `volny-pad.webp` | Volný pád | `1692250008_image_img_9064_edit.jpg` (11.–13. 8.) |
| `pristani.webp` | Přistání | `1655889651_image_snímek-obrazovky-2022-06-22-v 9.34.25.png` (Jihlava 17.–19. 6.) |
| `galerie-1.webp` | Fotogalerie | `1692250103_image_img_9631_edit.jpg` (11.–13. 8.) |
| `galerie-2.webp` | Fotogalerie | `1692250053_image_img_9356_edit.jpg` (11.–13. 8.) |
| `galerie-3.webp` | Fotogalerie | `1670591049_image_vlcsnap-2022-10-09-09h33m46s044.png` (Jihlava 7.–9. 10.) |
| `galerie-4.webp` | Fotogalerie | `1660281759_image_vlcsnap-2022-08-08-19h02m47s565.png` (Klatovy 2022) |

`pinupka.webp` je kresba z `public/assets/img/pinup.png`. Text, který byl součástí
obrázku, je na stránce jako HTML; samotná kresba je beze změny. Autora a práva ke
kresbě má majitelka teprve potvrdit.

`logo.webp` je `public/assets/img/logo-mark.png` přebarvené na tmavě modrou.
