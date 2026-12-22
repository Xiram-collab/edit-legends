// Pack Mythique+ (g = 10) : 5 cartes, au moins 1 Mythique (la dernière), pas forcément plus
const G = require('../lib/game');
const C = require('../lib/config');
let ok = 0, ko = 0;
const t = (n, c) => { if (c) ok++; else { ko++; console.log('ECHEC', n); } };
const cards = [];
for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) cards.push(['c' + r + k, 0, r, '', '']);
let seed = 7; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const S = G.newState ? Object.assign(G.newState(0), { wp: { 10: 200 }, opened: 0 }) : { col: {}, holo: {}, pulled: {}, wp: { 10: 200 }, opened: 0, money: 0 };
let allMyth = 0, extra = 0;
for (let i = 0; i < 200; i++) {
  const ids = G.openWaiting(S, cards, 10, rand);
  t('5 cartes', ids.length === 5);
  t('dernière Mythique', cards[ids[4]][2] === 5);
  const m = ids.filter((id) => cards[id][2] === 5).length; if (m > 1) extra++; if (m === 5) allMyth++;
}
t('packs consommés', S.wp[10] === 0);
t('comptés comme ouverts', S.opened === 200);
t('pas toujours plusieurs Mythiques', extra < 40);
t('type autorisé dans l\'admin', C.ADMIN_WP.includes(10));
console.log('mythique+ :', ok, 'OK,', ko, 'ECHEC');
if (ko) process.exit(1);
