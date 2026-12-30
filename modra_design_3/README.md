# Bývalý web ve světle modrých barvách

Návrh k porovnání na `/modra-design-3/`. Rozložení, texty i chování jsou z bývalého
webu, mění se jen barvy a úvodní obrázek. **Tohle není produkce:** web je v `src/web/`,
nic na návrh neodkazuje a stránky mají `noindex`.

## Jak to funguje

- `index.html` a `assets/` jsou kopie webu, jak vypadal do 30. 12. 2026.
- `assets/css/barvy.css` se načítá po stylu webu a přepisuje barvy.
- Kurzy a nákup vedou na skutečný web.

Formuláře jsou funkční: poptávka odeslaná z návrhu přijde do administrace jako každá jiná.

## Původ obrázků

`uvod.webp` a `logo.webp` jsou z `public/assets/img/`,
`tym.webp` je `kurzy.webp` z [`modra_design_2/`](../modra_design_2/README.md).
Ostatní fotky se načítají odtamtud, odkud je bral bývalý web.
