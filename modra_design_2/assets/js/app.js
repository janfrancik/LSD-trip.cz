// Výškoměr na okraji stránky a zvětšení fotek. Bez JavaScriptu stránka funguje,
// fotky se jen otevřou samostatně.

'use strict';

let naplanovano = false;

function posunVyskomer() {
  naplanovano = false;
  const zbyvaPosunout = document.documentElement.scrollHeight - window.innerHeight;
  const klesani = zbyvaPosunout > 0 ? Math.min(1, Math.max(0, window.scrollY / zbyvaPosunout)) : 0;
  document.documentElement.style.setProperty('--klesani', klesani.toFixed(4));
}

function naplanuj() {
  if (naplanovano) return;
  naplanovano = true;
  requestAnimationFrame(posunVyskomer);
}

window.addEventListener('scroll', naplanuj, { passive: true });
window.addEventListener('resize', naplanuj);
naplanuj();

const nahled = document.querySelector('.nahled');
const nahledFotka = nahled.querySelector('img');

for (const odkaz of document.querySelectorAll('.galerie__fotky a')) {
  odkaz.addEventListener('click', (udalost) => {
    udalost.preventDefault();
    nahledFotka.src = odkaz.href;
    nahledFotka.alt = odkaz.querySelector('img').alt;
    nahled.showModal();
  });
}

nahled.addEventListener('click', (udalost) => {
  if (udalost.target === nahled || udalost.target === nahledFotka) nahled.close();
});
