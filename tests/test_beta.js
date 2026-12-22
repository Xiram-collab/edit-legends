// Mode test du propriétaire : doublons -> jetons, machine à sous en jetons avec Holo, ticket à gratter
const assert = require('assert');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const K = require('../lib/casino');
const cards = require('../data/cards.json').map((c) => c.slice());
const db = fakeDb(cards, []);
const h = createHandler(db, { adminIds: '111', now: () => 1e12 });
let n = 0; const ok = (m) => { n++; console.log('ok  ' + m); };
const me = async (t) => (await h(t, { action: 'me' })).json;
(async () => {
  await me('tokA'); await me('tokB');
  let r = await h('tokB', { action: 'setbeta', on: true });
  assert.ok(r.status >= 400); ok('un joueur ne peut pas activer le mode test');
  r = await h('tokA', { action: 'setbeta', on: true }); assert.strictEqual(r.status, 200);
  assert.strictEqual((await me('tokA')).state.beta, true); ok('le propriétaire active le mode test');
  // donne des doublons au propriétaire
  await h('tokA', { action: 'apact', id: 'A', a: 'wp', i: 0, v: 20 }).catch(() => {});
  await h('tokA', { action: 'openall' });
  let S = (await me('tokA')).state; const m0 = S.money, j0 = S.jet || 0;
  r = await h('tokA', { action: 'sell', all: true });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  S = (await me('tokA')).state;
  assert.strictEqual(S.money, m0); assert.ok((S.jet || 0) > j0); ok('mode test : vendre les doublons donne des jetons, pas de Coins (' + (S.jet - j0) + ' jetons)');
  const jet = S.jet;
  r = await h('tokA', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  S = (await me('tokA')).state; assert.strictEqual(S.jet, jet - 10); ok('la machine à sous se paie en jetons');
  assert.strictEqual(K.multH(K.cfgOf(), [2, 2, 7]), K.cfgOf().T2[2] * 2); assert.strictEqual(K.multH(K.cfgOf(), [7, 3, 7]), 5); assert.strictEqual(K.multH(K.cfgOf(), [7, 7, 7]), 50); ok('Holo : 1 Holo double la paire, 2 Holos x5, 3 Holos x50');
  if (S.jet >= 20) { r = await h('tokA', { action: 'scratch', c: 20 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); const g = r.json.grid || (r.json.result && r.json.result.grid);
    ok('ticket à gratter : grille de ' + (g ? g.length : '?') + ' cases'); }
  // tous les joueurs ont la nouvelle version
  await h('tokA', { action: 'apact', id: 'B', a: 'wp', i: 0, v: 20 }).catch(() => {});
  await h('tokB', { action: 'openall' });
  S = (await me('tokB')).state; const b0 = S.money, bj = S.jet || 0;
  r = await h('tokB', { action: 'sell', all: true }); S = (await me('tokB')).state;
  assert.strictEqual(S.money, b0); assert.ok((S.jet || 0) > bj); ok('tous les joueurs : vendre des doublons donne des jetons');
  r = await h('tokB', { action: 'scratch', c: 20 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); ok('tous les joueurs : ticket à gratter disponible');
  console.log(n + ' OK');
})().catch((e) => { console.log('ECHEC', e.message); process.exit(1); });
