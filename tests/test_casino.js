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

  // ---------- machine à sous : on met des Coins dans le crédit, on joue, on encaisse ----------
  await coins('B', -1e9).catch(() => {}); db.saves.get('B').data.money = 0;
  let r = await call('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 400); ok('pas de tour sans crédit');
  r = await call('tokB', { action: 'casins', v: 500 }); assert.strictEqual(r.status, 400); ok('pas assez de Coins : refusé');
  db.saves.get('B').data.money = 900; db.saves.get('B').data.jet = 40;
  S = (await me('tokB')).state; assert.strictEqual(S.money, 940); assert.ok(!S.jet); ok('les anciens jetons deviennent des Coins');
  r = await call('tokB', { action: 'casins', v: 700 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.money, 240); assert.strictEqual(r.json.state.cas.cc, 700); ok('700 Coins mis dans le crédit');
  r = await call('tokB', { action: 'casspin', b: 7 }); assert.strictEqual(r.status, 400); ok('mise inconnue refusée');
  r = await call('tokB', { action: 'casspin', b: 1000 }); assert.strictEqual(r.status, 400); ok('mise plus grande que le crédit refusée');
  let spins = 0, wins = 0;
  for (let k = 0; k < 40; k++) {
    const cs = db.saves.get('B').data.cas; if (cs && cs.free) cs.free = 0;
    const c0 = (await me('tokB')).state.cas.cc, mo = (await me('tokB')).state.money;
    r = await call('tokB', { action: 'casspin', b: 10 });
    if (r.status !== 200) break;
    spins++; assert.strictEqual(r.json.res.length, 3); if (r.json.gain) wins++;
    assert.strictEqual(r.json.state.cas.cc, c0 - 10 + r.json.gain); assert.strictEqual(r.json.state.money, mo);
  }
  assert.ok(spins >= 30); ok(spins + ' tours joués avec le crédit, ' + wins + ' gagnants, gains dans le crédit');
  // tours gratuits forcés
  db.saves.get('B').data.cas.free = 2; db.saves.get('B').data.cas.fbet = 50;
  { const c0 = (await me('tokB')).state.cas; r = await call('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.bet, 50); assert.ok(r.json.wasFree); assert.strictEqual(r.json.state.cas.cc, c0.cc + r.json.gain); ok('tour gratuit : joué à la mise gagnée, ne coûte rien'); }
  r = await call('tokB', { action: 'cascash' }); assert.strictEqual(r.status, 400); ok('pas d\'encaissement pendant les tours gratuits');
  db.saves.get('B').data.cas.free = 0;
  { const S0 = (await me('tokB')).state, cc = S0.cas.cc;
    r = await call('tokB', { action: 'cascash' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.money, S0.money + cc); assert.strictEqual(r.json.state.cas.cc, 0); ok('encaisser : tout le crédit revient en Coins'); }
  // anciens crédits restés dans la machine : rendus en Coins
  db.saves.get('B').data.cas.cred = 77; { const mo = db.saves.get('B').data.money; S = (await me('tokB')).state; assert.strictEqual(S.cas.cred, 0); assert.strictEqual(S.money, mo + 77); ok('les anciens crédits de la machine reviennent dans le porte-monnaie'); }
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
  for (let k = 0; k < 5; k++) { if (k) await call('tokB', { action: 'adstart' }); clock += 15000; const ma = (await me('tokB')).state.money; r = await call('tokB', { action: 'adclaim' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.state.money, ma + 100); }
  r = await call('tokB', { action: 'adstart' }); assert.strictEqual(r.status, 400); ok('pubs : +100 Coins, 5 fois par jour maximum');
  clock += 86400000; r = await call('tokB', { action: 'adstart' }); assert.strictEqual(r.status, 200); ok('pubs : nouveau jour, compteur remis à zéro');

  r = await call('tokB', { action: 'acasino' }); assert.strictEqual(r.status, 403);
  r = await call('tokA', { action: 'acasino' }); assert.strictEqual(r.status, 200);
  assert.ok(r.json.totals.n >= 30 && r.json.totals.players >= 1 && r.json.totals.bet > 0); assert.ok(r.json.recent.length > 0 && r.json.recent[0].name === 'Bob' && r.json.recent[0].t);
  assert.ok(r.json.recent.some((x) => x.g === 'h')); assert.strictEqual(r.json.top[0].name, 'Bob'); ok('admin casino : totaux, derniers tirages avec le joueur et l\'heure, joueurs qui ont le plus lancé');
  console.log('\n' + n + ' tests casino OK');
})().catch((e) => { console.error(e); console.log('ECHEC'); process.exit(1); });
