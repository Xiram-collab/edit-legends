// Chance personnelle à la machine à sous (réglée par l'admin, invisible pour le joueur)
const assert = require('assert');
const K = require('../lib/casino');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const cf = K.cfgOf(null), w = K.winProb(cf);
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function rate(lk) { const S = { money: 0, lk, cas: { cred: 1e9 } }; let win = 0; const N = 20000;
  for (let i = 0; i < N; i++) { S.cas.free = 0; const r = K.slotSpin(S, cf, 10, rand, 0); if (r.freeWon || r.gain > 10) win++; } return win / N; }
(async () => {
  const r0 = rate(0), rp = rate(15), rm = rate(-15);
  assert.ok(Math.abs(r0 - w) < 0.015, 'base ' + r0); assert.ok(Math.abs(rp - (w + 0.15)) < 0.015, '+15 ' + rp); assert.ok(Math.abs(rm - (w - 0.15)) < 0.015, '-15 ' + rm);
  console.log('ok  chance : normal ' + (r0 * 100).toFixed(1) + ' %, +15 → ' + (rp * 100).toFixed(1) + ' %, -15 → ' + (rm * 100).toFixed(1) + ' %');
  const cards = require('../data/cards.json').map((c) => c.slice()); const db = fakeDb(cards, []);
  const h = createHandler(db, { adminIds: '111', now: () => Date.now() });
  await h('tokA', { action: 'me' }); await h('tokB', { action: 'me' });
  assert.strictEqual((await h('tokB', { action: 'aluck', id: 'A', v: 20 })).status, 403);
  assert.strictEqual((await h('tokA', { action: 'aluck', id: 'B', v: 15 })).json.luck, 15);
  const me = (await h('tokB', { action: 'me' })).json; assert.ok(!('lk' in me.state)); assert.strictEqual(db.saves.get('B').data.lk, 15);
  const ap = (await h('tokA', { action: 'aplayer', id: 'B' })).json; assert.strictEqual(ap.luck, 15); assert.ok(Array.isArray(ap.acts) && Array.isArray(ap.caslog));
  console.log('ok  admin : chance réglée, invisible pour le joueur, fiche avec activité et tirages');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
