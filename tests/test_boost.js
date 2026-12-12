// Événement « chances boostées » sur la roue des runs
const C = require('../lib/config');
const G = require('../lib/game');
let ok = 0, ko = 0;
const t = (name, cond) => { if (cond) { ok++; } else { ko++; console.log('ECHEC', name); } };
const base = G.wheelWeights(null);
t('poids normaux = config', base.every((p, i) => p === C.WH[i].p));
const b = { from: '2026-12-12T15:00:00Z', to: '2026-12-12T17:00:00Z', x: 2, idx: [2, 3, 4, 8, 9] };
const w = G.wheelWeights(b);
const sum = (a) => a.reduce((x, y) => x + y, 0);
t('somme inchangée (100 %)', Math.abs(sum(w) - sum(base)) < 1e-9);
t('Mythique doublé', w[4] === base[4] * 2);
t('Holo doublée', w[9] === base[9] * 2);
t('carte au hasard réduite', w[6] < base[6] && w[6] > 0);
t('packs normaux inchangés', w[1] === base[1]);
t('pas de boost à 15h20 Paris', !G.wheelBoost(Date.parse('2026-12-12T14:20:00Z')));
t('boost actif à 16h Paris', !!G.wheelBoost(Date.parse('2026-12-12T15:00:00Z')));
t('boost actif à 17h59 Paris', !!G.wheelBoost(Date.parse('2026-12-12T16:59:00Z')));
t('pas de boost à 18h Paris', !G.wheelBoost(Date.parse('2026-12-12T17:00:00Z')));
t('pas de boost à 20h Paris', !G.wheelBoost(Date.parse('2026-12-12T19:00:00Z')));
t('boost actif à 23h59 Paris', !!G.wheelBoost(Date.parse('2026-12-12T22:59:00Z')));
t('pas de boost à minuit', !G.wheelBoost(Date.parse('2026-12-12T23:00:00Z')));
// tirage : environ 2 % de Mythique avec le boost
let r = 12345; const rand = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
let my = 0; const N = 200000; for (let i = 0; i < N; i++) if (G.wheelPick(rand, true, b) === 4) my++;
t('Mythique ≈ 2 % (' + (my / N * 100).toFixed(2) + ' %)', Math.abs(my / N - 0.02) < 0.003);
console.log('boost :', ok, 'OK,', ko, 'ECHEC');
if (ko) process.exit(1);
