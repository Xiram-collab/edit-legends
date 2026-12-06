// Calendrier de l'Avent : une case par jour à minuit (Paris), rattrapage possible, récompenses réglées dans l'admin.
const assert = require('assert');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const cards = require('../data/cards.json').map((c) => c.slice());
let clock = Date.parse('2026-12-02T08:00:00Z');
const db = fakeDb(cards, []);
const h = createHandler(db, { adminIds: '111', now: () => clock });
let n = 0; const ok = (m) => { n++; console.log('ok  ' + m); };
(async () => {
  await h('tokA', { action: 'me' }); // le propriétaire existe
  let me = (await h('tokB', { action: 'me' })).json;
  assert.strictEqual(me.advent.today, 2); assert.strictEqual(me.advent.days.length, 24);
  assert.ok(me.advent.days[0].open && me.advent.days[1].open && !me.advent.days[2].open);
  assert.strictEqual(me.advent.days[0].r, 'Pack Légendaire+'); ok('2 décembre : cases 1 et 2 ouvertes, 3 fermée');
  const m0 = me.state.money;
  let r = await h('tokB', { action: 'advclaim', d: 1 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.state.wp[4], 1); ok('jour 1 : Pack Légendaire+');
  r = await h('tokB', { action: 'advclaim', d: 2 }); assert.strictEqual(r.json.state.money, m0 + 1000); ok('jour 2 : 1000 Coins');
  assert.strictEqual((await h('tokB', { action: 'advclaim', d: 2 })).status, 400); ok('pas deux fois la même case');
  assert.strictEqual((await h('tokB', { action: 'advclaim', d: 3 })).status, 400); ok('case 3 fermée avant minuit');
  clock = Date.parse('2026-12-02T23:00:30Z'); // 00:00:30 à Paris le 3
  me = (await h('tokB', { action: 'me' })).json; assert.ok(me.advent.days[2].open); ok('à minuit (Paris) la case 3 s\'ouvre');
  me = (await h('tokC', { action: 'me' })).json; assert.ok(me.advent.days[1].miss && !me.advent.days[0].ok);
  r = await h('tokC', { action: 'advclaim', d: 2 }); assert.ok(r.status === 400 && /Trop tard/.test(r.json.error)); ok('le 3 : la case du 2 ratée est perdue (et le 1er aussi)');
  assert.strictEqual((await h('tokB', { action: 'advclaim', d: 3 })).status, 400); ok('case sans cadeau : pas récupérable');
  // admin
  assert.strictEqual((await h('tokB', { action: 'aadvent' })).status, 403);
  r = await h('tokA', { action: 'aadvent', set: 1, cfg: { 1: { g: 4, n: 1 }, 2: { coins: 1000 }, 3: { coins: 500, g: 3, n: 2 }, 30: { coins: 9 } } });
  assert.strictEqual(r.status, 200); assert.ok(!r.json.cfg[30] && r.json.counts[1] === 1);
  r = await h('tokB', { action: 'advclaim', d: 3 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.json.r, '500 Coins + 2 × Pack Épique+'); ok('admin : récompense du jour 3 réglée et récupérée');
  clock = Date.parse('2026-12-03T23:00:30Z');
  r = await h('tokA', { action: 'aadvent', set: 1, cfg: { 4: { fs: 10, fb: 100 } } });
  assert.deepStrictEqual(r.json.cfg[4], { fs: 10, fb: 100 });
  r = await h('tokB', { action: 'advclaim', d: 4 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.state.cas.free, 10); assert.strictEqual(r.json.state.cas.fbet, 100); assert.ok(/10 tours gratuits/.test(r.json.r));
  r = await h('tokB', { action: 'casspin', b: 10 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); assert.ok(r.json.state.cas.free >= 9);
  ok('admin : 10 tours gratuits à 100 dans une case, utilisables à la machine à sous');
  clock = Date.parse('2026-11-30T12:00:00Z');
  me = (await h('tokB', { action: 'me' })).json; assert.strictEqual(me.advent, null); ok('hors décembre : pas de calendrier');
  console.log(n + ' tests Avent OK');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
