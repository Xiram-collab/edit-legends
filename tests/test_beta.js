// Nouvelle version des jeux (pour tout le monde) : doublons -> Coins, crédit de jeu en Coins, machine Holo, ticket à gratter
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
  await h('tokA', { action: 'apact', id: 'B', a: 'wp', i: 0, v: 20 }).catch(() => {});
  await h('tokB', { action: 'openall' });
  let S = (await me('tokB')).state; const b0 = S.money;
  r = await h('tokB', { action: 'sell', all: true }); S = (await me('tokB')).state;
  assert.ok(S.money > b0 && !S.jet); ok('vendre des doublons donne des Coins');
  r = await h('tokB', { action: 'casins', v: 50 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  r = await h('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); ok('la machine à sous se joue avec le crédit');
  assert.strictEqual(K.multH(K.cfgOf(), [2, 2, 7]), K.cfgOf().T2[2] * 2); assert.strictEqual(K.multH(K.cfgOf(), [7, 3, 7]), 5); assert.strictEqual(K.multH(K.cfgOf(), [7, 7, 7]), 50); ok('Holo : 1 Holo double la paire, 2 Holos x5, 3 Holos x50');
  db.saves.get('B').data.cas.free = 0;
  r = await h('tokB', { action: 'scratch', c: 20 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); assert.strictEqual(r.json.grid.length, 9); ok('ticket à gratter payé avec le crédit, grille de 9 cases');
  console.log(n + ' OK');
})().catch((e) => { console.log('ECHEC', e.message); process.exit(1); });
