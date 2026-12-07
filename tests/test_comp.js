// Compensations : 150 Coins par carte possédée qui baisse de rareté ou qui est retirée / effacée, une seule fois.
const assert = require('assert');
const fakeDb = require('./fakeDb'); const { createHandler } = require('../lib/handler');
const cards = require('../data/cards.json').map((c) => c.slice()); const db = fakeDb(cards, []); const h = createHandler(db, { adminIds: '111' });
const ok = (m) => console.log('ok  ' + m);
(async () => {
  await h('tokA', { action: 'me' }); await h('tokB', { action: 'me' }); await h('tokC', { action: 'me' });
  const B = db.saves.get('B').data, Cc = db.saves.get('C').data;
  const leg = cards.findIndex((c) => c[2] === 4), ep = cards.findIndex((c) => c[2] === 3), r2 = cards.findIndex((c) => c[2] === 2);
  B.col = { [leg]: 1, [ep]: 2 }; Cc.col = { [r2]: 1 };
  const m0 = B.money;
  let r = await h('tokA', { action: 'acardedit', id: leg, rarity: 3 }); assert.strictEqual(r.json.comp, 1);
  assert.strictEqual(db.saves.get('B').data.money, m0 + 150); ok('rareté baissée : +150 Coins au joueur qui a la carte');
  r = await h('tokA', { action: 'acardedit', id: leg, rarity: 4 }); assert.strictEqual(r.json.comp, 0); ok('rareté montée : pas de compensation');
  r = await h('tokA', { action: 'acardretire', id: ep, retired: true }); assert.strictEqual(r.json.comp, 1);
  r = await h('tokA', { action: 'acardwipe', id: ep }); assert.strictEqual(r.json.comp, 0);
  assert.strictEqual(db.saves.get('B').data.money, m0 + 300); ok('carte retirée puis effacée : payée une seule fois');
  r = await h('tokA', { action: 'acomp', down: cards[r2][0] }); assert.ok(r.json.dry); const row = r.json.rows.find((x) => x.id === r2); assert.strictEqual(row.todo, 1);
  r = await h('tokA', { action: 'acomp', down: cards[r2][0], go: 1 }); assert.ok(r.json.paid >= 1);
  r = await h('tokA', { action: 'acomp', down: cards[r2][0], go: 1 }); assert.strictEqual(r.json.paid, 0); ok('compensations du passé : aperçu, versement, pas de double paiement');
  { const w = cards.findIndex((c, i) => i > r2 && c[2] === 1); const nm = cards[w][0];
    await db.logAct({ user_id: 'C', action: 'open', detail: 'Ouvre un pack | exemplaires qu\'il a maintenant : ' + nm + ' x1, Truc x2' });
    await db.logAct({ user_id: 'B', action: 'sell', detail: 'Vend | exemplaires qu\'il a maintenant : ' + nm + ' x0' });
    await new Promise((res) => setTimeout(res, 5));
    db.saves.get('C').data.col = {}; await h('tokA', { action: 'acardwipe', id: w });
    const mC = db.saves.get('C').data.money; r = await h('tokA', { action: 'acomp', go: 1 });
    assert.strictEqual(db.saves.get('C').data.money, mC + 150); ok('carte effacée avant : les anciens propriétaires sont retrouvés dans le journal'); }
  { // « Ma carte » : la carte Éditeur est retirée, une Creative Warrior du même nom existe → le lien passe dessus tout seul
    const ed = cards.findIndex((c, i) => i > 5 && c[1] === 0 && !c[5]); cards.push([cards[ed][0], 4, 4, '', '']); const cw = cards.length - 1;
    await db.cardOwnerSet(ed, 'C'); await h('tokA', { action: 'acardretire', id: ed, retired: true });
    const r2 = await h('tokC', { action: 'mycard' }); assert.strictEqual(r2.json.card.id, cw); ok('Ma carte : passe sur la nouvelle carte du même nom quand l\'ancienne est retirée'); }
  assert.strictEqual((await h('tokB', { action: 'acomp' })).status, 403); ok('réservé au propriétaire');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
