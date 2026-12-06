// Connexion Google : nouveau compte accepté, mais pas de double compte sur un appareil déjà utilisé
const assert = require('assert');
const fakeDb = require('./fakeDb');
const { createHandler } = require('../lib/handler');
const cards = require('../data/cards.json').map((c) => c.slice());
const db = fakeDb(cards, []);
const G1 = { id: 'G1', discordId: '', google: true, name: 'Gégé', avatar: '' }, G2 = { id: 'G2', discordId: '', google: true, name: 'Gus', avatar: '' };
const base = db.getUser.bind(db);
db.getUser = async (t) => (t === 'tokG1' ? G1 : t === 'tokG2' ? G2 : base(t));
const h = createHandler(db, { adminIds: '111', now: () => Date.now() });
(async () => {
  await h('tokB', { action: 'me', dv: 'telephone-de-bob' });
  let r = await h('tokG1', { action: 'me', dv: 'telephone-de-bob' });
  assert.strictEqual(r.status, 409); assert.ok(r.json.dup && /lie ton compte Google/.test(r.json.error)); assert.ok(!db.saves.has('G1'));
  console.log('ok  nouveau compte Google sur l\'appareil d\'un autre compte : refusé (double compte)');
  r = await h('tokG2', { action: 'me', dv: 'pc-de-gus' });
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.json.login, { discord: false, google: true }); assert.ok(r.json.state.refAsk);
  console.log('ok  nouveau compte Google sur un nouvel appareil : accepté');
  r = await h('tokG2', { action: 'me', dv: 'telephone-de-bob' }); assert.strictEqual(r.status, 200);
  console.log('ok  un compte existant reste toujours accessible');
  r = await h('tokB', { action: 'me' }); assert.strictEqual(r.json.login.discord, true);
  console.log('ok  compte Discord : login.discord = true');
  r = await h('tokG2', { action: 'setident', name: 'GusPro', av: '/img/av/3.png' }); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.profile.name, 'GusPro'); assert.strictEqual(r.json.profile.avatar, '/img/av/3.png');
  r = await h('tokG2', { action: 'me' }); assert.strictEqual(r.json.profile.avatar, '/img/av/3.png'); assert.strictEqual(r.json.profile.name, 'GusPro');
  r = await h('tokG2', { action: 'setident', av: 'https://evil.example/x.png' }); assert.notStrictEqual(r.json.profile.avatar, 'https://evil.example/x.png');
  console.log('ok  compte Google : pseudo et logo choisis à l\'inscription, gardés au rechargement');
})().catch((e) => { console.error('ECHEC', e); process.exit(1); });
