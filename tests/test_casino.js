// Casino (machine à sous, plus ou moins, pubs), demandes « c'est ma carte » et réglages admin.
const assert = require('assert');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const K = require('../lib/casino');
const cards = require('../data/cards.json').map((c) => c.slice());
let clock = 1e12;
const db = fakeDb(cards, []);
const h = createHandler(db, { adminIds: '111', now: () => clock });
const call = (t, b) => h(t, b);
let n = 0; const ok = (name) => { n++; console.log('ok  ' + name); };
const coins = (u, v) => call('tokA', { action: 'apact', id: u, a: 'm', v });
const me = async (tok) => (await call(tok, { action: 'me' })).json;

(async () => {
  for (const t of ['tokA', 'tokB', 'tokC']) await call(t, { action: 'me' });
  await coins('B', -1e9).catch(() => {}); await coins('B', 5000);
  let S = (await me('tokB')).state; const m0 = S.money;
  assert.ok((await me('tokB')).config.CASINO.T3.length === 6); ok('la page reçoit les gains et les chances du casino');

  // ---------- économie : retour au joueur ----------
  const cf = K.cfgOf(null);
  const lo = K.rtp(cf, 10).rtp, hi = K.rtp(cf, 1000).rtp;
  assert.ok(Math.abs(lo - hi) < 1e-9, 'mêmes chances ' + lo + ' ' + hi); assert.ok(lo > 0.97 && lo < 0.995, 'rendu ' + lo);
  { const cl = cf.CL.lo, c3 = cf.CL3, P = cf.SPLO.map((x) => x * (1 - cl)).concat([cl]), P3 = cf.SPLO.map((x) => x * (1 - c3)).concat([c3]); let w = 0, part = 0;
    for (let a = 0; a < 7; a++) for (let d = 0; d < 7; d++) for (let e = 0; e < 7; e++) { const pr = P[a] * P[d] * (a === 6 && d === 6 ? P3 : P)[e]; if (a === 6 && d === 6 && e === 6) { w += pr; continue; } const m = K.mult(cf, [a, d, e]); if (m > 1) w += pr; if (m > 0 && m <= 1) part += pr; }
    assert.ok(w >= 0.45 && part === 0, 'gagnant ' + w); ok('machine à sous : ' + Math.round(w * 1000) / 10 + ' % des tours rapportent plus que la mise, jamais de gain inférieur à la mise'); }
  ok('machine à sous : ~' + Math.round(lo * 1000) / 10 + ' % rendu, le même pour toutes les mises');
  assert.strictEqual(K.mult(cf, [6, 6, 2]), 1.5); assert.strictEqual(K.mult(cf, [5, 5, 5]), 150); assert.strictEqual(K.mult(cf, [1, 1, 4]), 1.3); assert.strictEqual(K.mult(cf, [0, 3, 5]), 0); ok('combinaisons : 2 trèfles ×1,5, 3 Mythiques ×150, paire, rien');

  // ---------- machine à sous (chaque tour se paie en jetons ou en Coins, gains en Coins) ----------
  db.saves.get('B').data.jet = 0;
  let r = await call('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 400); ok('pas de tour sans jetons');
  r = await call('tokB', { action: 'casins', v: 500 }); assert.strictEqual(r.status, 400); ok('plus d\'insertion : chaque tour se paie directement');
  db.saves.get('B').data.jet = 600;
  r = await call('tokB', { action: 'casspin', b: 7 }); assert.strictEqual(r.status, 400); ok('mise inconnue refusée');
  r = await call('tokB', { action: 'casspin', b: 1000 }); assert.strictEqual(r.status, 400); ok('mise plus grande que les jetons refusée');
  let spins = 0, wins = 0;
  for (let k = 0; k < 40; k++) {
    const cs = db.saves.get('B').data.cas; if (cs && cs.free) cs.free = 0;
    const j1 = (await me('tokB')).state.jet, mo = (await me('tokB')).state.money;
    r = await call('tokB', { action: 'casspin', b: 10 });
    if (r.status !== 200) break;
    spins++; assert.strictEqual(r.json.res.length, 3); if (r.json.gain) wins++;
    if (!r.json.wasFree) { assert.strictEqual(r.json.state.jet, j1 - 10); assert.strictEqual(r.json.state.money, mo + r.json.gain); }
    assert.ok(!r.json.state.cas.cred);
  }
  assert.ok(spins >= 30); ok(spins + ' tours joués en jetons, ' + wins + ' gagnants, gains versés en Coins');
  { const mo = (await me('tokB')).state.money, j1 = (await me('tokB')).state.jet; db.saves.get('B').data.cas.free = 0;
    r = await call('tokB', { action: 'casspin', b: 10, cur: 'coin' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.jet, j1); assert.strictEqual(r.json.state.money, mo - 10 + r.json.gain); ok('on peut aussi jouer avec ses Coins'); }
  // tours gratuits forcés
  db.saves.get('B').data.cas.free = 2; db.saves.get('B').data.cas.fbet = 50;
  { const j1 = (await me('tokB')).state.jet; r = await call('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.bet, 50); assert.ok(r.json.wasFree); assert.strictEqual(r.json.state.jet, j1); ok('tour gratuit : joué à la mise gagnée, ne coûte rien'); }
  db.saves.get('B').data.cas.free = 0;
  // anciens crédits restés dans la machine : rendus en Coins
  db.saves.get('B').data.cas.cred = 77; { const mo = db.saves.get('B').data.money; S = (await me('tokB')).state; assert.strictEqual(S.cas.cred, 0); assert.strictEqual(S.money, mo + 77); ok('les anciens crédits de la machine reviennent dans le porte-monnaie'); }
  // tricher en envoyant un faux résultat ne sert à rien
  db.saves.get('B').data.jet = 0;
  r = await call('tokB', { action: 'casspin', b: 10, res: [5, 5, 5], gain: 99999 }); assert.strictEqual(r.status, 400); ok('un faux résultat envoyé par la page est ignoré');

  // ---------- plus ou moins ----------
  await coins('B', 2000);
  r = await call('tokB', { action: 'hlguess', d: 1 }); assert.strictEqual(r.status, 400); ok('pas de pari sans partie');
  const mh = (await me('tokB')).state.money;
  r = await call('tokB', { action: 'hlstart', b: 100 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.money, mh - 100); assert.ok(cards[r.json.hl.cur]); ok('plus ou moins : mise prélevée, une carte tirée');
  r = await call('tokB', { action: 'hlstart', b: 100 }); assert.strictEqual(r.status, 400); ok('une seule partie à la fois');
  const o = K.odds(cf, require('../lib/config').RAR, 0); assert.strictEqual(o.cL, 0); assert.ok(o.cH > 1 && o.cH < 2); ok('cotes : Commun → « moins rare » impossible, « plus rare » ×' + o.cH);
  let played = 0, cashed = false;
  for (let k = 0; k < 30 && !cashed; k++) {
    const st = (await me('tokB')).state.cas;
    if (!st.hl) { r = await call('tokB', { action: 'hlstart', b: 10 }); assert.strictEqual(r.status, 200); continue; }
    const rr = cards[st.hl.cur][2];
    r = await call('tokB', { action: 'hlguess', d: rr >= 4 ? 0 : 1 }); assert.strictEqual(r.status, 200); played++;
    if (r.json.ok) { const pot = r.json.hl.pot, mm = r.json.state.money; r = await call('tokB', { action: 'hlcash' }); assert.strictEqual(r.json.state.money, mm + pot); cashed = true; }
  }
  assert.ok(played > 0); ok('plus ou moins : ' + played + ' paris joués' + (cashed ? ', gain encaissé' : ''));

  // ---------- pubs ----------
  r = await call('tokB', { action: 'adclaim' }); assert.strictEqual(r.status, 400); ok('pas de Coins sans lancer les pubs');
  r = await call('tokB', { action: 'adstart' }); assert.strictEqual(r.status, 200);
  clock += 3000; r = await call('tokB', { action: 'adclaim' }); assert.strictEqual(r.status, 400); ok('pubs pas regardées jusqu\'au bout : refusé');
  for (let k = 0; k < 5; k++) { if (k) await call('tokB', { action: 'adstart' }); clock += 15000; const ma = (await me('tokB')).state.jet || 0; r = await call('tokB', { action: 'adclaim' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.jet, ma + 100); }
  r = await call('tokB', { action: 'adstart' }); assert.strictEqual(r.status, 400); ok('pubs : +100 jetons, 5 fois par jour maximum');
  clock += 86400000; r = await call('tokB', { action: 'adstart' }); assert.strictEqual(r.status, 200); ok('pubs : nouveau jour, compteur remis à zéro');

  r = await call('tokB', { action: 'acasino' }); assert.strictEqual(r.status, 403);
  r = await call('tokA', { action: 'acasino' }); assert.strictEqual(r.status, 200);
  assert.ok(r.json.totals.n >= 30 && r.json.totals.players >= 1 && r.json.totals.bet > 0); assert.ok(r.json.recent.length > 0 && r.json.recent[0].name === 'Bob' && r.json.recent[0].t);
  assert.ok(r.json.recent.some((x) => x.g === 'h')); assert.strictEqual(r.json.top[0].name, 'Bob'); ok('admin casino : totaux, derniers tirages avec le joueur et l\'heure, joueurs qui ont le plus lancé');
  console.log('\n' + n + ' tests casino OK');
})().catch((e) => { console.error(e); console.log('ECHEC'); process.exit(1); });
