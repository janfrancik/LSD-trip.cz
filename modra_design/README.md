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

## Původ obrázků

Majitelka 28. 12. 2026 vybrala jako finální vzhled přesně původní předlohu, jen
s modrožlutým letadlem OK-AJH místo bílého. Obrázky jsou proto vyříznuté přímo
z předlohy, kterou vytvořila umělá inteligence (Gemini, 1530 × 2720 px).
**Lidé na nich nejsou skuteční zákazníci ani členové LSD.** Před ostrým spuštěním
je potřeba rozhodnout, které fotky nahradit skutečnými, hlavně ve Fotogalerii.

| Soubor | Původ |
| --- | --- |
| `uvod.webp` | předloha bez textu, letadla a dráhy, po stranách prodloužená pro široké obrazovky |
| `skokan.webp`, `tandem.webp`, `priprava.webp`, `volny-pad.webp`, `pristani.webp`, `galerie-1`, `-2`, `-4` | výřezy z předlohy |
| `kurzy.webp` | výřez z předlohy, letadlo v pozadí přebarvené na modrožluté |
| `letadlo.webp` | skutečné OK-AJH, výřez z fotky `1653462816_image_unadjustednonraw_thumb_3555.jpg` překreslený do stylu předlohy |
| `let.webp` | obloha a parašutista z předlohy, letadlo z téže fotky OK-AJH |
| `galerie-3.webp` | skutečná fotka, výřez z téže fotky OK-AJH |

Výřezy z předlohy jsou malé (kroky jen asi 200 px), na jemných displejích proto
nejsou úplně ostré. Práva k fotce letadla má majitelka teprve potvrdit.

`pinupka.webp` je kresba z `public/assets/img/pinup.png`. Text, který byl součástí
obrázku, je na stránce jako HTML; samotná kresba je beze změny. Autora a práva ke
kresbě má majitelka teprve potvrdit.

`logo.webp` je `public/assets/img/logo-mark.png` přebarvené na tmavě modrou.
