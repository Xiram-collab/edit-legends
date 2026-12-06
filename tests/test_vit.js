// Vitrine : on peut choisir d'y montrer la version Holo d'une carte (seulement si on la possède en Holo).
const assert = require('assert');
const fakeDb = require('./fakeDb'); const { createHandler } = require('../lib/handler');
const cards = require('../data/cards.json').map((c) => c.slice()); const db = fakeDb(cards, []); const h = createHandler(db, { adminIds: '111' });
(async () => {
  await h('tokB', { action: 'me' }); await h('tokA', { action: 'me' });
  const row = db.saves.get('B'); row.data.col = { 3: 2, 5: 1 }; row.data.holo = { 3: 1 };
  await h('tokB', { action: 'prefs', prefs: { vitrine: [3, 5, null], vith: [1, 1, 0] } });
  assert.deepStrictEqual(db.saves.get('B').data.vith, [1, 0, 0]); console.log('ok  vitrine : Holo acceptée seulement pour une carte possédée en Holo');
  let r = await h('tokA', { action: 'profile', id: 'B' }); assert.deepStrictEqual(r.json.profile.vitrineHs, [1, 0]);
  await h('tokB', { action: 'prefs', prefs: { vitrine: [3, 5, null], vith: [0, 0, 0] } });
  r = await h('tokA', { action: 'profile', id: 'B' }); assert.deepStrictEqual(r.json.profile.vitrineHs, [0, 0]); console.log('ok  vitrine : les autres joueurs voient la version choisie (Holo ou normale)');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
