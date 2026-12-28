# Současný web ve světle modrých barvách

Návrh k porovnání na `/modra-design-3/`. Rozložení, texty i chování jsou ze současného
webu, mění se jen barvy a úvodní obrázek. **Tohle není produkce:** web zůstává v `public/`,
nic na návrh neodkazuje a stránky mají `noindex`.

## Jak to funguje

- `index.html` je kopie hlavičky a patičky z `public/index.html`. Styl a skripty si bere
  přímo ze současného webu (`/assets/…`), takže se změny webu projeví i tady.
- `assets/css/barvy.css` se načítá po stylu webu a přepisuje barvy.
- `assets/js/nahled.js` drží odkazy uvnitř návrhu.
- Kurzy vykresluje server, obarvuje je `src/web/obarvi-kurzy.js`.

Formuláře jsou funkční: poptávka odeslaná z návrhu přijde do administrace jako každá jiná.

## Původ obrázků

`uvod.webp` a `logo.webp` jsou z [`modra_design/`](../modra_design/README.md),
`tym.webp` je `kurzy.webp` z [`modra_design_2/`](../modra_design_2/README.md).
Ostatní fotky se načítají odtamtud, odkud je bere současný web.
