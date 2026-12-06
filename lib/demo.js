// Visite guidée : une fausse partie jouée avec la VRAIE logique du jeu, sur une base en mémoire.
// Rien n'est enregistré : la page renvoie l'état de démo à chaque appel et le serveur le renvoie modifié.
const memDb = require('./memDb');
const G = require('./game');

const FAKES = [['d1', 'Kaizo', 60], ['d2', 'Nexo', 45], ['d3', 'Lumi', 34], ['d4', 'Rayzo', 22], ['d5', 'Pixa', 14]];
const SAFE = new Set(['me', 'ping', 'open', 'openall', 'openwp', 'sell', 'sellmany', 'sellholo', 'code', 'spinpay', 'board', 'missions', 'claim',
  'mlist', 'mbuy', 'casins', 'casspin', 'cascash', 'hlstart', 'hlguess', 'hlcash', 'friends', 'profile', 'prefs', 'notread', 'times', 'jlcards']);
const DEMO_CODE = 'DEMQ2K26';

function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

module.exports = async function runDemo(realDb, token, body, createHandler) {
  const user = await realDb.getUser(token);
  if (!user) return { status: 401, json: { error: 'Connecte-toi' } };
  const inner = body && body.inner && typeof body.inner === 'object' ? body.inner : {};
  if (!SAFE.has(inner.action)) return { status: 200, json: { ok: true, demo: true } };
  const cards = (await realDb.getCards()).map((c) => (Array.isArray(c) ? c.slice() : c));
  const mem = memDb(cards, [DEMO_CODE]);
  const names = { demo: user.name || 'Toi' }; FAKES.forEach((f) => { names[f[0]] = f[1]; });
  mem.getUser = async (t) => (names[t] ? { id: t, discordId: 'x' + t, name: names[t], avatar: '' } : null);
  const h = createHandler(mem, { adminIds: '' });
  // faux joueurs pour le classement et le marché
  const r = rnd(7);
  for (const [id, , n] of FAKES) {
    await mem.upsertProfile({ id, discordId: 'x' + id, name: names[id], avatar: '' }, false);
    const S = G.newState(Date.now()); S.stock = 0; delete S.refAsk;
    for (let k = 0; k < n; k++) { const i = Math.floor(r() * cards.length); if (cards[i]) S.col[i] = (S.col[i] || 0) + 1; }
    await mem.saveSave(id, S, -1, G.summary(S, cards));
  }
  // état du joueur de démo
  let st = body.st && typeof body.st === 'object' && JSON.stringify(body.st).length < 300000 ? body.st : null;
  if (st) await mem.saveSave('demo', st, -1, G.summary(G.normalizeState(st, Date.now()), cards));
  else {
    const S = G.newState(Date.now()); delete S.refAsk; S.money = Math.max(S.money || 0, 1500);
    let d = 0; for (let i = 0; i < cards.length && d < 3; i++) if (cards[i] && cards[i][2] <= 1) { S.col[i] = 3; S.pulled[i] = 3; d++; }   // quelques doublons à revendre
    await mem.saveSave('demo', S, -1, G.summary(S, cards));
  }
  await mem.upsertProfile({ id: 'demo', discordId: 'xdemo', name: names.demo, avatar: '' }, false);
  // offres du marché (celles déjà achetées pendant la visite ne reviennent pas)
  const bought = (st && Array.isArray(st._dmk) ? st._dmk : []).map(Number);
  const pick = (rar) => cards.findIndex((c, i) => c && c[2] === rar && i % 3 === 1);
  const offers = [[pick(4), 900], [pick(3), 300], [pick(2), 90]];
  const ends = new Date(Date.now() + 20 * 3600000).toISOString();
  for (let k = 0; k < offers.length; k++) {
    const [i, p] = offers[k];
    if (i < 0) continue;
    const id = await mem.marketInsert({ seller: FAKES[k][0], card: i, start: p, buynow: p, bid: 0, bidder: null, bids: 0, ends_at: ends });
    if (bought.includes(id)) await mem.marketUpdateIf(id, { status: 'open' }, { status: 'expired', closed_at: ends, card_done: true, pay_done: true });
  }
  const out = await h('demo', Object.assign({}, inner));
  const row = await mem.loadSave('demo');
  if (out && out.json && row) {
    const S = row.data;
    S._dmk = bought.concat(inner.action === 'mbuy' && out.status === 200 ? [+inner.id] : []);
    out.json.demoSt = S;
    out.json.demoCode = DEMO_CODE;
  }
  return out;
};
