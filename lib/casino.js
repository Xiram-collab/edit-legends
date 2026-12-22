// Casino : machine à sous, plus ou moins et pubs simulées.
// Tout est tiré et compté ici, côté serveur : la page ne fait qu'afficher le résultat.
const G = require('./game');

const DEF = {
  BETS: [10, 25, 50, 100, 250, 500, 1000],
  INS_MAX: 1000000,       // crédits maximum dans la machine
  // gain = mise × multiplicateur. T3 = 3 cartes de la même rareté (Commun .. Mythique), T2 = 2 cartes de la même rareté
  T3: [2, 3, 6, 15, 48, 150],
  T2: [1.1, 1.3, 1.6, 2.5, 5, 10],  // toute paire rapporte PLUS que la mise
  C2: 1.5,                  // 2 trèfles + n'importe quoi
  FREE: 8,                // 3 trèfles = tours gratuits
  // chance de chaque rareté sur un rouleau : SPLO pour les grosses mises, SPHI pour les petites (plus de chance)
  // mêmes chances quelle que soit la mise (rendu ~93 %)
  SPLO: [0.3253, 0.2342, 0.1686, 0.1214, 0.0874, 0.0631],
  SPHI: [0.3253, 0.2342, 0.1686, 0.1214, 0.0874, 0.0631],
  CL: { lo: 0.22, hi: 0.22 }, // chance d'un trèfle — au total ≈ 46 % des tours rapportent plus que la mise, 3 trèfles ≈ 1 sur 41, retour ≈ 98 %
  CL3: 0.5,               // chance du 3e trèfle quand les 2 premiers rouleaux en ont un
  HL_MARGE: 0.95,         // plus ou moins : cote = marge / chance
  HL_MAX: 1000000,
  HL_COTE_MAX: 10,
  ADS: { coins: 100, max: 5, n: 3, sec: 5 },
  // ---- version test (mode test du propriétaire) ----
  HOLO_P: 0.06,           // chance d'un symbole Holo sur chaque rouleau
  HOLO_2: 5,              // 2 Holos = gain fixe mise × 5
  HOLO_3: 50,             // 3 Holos = gain fixe mise × 50
  SCR_COST: [20, 50, 100, 250],          // prix d'un ticket à gratter (en jetons)
  SCR_P: [0.15, 0.109, 0.05, 0.03, 0.01, 0.001],   // chance de 3 symboles identiques (Commun .. Mythique) : rendu 96,8 %, le même que la machine à sous
  SCR_M: [1, 2, 3, 5, 20, 100],                   // gain = prix × multiplicateur (en Coins)
};

function cfgOf(over) {
  const c = JSON.parse(JSON.stringify(DEF));
  if (over && typeof over === 'object') {
    const arr = (k, n) => { if (Array.isArray(over[k]) && over[k].length === n && over[k].every((x) => Number.isFinite(+x) && +x >= 0)) c[k] = over[k].map(Number); };
    arr('T3', 6); arr('T2', 6); arr('SPLO', 6); arr('SPHI', 6);
    if (Number.isFinite(+over.C2) && +over.C2 >= 0) c.C2 = +over.C2;
    if (over.CL && Number.isFinite(+over.CL.lo) && Number.isFinite(+over.CL.hi)) c.CL = { lo: clamp(+over.CL.lo, 0.01, 0.4), hi: clamp(+over.CL.hi, 0.01, 0.4) };
    if (Number.isFinite(+over.HL_MARGE)) c.HL_MARGE = clamp(+over.HL_MARGE, 0.5, 1);
    if (over.ADS) { const a = over.ADS; if (Number.isFinite(+a.coins)) c.ADS.coins = clamp(Math.round(+a.coins), 0, 10000); if (Number.isFinite(+a.max)) c.ADS.max = clamp(Math.round(+a.max), 0, 50); }
  }
  ['SPLO', 'SPHI'].forEach((k) => { const t = c[k].reduce((a, b) => a + b, 0) || 1; c[k] = c[k].map((x) => x / t); });
  return c;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const luck = (b) => clamp(1 - Math.log10(Math.max(10, b) / 10) / 2, 0, 1);
const pClover = (c, b) => c.CL.lo + (c.CL.hi - c.CL.lo) * luck(b);
const probs = (c, b) => { const L = luck(b); return c.SPLO.map((x, k) => x + (c.SPHI[k] - x) * L); };

function reel(c, b, rand, pc) {
  if (rand() < (pc == null ? pClover(c, b) : pc)) return 6;
  const P = probs(c, b); let t = rand();
  for (let k = 0; k < 6; k++) { t -= P[k]; if (t < 0) return k; }
  return 5;
}
// multiplicateur d'un tirage (sans les 3 trèfles)
function mult(c, res) {
  const cl = res.filter((r) => r === 6).length;
  if (cl === 2) return c.C2;
  const cnt = {}; res.forEach((r) => { if (r < 6) cnt[r] = (cnt[r] || 0) + 1; });
  let m = 0;
  Object.keys(cnt).forEach((r) => { if (cnt[r] === 3) m = c.T3[r]; else if (cnt[r] === 2) m = c.T2[r]; });
  return m;
}
// ---- version test : symbole Holo (7) = chaque Holo double le gain, 3 Holos = gros lot ----
function reelH(c, b, rand, pc) { if (rand() < c.HOLO_P) return 7; return reel(c, b, rand, pc); }
function multH(c, res) {
  const h = res.filter((r) => r === 7).length;
  if (!h) return mult(c, res);
  if (h === 3) return c.HOLO_3;
  if (h === 2) return c.HOLO_2;
  const rest = res.filter((r) => r !== 7);
  let m = 0;
  if (rest.length === 2) { if (rest[0] === 6 && rest[1] === 6) m = c.C2; else if (rest[0] === rest[1] && rest[0] < 6) m = c.T2[rest[0]]; }
  return m * Math.pow(2, h);
}
function rtpH(c) {   // retour exact de la machine de test (sans tours gratuits)
  const cl = c.CL.lo, ph = c.HOLO_P, P = c.SPLO.map((x) => x * (1 - cl) * (1 - ph)).concat([cl * (1 - ph), ph]);
  let r = 0; for (let a = 0; a < 8; a++) for (let d = 0; d < 8; d++) for (let e = 0; e < 8; e++) { if (a === 6 && d === 6 && e === 6) continue; r += P[a] * P[d] * P[e] * multH(c, [a, d, e]); }
  return r;
}
// tour gagnant = 3 trèfles ou gain plus grand que la mise
const isWin = (c, res) => res.every((r) => r === 6) || mult(c, res) > 1;
// chance exacte d'un tour gagnant
const wpCache = new WeakMap();
function winProb(c) {
  if (wpCache.has(c)) return wpCache.get(c);
  const cl = c.CL.lo, c3 = c.CL3 == null ? cl : c.CL3, P = c.SPLO.map((x) => x * (1 - cl)).concat([cl]), P3 = c.SPLO.map((x) => x * (1 - c3)).concat([c3]);
  let w = 0;
  for (let a = 0; a < 7; a++) for (let d = 0; d < 7; d++) for (let e = 0; e < 7; e++) { const pr = P[a] * P[d] * (a === 6 && d === 6 ? P3 : P)[e]; if (isWin(c, [a, d, e])) w += pr; }
  wpCache.set(c, w); return w;
}
// retour au joueur (en tenant compte des tours gratuits), calcul exact
function rtp(c, b) {
  const cl = pClover(c, b), c3 = c.CL3 == null ? cl : c.CL3, P = probs(c, b).map((x) => x * (1 - cl)).concat([cl]), P3 = probs(c, b).map((x) => x * (1 - c3)).concat([c3]);
  let r = 0, hit = 0;
  for (let a = 0; a < 7; a++) for (let d = 0; d < 7; d++) for (let e = 0; e < 7; e++) {
    if (a === 6 && d === 6 && e === 6) continue;
    const pr = P[a] * P[d] * (a === 6 && d === 6 ? P3 : P)[e], m = mult(c, [a, d, e]); r += pr * m; if (m > 0) hit += pr;
  }
  const p3 = cl * cl * c3;
  return { rtp: r / (1 - c.FREE * p3), hit, p3 };
}

function cas(S) {
  if (!S.cas || typeof S.cas !== 'object') S.cas = {};
  const k = S.cas;
  k.cred = Math.max(0, Math.floor(+k.cred || 0)); k.free = Math.max(0, Math.floor(+k.free || 0)); k.fbet = Math.floor(+k.fbet || 0);
  if (!k.st) k.st = { bet: 0, won: 0, hb: 0, hw: 0, ads: 0 };
  if (!Array.isArray(k.log)) k.log = [];
  return k;
}
const err = (m) => new G.GameError(m);
const intOf = (v) => Math.floor(+v);
// derniers tirages du joueur (pour l'admin), 30 au plus
const LOG_MAX = 30;
function logIt(k, e) { k.log.push(e); if (k.log.length > LOG_MAX) k.log.splice(0, k.log.length - LOG_MAX); }

// ---------- machine à sous ----------
function slotInsert(S, v) {
  const k = cas(S); v = intOf(v);
  if (!(v >= 10)) throw err('Insère au moins 10 Coins');
  if (v > S.money) throw err('Pas assez de Coins');
  if (k.cred + v > DEF.INS_MAX) throw err('La machine est pleine');
  S.money -= v; k.cred += v;
  return { cred: k.cred };
}
function slotInsertJ(S, v) {   // version test : on insère des jetons (doublons convertis)
  const k = cas(S); v = intOf(v);
  if (!(v >= 10)) throw err('Insère au moins 10 jetons');
  if (v > (S.jet || 0)) throw err('Pas assez de jetons : convertis des doublons dans ta collection');
  if (k.cred + v > DEF.INS_MAX) throw err('La machine est pleine');
  S.jet -= v; k.cred += v;
  return { cred: k.cred, jet: S.jet };
}
function slotSpin(S, c, bet, rand, now, holo) {
  const k = cas(S); bet = intOf(bet);
  let b, free = false;
  if (k.free > 0) { free = true; k.free--; b = k.fbet || 10; }
  else {
    if (!c.BETS.includes(bet)) throw err('Mise inconnue');
    if (k.cred < bet) throw err(k.cred ? 'Pas assez de crédits pour cette mise' : 'Insère des Coins dans la machine');
    k.cred -= bet; b = bet; k.st.bet += bet;
  }
  const R = holo ? reelH : reel;
  const draw = () => { const r1 = R(c, b, rand), r2 = R(c, b, rand); return [r1, r2, R(c, b, rand, r1 === 6 && r2 === 6 && c.CL3 != null ? c.CL3 : null)]; };
  let res = draw();
  // chance personnelle réglée par l'admin (en points de %) : on décide d'abord gagné/perdu, puis on tire un résultat de ce type
  const bo = Math.max(-60, Math.min(60, +S.lk || 0));
  if (bo) {
    const want = rand() < Math.max(0.02, Math.min(0.98, winProb(c) + bo / 100));
    for (let i = 0; i < 300 && isWin(c, res) !== want; i++) res = draw();
  }
  let g = 0, won = 0;
  if (res.every((r) => r === 6)) { k.free += c.FREE; k.fbet = b; won = c.FREE; }
  else { g = Math.floor(b * (holo ? multH(c, res) : mult(c, res))); k.cred += g; k.st.won += g; }
  k.st.n = (k.st.n || 0) + 1; if (free) k.st.fs = (k.st.fs || 0) + 1;
  logIt(k, { t: now || Date.now(), g: 's', b, w: g, r: res.join(''), f: free ? 1 : 0, fw: won });
  return { res, gain: g, bet: b, wasFree: free, freeWon: won, cred: k.cred, free: k.free, fbet: k.fbet };
}
// ---------- crédit des jeux : on met une somme (jetons ou Coins), on joue avec, on encaisse ----------
// cj = jetons mis dans les jeux (rendus en jetons), cc = Coins mis + tous les gains (rendus en Coins)
function crd(k) { k.cj = Math.max(0, Math.floor(+k.cj || 0)); k.cc = Math.max(0, Math.floor(+k.cc || 0)); return k.cj + k.cc; }
function credInsert(S, v, coin) {
  const k = cas(S); v = intOf(v); crd(k);
  if (!(v >= 10)) throw err('Mets au moins 10 ' + (coin ? 'Coins' : 'jetons'));
  if (coin) { if (v > S.money) throw err('Pas assez de Coins'); } else if (v > (S.jet || 0)) throw err('Pas assez de jetons : vends des doublons');
  if (k.cj + k.cc + v > DEF.INS_MAX) throw err('Ton crédit est plein');
  if (coin) { S.money -= v; k.cc += v; } else { S.jet -= v; k.cj += v; }
  return { cj: k.cj, cc: k.cc };
}
// paie une mise avec le crédit : les jetons d'abord, puis les Coins. Renvoie 'j', 'c' ou 'jc'
function credPay(k, b) {
  if (crd(k) < b) throw err('Plus assez de crédit : ajoute des jetons ou des Coins');
  const fj = Math.min(k.cj, b); k.cj -= fj; k.cc -= b - fj;
  return fj === b ? 'j' : fj ? 'jc' : 'c';
}
function credCash(S) {
  const k = cas(S); crd(k);
  if (k.free > 0) throw err('Joue d\'abord tes tours gratuits');
  if (!k.cj && !k.cc) throw err('Rien à encaisser');
  const j = k.cj, c = k.cc; S.jet = (S.jet || 0) + j; S.money += c; k.cj = 0; k.cc = 0;
  return { cashed: c, cashedJet: j, cj: 0, cc: 0 };
}
function slotCash(S) {
  const k = cas(S);
  if (k.free > 0) throw err('Joue d\'abord tes tours gratuits');
  const g = k.cred; if (!g) throw err('Rien à encaisser');
  S.money += g; k.cred = 0;
  return { cashed: g, cred: 0 };
}

// ---------- plus ou moins (par rareté) ----------
const rarP = (RAR) => { const t = RAR.reduce((a, r) => a + r.p, 0); return RAR.map((r) => r.p / t); };
function pools(cards) { const by = [[], [], [], [], [], []]; cards.forEach((x, i) => { if (x && x[0] !== '?' && !x[5] && by[x[2]]) by[x[2]].push(i); }); return by; }
function drawCard(cards, RAR, rand, not) {
  const P = rarP(RAR), by = pools(cards);
  let t = rand(), r = 0; for (; r < 5; r++) { t -= P[r]; if (t < 0) break; }
  while (!by[r].length && r > 0) r--;
  const L = by[r]; if (!L.length) throw err('Aucune carte');
  let i = L[Math.floor(rand() * L.length)];
  if (i === not && L.length > 1) i = L[(L.indexOf(i) + 1) % L.length];
  return i;
}
function odds(c, RAR, r) {
  const P = rarP(RAR); let hi = 0, lo = 0; P.forEach((q, k) => { if (k > r) hi += q; else if (k < r) lo += q; });
  // cote = marge / chance, mais jamais plus de ×HL_COTE_MAX : les paris très improbables paient moins (pas de ×41 ni de ×316)
  const co = (x) => (x > 0 ? Math.max(1.01, Math.min(c.HL_COTE_MAX, Math.round((c.HL_MARGE / x) * 100) / 100)) : 0);
  return { hi, lo, eq: P[r], cH: co(hi), cL: co(lo), cE: co(P[r]) };
}
function hlStart(S, c, cards, RAR, bet, rand) {
  const k = cas(S); bet = intOf(bet);
  if (k.hl) throw err('Une partie est déjà en cours');
  if (!c.BETS.includes(bet)) throw err('Mise inconnue');
  if (S.money < bet) throw err('Pas assez de Coins');
  S.money -= bet; k.st.hb += bet;
  k.hl = { cur: drawCard(cards, RAR, rand), pot: bet, bet, n: 0 };
  return { hl: k.hl };
}
function hlGuess(S, c, cards, RAR, d, rand, now) {
  const k = cas(S), h = k.hl; d = Math.sign(+d || 0);
  if (!h || !cards[h.cur]) throw err('Pas de partie en cours');
  const r = cards[h.cur][2], o = odds(c, RAR, r), co = d > 0 ? o.cH : d < 0 ? o.cL : o.cE;
  if (!co) throw err('Pari impossible');
  const nx = drawCard(cards, RAR, rand, h.cur), v = cards[nx][2];
  const ok = d > 0 ? v > r : d < 0 ? v < r : v === r;
  const prev = h.cur;
  if (ok) { h.pot = Math.min(c.HL_MAX, Math.floor(h.pot * co)); h.n++; h.cur = nx; }
  else { k.hl = null; k.st.hn = (k.st.hn || 0) + 1; logIt(k, { t: now || Date.now(), g: 'h', b: h.bet, w: 0, n: h.n + 1 }); }
  return { ok, prev, next: nx, cote: co, hl: k.hl };
}
function hlCash(S, now) {
  const k = cas(S), h = k.hl;
  if (!h) throw err('Pas de partie en cours');
  S.money += h.pot; k.st.hw += h.pot; k.hl = null; k.st.hn = (k.st.hn || 0) + 1;
  logIt(k, { t: now || Date.now(), g: 'h', b: h.bet, w: h.pot, n: h.n });
  return { cashed: h.pot };
}

// ---------- version test : ticket à gratter (payé en jetons, gain en Coins) ----------
function scratch(S, c, cost, rand, now, coin) {
  const k = cas(S); cost = intOf(cost);
  if (!c.SCR_COST.includes(cost)) throw err('Ticket inconnu');
  let src = coin ? 'c' : 'j';
  if (coin === 'cred') src = credPay(k, cost);
  else if (coin) { if (S.money < cost) throw err('Pas assez de Coins'); S.money -= cost; }
  else { if ((S.jet || 0) < cost) throw err('Pas assez de jetons : convertis des doublons dans ta collection'); S.jet -= cost; }
  let win = -1, t = rand();
  for (let r = 5; r >= 0; r--) { t -= c.SCR_P[r]; if (t < 0) { win = r; break; } }
  // grille de 9 cases : 3 fois le symbole gagnant (s'il y en a un), le reste jamais plus de 2 fois le même
  const cnt = [0, 0, 0, 0, 0, 0], grid = [];
  if (win >= 0) { for (let i = 0; i < 3; i++) grid.push(win); cnt[win] = 3; }
  while (grid.length < 9) { const r = Math.floor(rand() * 6); if (cnt[r] < 2) { cnt[r]++; grid.push(r); } }
  for (let i = grid.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [grid[i], grid[j]] = [grid[j], grid[i]]; }
  const gain = win >= 0 ? cost * c.SCR_M[win] : 0;
  if (coin === 'cred') k.cc += gain; else S.money += gain;
  k.st.scb = (k.st.scb || 0) + cost; k.st.scw = (k.st.scw || 0) + gain; k.st.scn = (k.st.scn || 0) + 1;
  logIt(k, { t: now || Date.now(), g: 'g', b: cost, w: gain, r: grid.join(''), c: src });
  return { grid, win, gain, cost, jet: S.jet, cj: k.cj, cc: k.cc };
}

// ---------- pubs simulées (en attendant AdSense) ----------
function adStart(S, c, day, now) {
  const k = cas(S); if (!k.ad || k.ad.d !== day) k.ad = { d: day, n: 0, t: 0 };
  if (k.ad.n >= c.ADS.max) throw err('Tu as regardé tes ' + c.ADS.max + ' pubs du jour, reviens demain');
  k.ad.t = now;
  return { ad: k.ad };
}
function adClaim(S, c, day, now) {
  const k = cas(S), a = k.ad;
  if (!a || a.d !== day || !a.t) throw err('Lance d\'abord les pubs');
  if (now - a.t < (c.ADS.n * c.ADS.sec - 1) * 1000) throw err('Regarde les pubs jusqu\'au bout');
  if (a.n >= c.ADS.max) throw err('Tu as regardé tes ' + c.ADS.max + ' pubs du jour, reviens demain');
  a.n++; a.t = 0; S.money += c.ADS.coins; k.st.ads += c.ADS.coins;
  return { got: c.ADS.coins, ad: a };
}

// ce que la page reçoit (aucun secret : les chances sont affichées aux joueurs)
function publicCas(c) { return { BETS: c.BETS, T3: c.T3, T2: c.T2, C2: c.C2, FREE: c.FREE, SPLO: c.SPLO, SPHI: c.SPHI, CL: c.CL, CL3: c.CL3, HL_MARGE: c.HL_MARGE, HL_COTE_MAX: c.HL_COTE_MAX, ADS: c.ADS, HOLO_P: c.HOLO_P, HOLO_2: c.HOLO_2, HOLO_3: c.HOLO_3, SCR_COST: c.SCR_COST, SCR_P: c.SCR_P, SCR_M: c.SCR_M }; }

module.exports = { crd, credInsert, credPay, credCash, reelH, multH, rtpH, slotInsertJ, scratch, DEF, cfgOf, luck, winProb, isWin, pClover, probs, mult, rtp, cas, slotInsert, slotSpin, slotCash, hlStart, hlGuess, hlCash, odds, adStart, adClaim, publicCas, drawCard };
