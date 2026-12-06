// Visite guidée : vraie logique, base en mémoire, rien d'enregistré dans la vraie base.
const assert = require('assert');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const cards = require('../data/cards.json').map((c) => c.slice());
const db = fakeDb(cards, []);
const h = createHandler(db, { adminIds: '111' });
const ok = (m) => console.log('ok  ' + m);
(async () => {
  await h('tokB', { action: 'me' });
  const real0 = JSON.stringify(db.saves.get('B').data);
  let r = await h('tokB', { action: 'demo', inner: { action: 'me' } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json)); let st = r.json.demoSt; assert.ok(st && st.stock > 0 && r.json.state);
  ok('démo : nouvel état de départ (packs gratuits, Coins)');
  r = await h('tokB', { action: 'demo', st, inner: { action: 'open', kind: 'free' } }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.cards.length, 5); st = r.json.demoSt; assert.ok(Object.keys(st.col).length > 0);
  ok('démo : ouverture d\'un pack avec la vraie logique');
  r = await h('tokB', { action: 'demo', st, inner: { action: 'mlist' } }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const L = (r.json.open || r.json.list || r.json.rows || []); const off = L.find ? L.find((x) => x.buynow <= st.money) : null; assert.ok(off, JSON.stringify(r.json).slice(0, 300));
  r = await h('tokB', { action: 'demo', st, inner: { action: 'mbuy', id: off.id } }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); st = r.json.demoSt;
  r = await h('tokB', { action: 'demo', st, inner: { action: 'mlist' } }); assert.ok(!(r.json.open || r.json.list || r.json.rows).some((x) => x.id === off.id));
  ok('démo : achat au marché, l\'offre achetée disparaît');
  r = await h('tokB', { action: 'demo', st, inner: { action: 'board' } }); assert.strictEqual(r.status, 200);
  r = await h('tokB', { action: 'demo', st, inner: { action: 'code', code: r.json && 'DEMQ2K26' } }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  ok('démo : classement et code de la map');
  r = await h('tokB', { action: 'demo', st, inner: { action: 'acardnew', name: 'x' } }); assert.ok(!r.json.state);
  assert.strictEqual(JSON.stringify(db.saves.get('B').data), real0); ok('démo : le vrai compte n\'a pas bougé, les actions admin sont ignorées');
  console.log('tests démo OK');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
