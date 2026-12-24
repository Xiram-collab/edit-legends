// Gestionnaire unique de l'API de jeu. La base de données est injectée (db) pour pouvoir tester sans Supabase.
const crypto = require('crypto');
const C = require('./config');
const G = require('./game');
const M = require('./missions');
const T = require('./times');
const K = require('./casino');
const CAS_CFG = K.cfgOf(null);

const rand = () => crypto.randomInt(0, 1e9) / 1e9;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ---------- parrainage ----------
const REF = { PACK: 3, BAD_MAX: 5 };   // 1 Pack Épique+ par filleul (sans limite)
const REF_SALT = process.env.REF_SALT || 'edit-legends-parrainage';
function refCode(uid) {
  const h = crypto.createHash('sha256').update(REF_SALT + ':' + uid).digest();
  let c = ''; for (let i = 0; i < 6; i++) c += ALPH[h[i] % ALPH.length];
  return c;
}
function netHash(x) { return x ? crypto.createHash('sha256').update(REF_SALT + '#' + x).digest('hex').slice(0, 16) : ''; }
function discordCreated(id) { try { return id && /^\d{15,22}$/.test(id) ? Number(BigInt(id) >> 22n) + 1420070400000 : null; } catch (e) { return null; } }
const RARN = ['Commun', 'Atypique', 'Rare', 'Épique', 'Légendaire', 'Mythique'], CATN = ['Éditeur', 'Influenceur', 'Map', 'Structure', 'Creative Warrior', 'Buildfighter', 'Mappeur', 'Esport'];
function nameKey(n) { return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, ''); }
function lev(a, b) { const d = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; }
// Deux pseudos qui se ressemblent (Xiram / xiram2 / Xir4m_alt…) : signe d'un double compte
function namesLinked(as, bs) {
  for (const x of as) for (const y of bs) {
    const a = nameKey(x), b = nameKey(y), m = Math.min(a.length, b.length);
    if (m < 3) continue;
    if (a === b) return true;
    if (m >= 4 && (a.includes(b) || b.includes(a))) return true;
    if (m >= 5 && lev(a, b) <= (m >= 7 ? 2 : 1)) return true;
  }
  return false;
}
function pushUniq(arr, v, max) { arr = Array.isArray(arr) ? arr.filter((x) => x !== v) : []; if (v) arr.unshift(v); return arr.slice(0, max); }

function normalizeCode(raw) { return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function codeFormatOk(c) { return c.length === 8 && [...c].every((ch) => ALPH.includes(ch)); }

function publicConfig() {
  return { RELEASES: C.RELEASES, HOME_PIN: C.HOME_PIN, HOME_SKIP: C.HOME_SKIP, HOLO: C.HOLO, HOUR: C.HOUR, MAXSTOCK: C.MAXSTOCK, RAR: C.RAR, PACKS: C.PACKS, WH: C.WH, SCORE: C.SCORE, SPIN_PRICE: C.SPIN_PRICE, SUPPORT_URL: C.SUPPORT_URL || '', MARKET: C.MARKET, MYCARD_LOGO_DAYS: C.MYCARD_LOGO_DAYS, MYCARD_DESCR_MAX: C.MYCARD_DESCR_MAX, BOARD_REWARDS: C.BOARD_REWARDS, TIME_REWARDS: C.TIME_REWARDS, WH_BOOST: C.WH_BOOST || [] };
}

// Droits des admins (le propriétaire a tout). Un admin sans droits enregistrés garde l'ancien accès complet.
const PERMS = [
  ['times', 'Temps', 'Valider ou refuser les temps envoyés'],
  ['bios', 'Biographies', 'Valider ou refuser les biographies des cartes'],
  ['players', 'Voir les joueurs', 'Joueurs, connectés, statistiques et tableau de bord'],
  ['give', 'Donner / retirer', 'Coins, packs et cartes d\'un joueur'],
  ['edit', 'Modifier un profil', 'Changer le pseudo ou l\'avatar d\'un joueur'],
  ['cards', 'Cartes', 'Propositions de cartes, votes, suppression, retrait des joueurs'],
  ['announce', 'Annonces', 'Publier ou supprimer une annonce'],
  ['codes', 'Codes', 'Gérer les codes'],
  ['market', 'Marché', 'Voir et annuler des offres'],
  ['logs', 'Journaux', 'Journal admin et activité des joueurs'],
];
const PERM_DEFAULT = ['times', 'bios', 'announce', 'codes'];
const ACTION_PERM = { aluck: 'players', aadvent: 'players', aref: 'players', acasino: 'players', atimes: 'times', atimedecide: 'times', aover: 'times', abios: 'bios', abiodecide: 'bios', aplayers: 'players', aplayer: 'players', aonline: 'players', aowners: 'players', adash: 'players', apact: 'give', aholo: 'players', asetident: 'edit', acards: 'cards', acardnew: 'cards', acardvote: 'cards', acarddel: 'cards', acardwipe: 'cards', apost: 'announce', adelann: 'announce', acodes: 'codes', amarket: 'market', amcancel: 'market', alog: 'logs', aacts: 'logs', aactdel: 'logs' };
const CAT_IDS = [0, 1, 2, 3, 4, 5, 6, 7];   // 4 à 7 : Creative Warrior, Buildfighter, Mappeur, Esport (aucune carte pour l'instant, ajoutées via les propositions)
// Deux cartes peuvent avoir le même nom si elles ne sont pas de la même catégorie (ex. la map « Mon Graal » et l'influenceur « Mon Graal »)
const nameTaken = (cards, name, cat, except) => cards.some((c, i) => i !== except && c && c[0].toLowerCase() === String(name).toLowerCase() && (c[1] | 0) === (cat | 0));
const WPN = { 0: 'Pack Normal', 10: 'Pack Mythique+', 4: 'Pack Légendaire+', 2: 'Pack Rare+', 3: 'Pack Épique+', 5: 'Mythique au choix', 6: 'Carte au hasard' };
const parisDayOf = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });   // AAAA-MM-JJ à l'heure de Paris
const IS_PLAYER_CAT = (k) => k <= 1 || k >= 4;
const RANK_SORTS = ['score', 'owned', 'mythics', 'opened', 'runs', 'coll'];
const EMPTY_SUM = { owned: 0, mythics: 0, score: 0, cscore: 0, opened: 0, hidden: false };

// Données publiques d'une collection partagée par lien (sans connexion). null si le lien n'existe pas.
async function publicShare(db, sid) {
  if (!/^[a-z0-9]{6,16}$/.test(String(sid || ''))) return null;
  const p = await db.getProfileByShare(sid);
  if (!p) return null;
  const row = await db.loadSave(p.user_id);
  const S = G.normalizeState(row ? row.data : {}, Date.now());
  const cards = await db.getCards();
  const sum = G.summary(S, cards);
  return { name: p.name, avatar: p.avatar || '', owned: sum.owned, mythics: sum.mythics, score: sum.score, opened: sum.opened, col: S.col, cards };
}


// ---------- Bot Discord : lecture seule d'un profil (équipe / tier list) + annonces ----------
const TIER_DEFAULT = ['Commun', 'Atypique', 'Rare', 'Épique', 'Légendaire', 'Mythique'];
async function botProfile(db, discordId, now) {
  if (!/^\d{5,25}$/.test(String(discordId || ''))) return null;
  const p = await db.getProfileByDiscord(String(discordId));
  if (!p) return null;
  const row = await db.loadSave(p.user_id);
  const S = G.normalizeState(row ? row.data : {}, now || Date.now());
  const cards = await db.getCards();
  const card = (i) => { const c = cards[i]; if (!c) return null; const h = G.holoOf(S, i); return { name: c[0], cat: c[1], rarity: c[2], img: c[4] || '', holo: h > 0 ? (S.col[i] - h > 0 ? 2 : 1) : 0 }; };   // holo : 0 = normale, 1 = Holo seule, 2 = Holo + normale
  const team = S.team.map((i) => (i != null && S.col[i] > 0 && cards[i] && IS_PLAYER_CAT(cards[i][1]) ? card(i) : null));
  const tiers = [];
  for (let cat = 0; cat < 5; cat++) {
    const map = cat === 4 ? S.jtier : S.tier, ord = (cat === 4 ? S.jord : S.tord) || [];
    const ok = (i) => cards[i] && (cat === 4 || (cards[i][1] === cat && S.col[i] > 0)) && map[i] != null && map[i] !== '' && '012345'.includes(map[i]);
    const ids = ord.filter(ok);
    Object.keys(map).map(Number).filter(ok).filter((i) => !ids.includes(i)).sort((a, b) => cards[b][2] - cards[a][2]).forEach((i) => ids.push(i));
    const rows = [5, 4, 3, 2, 1, 0].map((lv) => ({ level: lv, name: (S.tnames && S.tnames[lv]) || TIER_DEFAULT[lv], cards: ids.filter((i) => +map[i] === lv).map(card) }));
    tiers.push(rows);
  }
  const ex = S.extra || {};
  const extra = {};
  for (const k of ['coach', 'stade', 'club']) extra[k] = ex[k] != null && S.col[ex[k]] > 0 && cards[ex[k]] ? card(ex[k]) : null;
  const vitrine = (S.vitrine || []).filter((i) => i != null && S.col[i] > 0 && cards[i]).map(card);
  const RN = ['Commun', 'Atypique', 'Rare', 'Épique', 'Légendaire', 'Mythique'];
  const collection = [5, 4, 3, 2, 1, 0].map((r) => {
    const all = cards.map((c, i) => i).filter((i) => cards[i] && cards[i][2] === r && (!cards[i][5] || S.col[i] > 0));
    const mine = all.filter((i) => S.col[i] > 0).sort((a, b) => cards[a][0].localeCompare(cards[b][0], 'fr', { sensitivity: 'base', numeric: true }));
    return { rarity: r, name: RN[r], owned: mine.length, holoOwned: mine.filter((i) => G.holoOf(S, i) > 0).length, total: all.length, cards: mine.map((i) => Object.assign(card(i), { count: G.holoOf(S, i) && G.normalOf(S, i) ? Math.max(G.holoOf(S, i), G.normalOf(S, i)) : S.col[i], holoCount: G.holoOf(S, i) })) }; // normale + Holo = une seule carte (pas de x2)
  });
  const live = cards.filter((c) => c && !c[5]);
  const best = (cats, n) => live.filter((c) => cats.includes(c[1])).map((c) => c[2] + 1).sort((x, y) => y - x).slice(0, n).reduce((x, y) => x + y, 0);
  const starsMax = best([0, 1], 12) + best([2], 1) + best([3], 1);
  return { name: p.name, avatar: p.avatar || '', team, extra, starsMax, tiers, vitrine, collection, holoTotal: collection.reduce((t, s) => t + s.holoOwned, 0) };
}

// Pseudo : 2 à 20 caractères (lettres, chiffres, espace, _ . -). Retourne null si invalide, '' pour « pseudo Discord ».
function cleanName(v) {
  const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t.length < 2 || t.length > 20 || !/^[\p{L}\p{N} _.\-]+$/u.test(t)) return null;
  return t;
}

function createHandler(db, opts = {}) {
  const adminIds = (opts.adminIds || '').split(',').map((s) => s.trim()).filter(Boolean);

  // ---------- calendrier de l'Avent (1er au 24 décembre, une case s'ouvre chaque jour à minuit, heure de Paris) ----------
  // Les récompenses sont réglées dans l'admin et rangées dans la sauvegarde du propriétaire (pas besoin de nouvelle table).
  const ADV_FS_BET = 50, ADV_DAYS = 24, ADV_PACKS = [0, 2, 3, 4, 10, 5, 6];
  const ADV_DEF = { 1: { g: 4, n: 1 }, 2: { coins: 1000 } };
  let advCache = null, advAt = 0, ownerId = null;
  const profSeen = new Map();
  async function ownerUid() {
    if (ownerId) return ownerId;
    for (const d of adminIds) { const p = await db.getProfileByDiscord(d).catch(() => null); if (p) { ownerId = p.user_id; break; } }
    return ownerId;
  }
  // rendu réel de la machine à sous (tours gratuits compris) : simulé une fois, 300 000 tours
  let slotRtpCache = null;
  function slotRtpMC() {
    if (slotRtpCache != null) return slotRtpCache;
    let x = 987654321; const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
    const S = { money: 0, jet: 0 }, k = K.cas(S); let bet = 0, won = 0;
    for (let i = 0; i < 300000; i++) { if (!k.free) { k.cred += 10; bet += 10; } won += K.slotSpin(S, CAS_CFG, 10, rnd, 0, true).gain; k.cred = 0; }
    slotRtpCache = won / bet; return slotRtpCache;
  }
  function advClean(cfg) {
    const out = {};
    for (let d = 1; d <= ADV_DAYS; d++) {
      const r = cfg && cfg[d]; if (!r) continue;
      const coins = Math.max(0, Math.min(100000, Math.floor(+r.coins) || 0)), n = Math.max(0, Math.min(10, Math.floor(+r.n) || 0)), g = +r.g;
      const jet = Math.max(0, Math.min(100000, Math.floor(+r.jet) || 0)), fs = Math.max(0, Math.min(100, Math.floor(+r.fs) || 0)), fb = K.DEF.BETS.includes(+r.fb) ? +r.fb : ADV_FS_BET;
      const x = {}; if (coins + jet) x.coins = Math.min(100000, coins + jet); /* jetons retirés : un ancien réglage en jetons est donné en Coins */ if (n && ADV_PACKS.includes(g)) { x.g = g; x.n = n; } if (fs) { x.fs = fs; x.fb = fb; }
      if (x.coins || x.n || x.fs) out[d] = x;
    }
    return out;
  }
  // cartes « effacées partout » : liste gardée dans la sauvegarde du propriétaire ; toute sauvegarde chargée est nettoyée (filet de sécurité)
  let wipedCache = null, wipedAt = 0;
  async function wipedIds() {
    if (wipedCache && now() - wipedAt < 60000) return wipedCache;
    const o = await ownerUid().catch(() => null); let w = [];
    if (o) { const r = await db.loadSave(o).catch(() => null); w = (r && r.data && Array.isArray(r.data.wiped) ? r.data.wiped : []).map(Number).filter(Number.isInteger); }
    wipedCache = w; wipedAt = now(); return w;
  }
  const hasCard = (S, id) => (S.col && S.col[id] > 0) || (S.pulled && S.pulled[id] > 0) || (S.holo && S.holo[id] > 0) || (S.tier && id in S.tier) || (S.jtier && id in S.jtier) || (S.team || []).includes(id) || (S.vitrine || []).includes(id) || (S.tord || []).includes(id) || (S.jord || []).includes(id) || (S.extra && Object.values(S.extra).includes(id));
  // ----- compensations : COMP Coins par carte possédée qui baisse de rareté ou qui est retirée / effacée (une seule fois par carte et par motif) -----
  async function compPay(list, label) {   // list = [{ uid, key, why }] ; renvoie le nombre de versements
    let n = 0;
    for (let k = 0; k < list.length; k += 8) {
      await Promise.all(list.slice(k, k + 8).map(async (x) => {
        let paid = false;
        await withState(x.uid, (S) => { if (!S.comp || typeof S.comp !== 'object') S.comp = {}; if (S.comp[x.key]) return; S.comp[x.key] = now(); S.money = Math.min(1e12, S.money + C.COMP); paid = true; }, false).catch(() => {});
        if (paid) { n++; await db.notify(x.uid, '🎁 Compensation : +' + C.COMP + ' Coins, ' + x.why + '. Merci de jouer à Edit Legends !').catch(() => {}); }
      }));
    }
    if (n) await db.logAdmin({ admin_id: list[0] && list[0].by || null, target_id: null, action: 'compensation', detail: { label, n, coins: n * C.COMP } }).catch(() => {});
    return n;
  }
  async function holdersOf(id) { return (await db.allSaves()).filter((r) => r.data && ((r.data.col || {})[id] || 0) > 0).map((r) => r.user_id); }
  // qui avait une carte effacée : d'après le journal des joueurs (« Nom x2 ») avant l'effacement
  async function holdersFromLogs(name, beforeIso) {
    const last = {};
    for (const r of await db.actsMentioning(name + ' x', beforeIso)) {
      const m = new RegExp('(?:^|[ ,:])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' x(\\d+)').exec(r.detail || '');
      if (m) last[r.user_id] = +m[1];
    }
    return Object.keys(last).filter((u) => last[u] > 0);
  }
  async function advCfg() {
    if (advCache && now() - advAt < 30000) return advCache;
    let cfg = null; const o = await ownerUid();
    if (o) { const r = await db.loadSave(o).catch(() => null); cfg = r && r.data && r.data.advCfg; }
    advCache = cfg ? advClean(cfg) : ADV_DEF; advAt = now();
    return advCache;
  }
  // Une case ne se prend que le jour même (exception : le 1er, encore récupérable le 2 décembre 2026, jour de la mise en ligne)
  const advCan = (t, d) => d === t.day || (t.y === 2026 && t.day === 2 && d === 1);
  // calendrier de l'Avent : seulement du 1er au 24 décembre de l'année C.ADVENT_YEAR ; après minuit le 24, plus rien (il ne recommence pas tout seul)
  function advToday() { const k = parisDayOf(now()).split('-').map(Number); return { y: k[0], day: k[1] === 12 && k[2] <= ADV_DAYS && k[0] === (C.ADVENT_YEAR || k[0]) ? k[2] : 0 }; }
  const advLabel = (r) => [(r.coins || 0) + (r.jet || 0) ? money((r.coins || 0) + (r.jet || 0)) + ' Coins' : '', r.n ? (r.n > 1 ? r.n + ' × ' : '') + WPN[r.g] : '', r.fs ? r.fs + ' tours gratuits à la machine à sous (mise ' + money(r.fb || ADV_FS_BET) + ')' : ''].filter(Boolean).join(' + ');
  async function advPublic(S) {
    const t = advToday(); if (!t.day) return null;
    const cfg = await advCfg(), got = S && S.adv && S.adv.y === t.y ? S.adv.d : [];
    const days = [];
    for (let d = 1; d <= ADV_DAYS; d++) { const open = d <= t.day, r = cfg[d], g = got.includes(d), can = advCan(t, d); days.push({ d, open, got: g, miss: open && !g && !can, r: open && r ? advLabel(r) : '', ok: !!r && can }); }
    return { y: t.y, today: t.day, days };
  }
  const now = opts.now || (() => Date.now());
  const boardTop = opts.boardTop || 20;

  const storeImage = async (data) => {
    if (!data) return '';
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(data));
    if (!m) throw new G.GameError('Image invalide (png, jpg ou webp)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 600000) throw new G.GameError('Image trop lourde (600 Ko maximum)');
    return db.uploadImage(buf, 'image/' + m[1]);
  };

  // Lit l'état, applique fn, enregistre avec contrôle de version (évite les doubles dépenses en cas de requêtes simultanées).
  async function withState(uid, fn, track = true) {
    const allCards = await db.getCards();
    for (let attempt = 0; attempt < 5; attempt++) {
      let row = await db.loadSave(uid);
      let S, version;
      if (!row) { S = G.newState(now()); S.refAsk = 1; version = -1; } else { S = G.normalizeState(row.data, now()); version = row.version; }
      G.regen(S, now());
      if (opts.wipeCheck !== false) { const W = await wipedIds(); for (const id of W) if (hasCard(S, id)) G.purgeCard(S, id); }
      const before = track ? G.counters(S, allCards) : null;
      const sum0 = G.summary(S, allCards);
      const extra = await fn(S);
      let sum = G.summary(S, allCards);
      if (sum.cscore > sum0.cscore || sum.owned > sum0.owned || sum.mythics > sum0.mythics || (!S.cAt && sum.owned > 0)) { S.cAt = now(); sum = G.summary(S, allCards); }   /* date à laquelle le joueur a atteint son total de cartes / Mythiques : départage les ex-aequo */
      if (track) G.trackScore(S, before, G.counters(S, allCards), now());
      if (await db.saveSave(uid, S, version, sum)) return { S, extra };
    }
    throw new G.GameError('Serveur occupé, réessaie', 503);
  }


  // 'friend' | 'sent' (j'ai invité) | 'received' (il m'a invité) | 'none'
  async function relation(uid, other) {
    const r = await db.getFriendRow(uid, other);
    if (!r) return 'none';
    if (r.status === 'accepted') return 'friend';
    return r.a === uid ? 'sent' : 'received';
  }

  // ----- titres : part des joueurs, couleur, affichage sous les pseudos -----
  async function titleInfo() {
    const st = await db.titleStats();
    const total = Math.max(1, st.total || 1), out = {};
    M.TITLES.forEach((t) => { const pct = Math.round((((st.counts || {})[t.id] || 0) / total) * 1000) / 10; out[t.id] = { n: t.n, t: M.tierOf(pct) }; });
    return out;
  }
  // Ajoute { title: {n, t} } (ou null) à chaque ligne portant un identifiant de joueur
  // nombre de cartes différentes possédées en Holo (les cartes retirées sont déjà enlevées de S.holo)
  function holoCount(h) { if (!h || typeof h !== 'object') return 0; let n = 0; for (const k of Object.keys(h)) if ((h[k] | 0) > 0) n++; return n; }
  async function attachTitles(rows) {
    const ids = [...new Set(rows.filter(Boolean).map((r) => r.id))];
    if (!ids.length) return rows;
    const [eq, info, ho] = await Promise.all([db.getEquipped(ids), titleInfo(), db.getHolo ? db.getHolo(ids).catch(() => ({})) : {}]);
    rows.forEach((r) => { if (r) { r.title = (eq[r.id] && info[eq[r.id]]) || null; r.holo = holoCount(ho[r.id]); } });
    return rows;
  }
  const stored = (S) => ({ runs: S.runs || 0, friends: S.fr || 0 });
  async function missionExt(uid) {
    const [fr, runs] = await Promise.all([db.listFriends(uid), db.userRuns(uid)]);
    return { friends: fr.filter((r) => r.status === 'accepted').length, runs };
  }

  // ---------- classement des temps de la map ----------
  const REWARD_TXT = (w) => (w ? w.c + ' Coins' + (w.g ? ' + 1 pack ' + ({ 2: 'Rare+', 3: 'Épique+', 4: 'Légendaire+' }[w.g] || 'Rare+') : '') : '');
  const weekOf = (wk) => Date.parse(wk + 'T12:00:00Z');   // un instant au milieu du lundi, pour retrouver les bornes de la semaine
  let lastSettle = 0;
  // Verse les récompenses des semaines terminées (une seule fois par gagnant, même si plusieurs requêtes arrivent en même temps).
  async function settleTimes() {
    if (now() - lastSettle < 30000) return;
    lastSettle = now();
    const cur = G.parisKeys(now()).wk;
    const pend = await db.timesToSettle(cur);
    const weeks = [...new Set(pend.filter((r) => r.status === 'accepted').map((r) => r.week))].sort().slice(0, 4);
    for (const wk of weeks) {
      const waiting = pend.some((r) => r.week === wk && r.status === 'pending');
      if (waiting && now() < G.nextWeekStart(weekOf(wk)) + C.TIME_GRACE_MS) continue;   // l'admin n'a pas fini de valider cette semaine
      const accepted = await db.listTimes({ week: wk, status: 'accepted' });
      let failed = false;
      for (const dev of T.DEVICES) {
        const ranked = T.rankRows(accepted.filter((r) => r.device === dev)).slice(0, T.REWARDS().length);
        for (let i = 0; i < ranked.length && !failed; i++) {
          const r = ranked[i], w = T.REWARDS()[i];
          if (r.paid || !(await db.claimTimePaid(r.id))) continue;
          try {
            await withState(r.user_id, (S) => { S.money = Math.min(1e12, (S.money || 0) + w.c); if (w.g != null) S.wp[w.g] = (S.wp[w.g] || 0) + 1; return {}; }, false);
            await db.notify(r.user_id, 'Classement des temps ' + dev + ' (semaine du ' + wk.split('-').reverse().join('/') + ') : tu finis #' + (i + 1) + ' avec ' + T.fmtTime(r.ms) + ' ! Récompense : ' + REWARD_TXT(w) + '.').catch(() => {});
          } catch (e) { await db.unclaimTimePaid(r.id); failed = true; }
        }
      }
      if (!failed) await db.settleWeek(wk);
    }
  }

  // Récompenses hebdomadaires Runs (semaine écoulée) et Collection (classement du moment) : une seule fois par semaine et par classement
  let settledWk = null;   // semaine déjà réglée par cette instance (évite une requête à chaque action)
  async function settleBoards() {
    const curWk = G.parisKeys(now()).wk;
    if (settledWk === curWk) return;
    if (db.backfillCscore) { const cs = await db.getCards(); await db.backfillCscore((d) => G.summary(Object.assign({ col: {}, pulled: {} }, d), cs).cscore).catch(() => {}); }   // calcule les points de collection des joueurs qui n'en ont pas encore (une seule fois)
    if (!db.claimBoard) return;
    const prev = G.parisKeys(now() - 7 * 86400000).wk, cur = G.parisKeys(now()).wk;
    for (const kind of ['runs', 'coll']) {
      const r = await db.claimBoard(kind, cur);   // 'first' : premier lancement (rien à verser), true : nouvelle semaine à régler, false : déjà fait
      if (r !== true) continue;
      let list;
      if (kind === 'runs') list = (await db.periodBoard('week', prev)).filter((r) => r.runs > 0).sort((a, b) => b.runs - a.runs || (a.id < b.id ? -1 : 1));
      else list = await db.leaderboard('coll', 20, 0);
      const rw = C.BOARD_REWARDS[kind];
      for (let i = 0; i < Math.min(rw.length, list.length); i++) {
        const w = rw[i], id = list[i].id;
        await withState(id, (S) => { S.money = Math.min(1e12, (S.money || 0) + w.c); if (w.g != null) S.wp[w.g] = (S.wp[w.g] || 0) + 1; return {}; }, false).catch(() => {});
        await db.notify(id, 'Classement ' + (kind === 'runs' ? 'Runs' : 'Collection') + ' de la semaine : tu finis #' + (i + 1) + ' ! Récompense : ' + REWARD_TXT(w) + '.').catch(() => {});
        await db.logAdmin({ admin_id: id, target_id: id, action: 'recompense-' + kind, detail: { rang: i + 1, semaine: prev, recompense: REWARD_TXT(w) } }).catch(() => {});   // trace dans le journal : qui a reçu quoi
      }
    }
    settledWk = curWk;
  }
  async function timesView(uid, devParam) {
    const dev = T.DEVICES.includes(devParam) ? devParam : T.DEVICES[0];
    await settleTimes().catch(() => {});
    await settleBoards().catch(() => {});
    const wk = G.parisKeys(now()).wk;
    const all = (await db.listTimes({ week: wk })).filter((r) => r.device === dev);
    const ranked = T.rankRows(all);
    const rec = await db.recordTime(dev);
    const prevWk = G.parisKeys(weekOf(wk) - 7 * 86400000).wk;
    const prev = T.rankRows((await db.listTimes({ week: prevWk, status: 'accepted' })).filter((r) => r.device === dev)).slice(0, 3);
    const ids = [...new Set([...ranked.slice(0, 50).map((r) => r.user_id), ...(rec ? [rec.user_id] : []), ...prev.map((r) => r.user_id)])];
    const pr = await db.getProfiles(ids);
    const who = (id) => ({ name: (pr[id] || {}).name || 'Joueur', avatar: (pr[id] || {}).avatar || '' });
    // le lien d'un run masqué n'est jamais envoyé aux autres joueurs
    const pub = (r) => ({ ms: r.ms, hidden: !!r.hide_run, link: !r.hide_run || r.user_id === uid ? r.link : '', note: r.note || '', device: r.device || '', platform: r.platform || '' });
    const rows = ranked.slice(0, 50).map((r, i) => Object.assign({ rank: i + 1, id: r.user_id, at: r.created_at, reward: T.REWARDS()[i] || null }, who(r.user_id), pub(r)));
    await attachTitles(rows);
    const mineAll = (await db.listTimes({ week: wk, user: uid }));
    const idx = ranked.findIndex((r) => r.user_id === uid);
    return {
      week: wk, device: dev, resetAt: G.nextWeekStart(now()), now: now(), rewards: T.REWARDS(), devices: T.DEVICES, platforms: T.PLATFORMS, maxPending: C.TIME_MAX_PENDING,
      record: rec ? Object.assign({ id: rec.user_id, week: rec.week }, who(rec.user_id), pub(rec)) : null,
      rows, total: ranked.length,
      me: { rank: idx >= 0 ? idx + 1 : null, ms: idx >= 0 ? ranked[idx].ms : null, reward: idx >= 0 ? T.REWARDS()[idx] || null : null,
        list: mineAll.slice(0, 10).map((r) => ({ id: r.id, device: r.device, ms: r.ms, status: r.status, hidden: !!r.hide_run, at: r.created_at })) },
      lastWeek: { week: prevWk, rows: prev.map((r, i) => Object.assign({ rank: i + 1, id: r.user_id, ms: r.ms }, who(r.user_id))) },
    };
  }

  // Classement entre amis (moi + amis acceptés), mêmes tris et périodes que le classement général
  async function friendsBoard(uid, sort, period) {
    const frs = await db.listFriends(uid);
    const ids = [uid, ...frs.filter((r) => r.status === 'accepted').map((r) => (r.a === uid ? r.b : r.a))];
    const keys = G.parisKeys(now());
    const launch = period !== 'all' && keys.wk <= (opts.periodAll || C.PERIOD_ALL || {})[period];
    const useWeek = period === 'week' && !launch, ps = sort === 'runs' ? 'runs' : 'score';
    const [sums, profs] = await Promise.all([db.getSummaries(ids), db.getProfiles(ids)]);
    const val = {};
    if (useWeek) (await db.periodBoard('week', keys.wk)).forEach((r) => { val[r.id] = { score: r.score, runs: r.runs }; });
    else if (ps === 'runs') { const m = await db.codesByUser(); ids.forEach((id) => { val[id] = { score: (sums[id] || EMPTY_SUM).score, runs: m[id] || 0 }; }); }
    else ids.forEach((id) => { val[id] = { score: (sums[id] || EMPTY_SUM).score, runs: 0 }; });
    const rows = ids.map((id) => {
      const s = sums[id] || EMPTY_SUM, p = profs[id] || {}, v = val[id] || { score: 0, runs: 0 };
      return { id, name: p.name || 'Joueur', avatar: p.avatar || '', owned: s.owned, mythics: s.mythics, cscore: s.cscore || 0, cat: s.cat || 0, score: v.score, runs: v.runs, opened: s.opened, hidden: false };
    }).sort((a, b) => sort === 'coll' ? ((b.cscore || 0) - (a.cscore || 0) || b.owned - a.owned || b.mythics - a.mythics || (a.cat || 0) - (b.cat || 0) || String(a.name).localeCompare(String(b.name), 'fr')) : b[ps] - a[ps] || String(a.name).localeCompare(String(b.name), 'fr')).slice(0, 100).map((r, i) => Object.assign(r, { rank: i + 1 }));
    await attachTitles(rows);
    const me = rows.find((r) => r.id === uid) || Object.assign({ rank: null }, EMPTY_SUM, { score: 0, runs: 0 });
    return { scope: 'friends', sort: ps, period, launch, rows, near: null, total: rows.length, me: Object.assign({}, me, { rank: me.rank }) };
  }

  // Relation de uid avec chaque autre joueur : friend (amis), out (demande envoyée), in (demande reçue)
  async function relMap(uid) {
    const m = {};
    (await db.listFriends(uid)).forEach((r) => { const other = r.a === uid ? r.b : r.a; m[other] = r.status === 'accepted' ? 'friend' : (r.a === uid ? 'out' : 'in'); });
    return m;
  }
  async function friendsOverview(uid) {
    const rows = await db.listFriends(uid);
    const others = rows.map((r) => (r.a === uid ? r.b : r.a));
    const [sums, profs] = await Promise.all([db.getSummaries(others), db.getProfiles(others)]);
    const accepted = rows.filter((r) => r.status === 'accepted').map((r) => (r.a === uid ? r.b : r.a));
    const noPres = {};
    await Promise.all(accepted.map(async (id) => { const sv = await db.loadSave(id); if (sv && sv.data && sv.data.hidep) noPres[id] = true; }));
    const mk = (r) => {
      const id = r.a === uid ? r.b : r.a, p = profs[id] || {}, s = sums[id] || EMPTY_SUM;
      return { id, name: p.name || 'Joueur', avatar: p.avatar || '', owned: s.owned, mythics: s.mythics, score: s.score, opened: s.opened, lastSeen: r.status === 'accepted' && !noPres[id] ? (p.last_seen || null) : undefined };
    };
    const out = {
      now: now(),
      friends: rows.filter((r) => r.status === 'accepted').map(mk).sort((x, y) => y.score - x.score),
      incoming: rows.filter((r) => r.status === 'pending' && r.b === uid).map(mk),
      outgoing: rows.filter((r) => r.status === 'pending' && r.a === uid).map(mk),
    };
    await attachTitles([...out.friends, ...out.incoming, ...out.outgoing]);
    return out;
  }


  // ----- texte interdit (obscénités) : filtre simple, la modération reste manuelle -----
  const BAD_WORDS = ['pute', 'putain', 'salope', 'salop', 'connard', 'connasse', 'encule', 'enculer', 'nique', 'niquer', 'ntm', 'fdp', 'batard', 'merde', 'bite', 'couille', 'couilles', 'chatte', 'porn', 'porno', 'sexe', 'nazi', 'hitler', 'negre', 'pedophile', 'tapette', 'suce', 'bougnoul', 'pd'];
  function badText(t) {
    const n = String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!]/g, 'i').replace(/0/g, 'o').replace(/\$/g, 's');
    const raw = n.split(/[^a-z]+/).filter(Boolean), tokens = [];
    raw.forEach((t) => { if (t.length === 1 && tokens.length && tokens[tokens.length - 1].single) { tokens[tokens.length - 1].t += t; } else tokens.push({ t, single: t.length === 1 }); });
    const words = tokens.map((x) => x.t);
    const squashed = n.replace(/[^a-z]/g, '');
    return BAD_WORDS.some((w) => words.includes(w) || (w.length >= 6 && squashed.includes(w)));
  }

  // ----- marché (enchères entre joueurs) -----
  const MK = C.MARKET;
  // Échanges : stockés dans la table market sans nouvelle colonne. bids < 0 = échange ; card/start/bid = cartes données (-1 si vide) ; buynow = carte voulue.
  const TR = C.TRADE;
  const isTrade = (l) => l.bids < 0;
  const tradeOf = (l) => ({ give: [l.card, l.start, l.bid].filter((x) => x >= 0), want: l.buynow });
  // exemplaires déjà engagés (offres du marché + échanges ouverts) par ce joueur pour cette carte
  // Une même carte peut être au marché ET dans un échange : on ne compte que les offres du même genre (trade = true pour les échanges).
  // Dès que l'un des deux aboutit, pruneOffers retire l'autre s'il n'y a plus la carte.
  const listedMax = async (uid, i) => { const o = await db.marketOpen(); return Math.max(listedCount(o, uid, i, false), listedCount(o, uid, i, true)); };
  const listedCount = (open, uid, card, trade) => open.reduce((n, l) => (l.seller !== uid || isTrade(l) !== !!trade ? n : trade ? n + tradeOf(l).give.filter((x) => x === card).length : (l.card === card && !escrowed(l) ? n + 1 : n)), 0);
  async function pruneOffers(uid, cards) {
    const open = (await db.marketOpen()).filter((l) => l.seller === uid);
    if (!open.length) return;
    const row = await db.loadSave(uid); if (!row) return;
    const col = G.normalizeState(row.data, now()).col, mk = {}, tr = {};
    for (const l of open) {
      let bad = false;
      if (isTrade(l)) {
        const need = {}; tradeOf(l).give.forEach((x) => { need[x] = (need[x] || 0) + 1; });
        bad = Object.keys(need).some((k) => (tr[k] || 0) + need[k] > (col[k] || 0));
        if (!bad) Object.keys(need).forEach((k) => { tr[k] = (tr[k] || 0) + need[k]; });
      } else if (!escrowed(l)) {
        mk[l.card] = (mk[l.card] || 0) + 1; bad = mk[l.card] > (col[l.card] || 0);
      } else continue;
      if (bad && await db.marketUpdateIf(l.id, { status: 'open' }, { status: 'expired', closed_at: isoNow(), card_done: true, pay_done: true })) {
        await db.notify(uid, isTrade(l) ? 'Ton échange (« ' + tradeOf(l).give.map((x) => cardName(cards, x)).join(' + ') + ' » contre « ' + cardName(cards, l.buynow) + ' ») a été retiré : tu n\'as plus les cartes.' : 'Ton offre pour « ' + cardName(cards, l.card) + ' » a été retirée : tu n\'as plus cette carte.').catch(() => {});
      }
    }
  }
  const LOGGED = new Set(['casins', 'cascash', 'scratch', 'hlcash', 'adclaim', 'open', 'openall', 'openwp', 'sell', 'sellmany', 'spinpay', 'code', 'claim', 'settitle', 'timesubmit', 'timedel', 'msell', 'mcancel', 'tsell', 'tcancel', 'taccept', 'mbuy', 'mycardsave', 'biosave', 'cardsubmit']);
  const MK_STEP = (bid) => Math.max(1, Math.ceil(bid * 0.05));    // surenchère minimale : 5 %
  const isoNow = () => new Date(now()).toISOString();
  const money = (n) => Number(n).toLocaleString('fr-FR');
  let lastMarketSettle = 0;
  const cardName = (cards, i) => (cards[i] ? cards[i][0] : 'carte');
  async function pname(id) { const p = id ? await db.getProfile(id) : null; return (p && p.name) || 'Un joueur'; }
  async function addMoney(uid, n) { await withState(uid, (S) => { S.money = Math.min(1e12, S.money + n); return {}; }, false); }
  // Livre la carte et le paiement d'une offre terminée. Chaque étape est réclamée une seule fois (drapeau atomique) et réessayée plus tard en cas d'échec.
  // Offres posées avant le changement : la carte avait été retirée à la pose (consignée). Les nouvelles restent dans la collection jusqu'à la vente.
  const escrowed = (l) => Date.parse(l.created_at) < Date.parse(MK.NO_ESCROW_FROM);
  async function marketDeliver(l, cards) {
    const step = async (flag, fn) => {
      if (l[flag]) return;
      if (!(await db.marketClaim(l.id, flag))) return;
      try { await fn(); } catch (e) { await db.marketUnclaim(l.id, flag).catch(() => {}); throw e; }
    };
    if (l.status === 'sold') {
      let voided = false, buyerS = null, gave = false;
      // vendeur (carte retirée + paiement) et acheteur (carte mise en attente) en même temps : l'achat est plus rapide
      await Promise.all([
        step('pay_done', async () => {
          try {
            await withState(l.seller, (S) => { if (!escrowed(l)) G.releaseCard(S, l.card); S.money = Math.min(1e12, S.money + l.final); S.mkSold = (S.mkSold || 0) + 1; return {}; }, false);
          } catch (e) {
            if (!(e instanceof G.GameError)) throw e;
            voided = true; // le vendeur n'a plus la carte : vente annulée, acheteur remboursé
          }
        }),
        step('card_done', async () => {
          const r = await withState(l.buyer, (S) => { if (!Array.isArray(S.wc)) S.wc = []; if (S.wc.length < 500) S.wc.push(l.card); else G.giveCard(S, l.card); S.mkBought = (S.mkBought || 0) + 1; return {}; }, false);
          buyerS = r.S; gave = true;
        }),
      ]);
      if (voided) {
        if (gave) { await withState(l.buyer, (S) => { const k = Array.isArray(S.wc) ? S.wc.lastIndexOf(l.card) : -1; if (k >= 0) S.wc.splice(k, 1); S.money = Math.min(1e12, S.money + l.final); S.mkBought = Math.max(0, (S.mkBought || 0) - 1); return {}; }, false); }
        else await addMoney(l.buyer, l.final);
        await db.marketUpdateIf(l.id, { status: 'sold' }, { status: 'void', closed_at: isoNow(), card_done: true, pay_done: true });
        await Promise.all([
          db.notify(l.buyer, 'La vente de « ' + cardName(cards, l.card) + ' » a été annulée (le vendeur n\'a plus la carte). Tu es remboursé de ' + money(l.final) + ' Coins.').catch(() => {}),
          db.notify(l.seller, 'Ton offre pour « ' + cardName(cards, l.card) + ' » a été annulée : tu n\'avais plus la carte.').catch(() => {}),
        ]);
        return 'void';
      }
      if (!voided) await pruneOffers(l.seller, cards).catch(() => {});
      if (gave) {
        const [bn, sn] = await Promise.all([pname(l.buyer), pname(l.seller)]);
        await Promise.all([
          db.notify(l.seller, 'Ta carte « ' + cardName(cards, l.card) + ' » a été achetée par ' + bn + ' pour ' + money(l.final) + ' Coins.').catch(() => {}),
          db.notify(l.buyer, 'Tu as acheté « ' + cardName(cards, l.card) + ' » pour ' + money(l.final) + ' Coins (vendue par ' + sn + ') : elle t\'attend dans « Packs en attente ».').catch(() => {}),
        ]);
      }
      return { S: buyerS };
    } else {
      await step('card_done', async () => {
        if (escrowed(l)) await withState(l.seller, (S) => { G.giveCard(S, l.card); return {}; }, false);
        await db.notify(l.seller, 'Ton offre pour « ' + cardName(cards, l.card) + ' » est terminée sans acheteur' + (escrowed(l) ? ' : la carte est revenue dans ta collection.' : '.')).catch(() => {});
      });
    }
  }
  async function settleMarket(cards, force) {
    if (!force && now() - lastMarketSettle < 8000) return;
    lastMarketSettle = now();
    // Baisse des seuils : les anciennes offres posées pile à l'ancien minimum passent au nouveau
    try {
      for (const l of await db.marketOpen()) {
        const r = cards[l.card] && cards[l.card][2];
        if (isTrade(l) || r == null || !(Date.parse(l.created_at) < Date.parse(MK.REPRICE_BEFORE))) continue;
        if ((l.buynow === MK.OLD_MIN[r] || l.buynow < MK.MIN[r]) && l.buynow !== MK.MIN[r] && l.bid === 0) await db.marketUpdateIf(l.id, { status: 'open', bid: 0, bidder: null }, { buynow: MK.MIN[r], start: MK.MIN[r] });
      }
    } catch (e) { console.error('marché : ajustement des prix impossible', e && e.message); }
    // Anciennes offres consignées : la carte retourne dans la collection du vendeur, l'offre devient « sans consigne »
    try {
      for (const l of await db.marketOpen()) {
        if (isTrade(l) || !escrowed(l)) continue;
        const stamp = new Date(Math.max(now(), Date.parse(MK.NO_ESCROW_FROM))).toISOString();
        if (!(await db.marketUpdateIf(l.id, { status: 'open', created_at: l.created_at }, { created_at: stamp }))) continue;
        try { await withState(l.seller, (S) => { G.giveCard(S, l.card); return {}; }, false); }
        catch (e) { await db.marketUpdateIf(l.id, { status: 'open', created_at: stamp }, { created_at: l.created_at }).catch(() => {}); throw e; }
      }
    } catch (e) { console.error('marché : fin de consigne impossible', e && e.message); }
    const due = await db.marketDue(isoNow());
    for (const l of due) {
      try {
        if (isTrade(l)) {
          if (l.status === 'open' && (await db.marketUpdateIf(l.id, { status: 'open' }, { status: 'expired', closed_at: isoNow(), card_done: true, pay_done: true }))) {
            await db.notify(l.seller, 'Ton échange (« ' + tradeOf(l).give.map((x) => cardName(cards, x)).join(' + ') + ' » contre « ' + cardName(cards, l.buynow) + ' ») a expiré sans preneur. Tes cartes n\'ont pas bougé.').catch(() => {});
          }
          continue;
        }
        let row = l;
        if (l.status === 'open') {
          const f = l.bidder
            ? { status: 'sold', buyer: l.bidder, final: l.bid, closed_at: isoNow(), card_done: false, pay_done: false }
            : { status: 'expired', closed_at: isoNow(), card_done: false, pay_done: true };
          if (!(await db.marketUpdateIf(l.id, { status: 'open', bid: l.bid, bidder: l.bidder }, f))) continue;
          row = Object.assign({}, l, f);
        }
        await marketDeliver(row, cards);
      } catch (e) { console.error('marché : traitement de l\'offre ' + l.id + ' impossible', e && e.message); }
    }
  }
  async function marketView(uid) {
    let [open, sold] = await Promise.all([db.marketOpen(), db.marketSold(MK.SOLD_SHOWN, new Date(now() - MK.SOLD_DAYS * 86400000).toISOString(), true)]);
    const trades = open.filter(isTrade);
    open = open.filter((l) => !isTrade(l));
    const ids = [...new Set([].concat(...trades.map((l) => [l.seller]), ...open.map((l) => [l.seller, l.bidder]), ...sold.map((l) => [l.seller, l.buyer])).filter(Boolean))];
    const pr = ids.length ? await db.getProfiles(ids) : {};
    const who = (id) => (id ? { id, name: (pr[id] || {}).name || 'Joueur', avatar: (pr[id] || {}).avatar || '' } : null);
    return {
      now: now(),
      open: open.map((l) => ({ id: l.id, card: l.card, seller: who(l.seller), start: l.start, buynow: l.buynow || null, bid: l.bid || 0, bidder: who(l.bidder), bids: l.bids || 0, endsAt: Date.parse(l.ends_at), mine: l.seller === uid, leading: l.bidder === uid, minNext: l.bidder ? l.bid + MK_STEP(l.bid) : l.start })),
      trades: trades.map((l) => Object.assign({ id: l.id, seller: who(l.seller), mine: l.seller === uid, endsAt: Date.parse(l.ends_at) }, tradeOf(l))),
      sold: sold.map((l) => (isTrade(l) ? Object.assign({ id: l.id, trade: true, seller: who(l.seller), buyer: who(l.buyer), at: Date.parse(l.closed_at) }, tradeOf(l), { card: tradeOf(l).give[0] }) : { id: l.id, card: l.card, seller: who(l.seller), buyer: who(l.buyer), price: l.final, at: Date.parse(l.closed_at) })),
    };
  }

  const cleanDescr = (t) => String(t || '').replace(/\r\n?/g, '\n').split('\n').map((x) => x.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, C.MYCARD_DESCR_MAX);
  // ----- Ma carte : le joueur associé à une carte peut changer sa description et son logo (1 fois par mois) -----
  // « Ma carte » retirée ou effacée : si une carte en ligne porte le même nom (ex. Dreaken Éditeur → Creative Warrior), le lien passe dessus
  async function ownerTwin(o, cards) {
    const c = cards[o.card_id]; if (!c || !c[5]) return o;
    const taken = new Set((await db.cardOwners()).map((r) => r.card_id));
    const tw = cards.map((d, i) => [d, i]).filter(([d, i]) => d && !d[5] && d[0] !== '?' && i !== o.card_id && !taken.has(i) && nameKey(d[0]) === nameKey(c[0]) && IS_PLAYER_CAT(d[1]));
    if (tw.length !== 1) return o;
    const ni = tw[0][1];
    await db.cardOwnerSet(ni, o.user_id);
    await db.logAdmin({ admin_id: null, target_id: o.user_id, action: 'macarte+', detail: { card: ni, from: o.card_id, auto: true } }).catch(() => {});
    return Object.assign({}, o, { card_id: ni, img_at: null });
  }
  async function myCardInfo(uid, cards) {
    let o = await db.cardOwnerOf(uid);
    if (o && cards[o.card_id] && cards[o.card_id][5]) o = await ownerTwin(o, cards).catch(() => o);
    if (!o || !cards[o.card_id]) return null;
    const c = cards[o.card_id];
    const next = o.img_at ? Date.parse(o.img_at) + C.MYCARD_LOGO_DAYS * 86400000 : 0;
    return { id: o.card_id, name: c[0], descr: c[3] || '', img: c[4] || '', logoAt: next > now() ? next : 0 };
  }

  const dayMs = 86400000;
  async function adminApi(a, body, uid, isOwner, cards) {
    const ok = (json) => ({ status: 200, json });
    const guardTarget = async (id) => {
      const p = await db.getProfile(id);
      if (!p) throw new G.GameError('Joueur introuvable', 404);
      if (!isOwner && adminIds.includes(p.discord_id || '')) throw new G.GameError('Compte propriétaire protégé', 403);
      return p;
    };
    switch (a) {
      case 'atimes': {
        const wk = G.parisKeys(now()).wk;
        const [pendingRows, weekRows] = await Promise.all([db.listTimes({ status: 'pending' }), db.listTimes({ week: wk, status: 'accepted' })]);
        const ids = [...new Set([...pendingRows, ...weekRows].map((r) => r.user_id))];
        const pr = await db.getProfiles(ids);
        const nm = (id) => ({ name: (pr[id] || {}).name || 'Joueur', avatar: (pr[id] || {}).avatar || '' });
        const bestOf = {}; weekRows.forEach((r) => { const k = r.user_id + r.device; if (!bestOf[k] || r.ms > bestOf[k]) bestOf[k] = r.ms; });
        const full = (r) => ({ id: r.id, userId: r.user_id, week: r.week, ms: r.ms, link: r.link, note: r.note || '', device: r.device || '', platform: r.platform || '', hidden: !!r.hide_run, at: r.created_at, paid: !!r.paid });
        return ok({ week: wk,
          pending: pendingRows.slice().reverse().map((r) => Object.assign(full(r), nm(r.user_id), { best: bestOf[r.user_id + r.device] || null })),
          accepted: T.DEVICES.flatMap((dev) => T.rankRows(weekRows.filter((r) => r.device === dev)).map((r, i) => Object.assign(full(r), nm(r.user_id), { rank: i + 1 }))) });
      }
      case 'atimedecide': {
        const r = await db.getTime(+body.id);
        if (!r) throw new G.GameError('Temps introuvable', 404);
        const st = body.status === 'accepted' ? 'accepted' : body.status === 'rejected' ? 'rejected' : null;
        if (!st) throw new G.GameError('Décision invalide');
        if (r.paid) throw new G.GameError('Cette semaine est déjà soldée : les récompenses sont versées');
        await db.updateTime(r.id, { status: st, decided_at: new Date(now()).toISOString() });
        await db.logAdmin({ admin_id: uid, target_id: r.user_id, action: 'temps-' + st, detail: { id: r.id, ms: r.ms } });
        const why = st === 'rejected' ? String(body.reason || '').replace(/\s+/g, ' ').trim().slice(0, 500) : '';
        if (r.status === 'pending' || why) await db.notify(r.user_id, st === 'accepted' ? 'Ton temps de ' + T.fmtTime(r.ms) + ' a été validé : il est dans le classement des temps !' : 'Ton temps de ' + T.fmtTime(r.ms) + ' a été refusé' + (why ? ' — raison : ' + why : ' (preuve insuffisante ou temps invalide).')).catch(() => {});
        return ok({ ok: true, status: st });
      }
      case 'abios': {
        const rows = (await db.listBios()).filter((b) => b.status === 'pending');
        const pr = await db.getProfiles([...new Set(rows.map((b) => b.user_id))]);
        return ok({ rows: rows.map((b) => ({ id: b.id, card: b.card, name: cards[b.card] ? cards[b.card][0] : '?', by: (pr[b.user_id] || {}).name || 'Joueur', descr: b.descr, current: cards[b.card] ? cards[b.card][3] || '' : '' })) });
      }
      case 'abiodecide': {
        const b = await db.getBio(+body.id);
        if (!b || b.status !== 'pending') throw new G.GameError('Proposition introuvable ou déjà traitée', 404);
        const st = body.status === 'accepted' ? 'accepted' : body.status === 'refused' ? 'refused' : null;
        if (!st) throw new G.GameError('Décision invalide');
        const nm = cards[b.card] ? cards[b.card][0] : '?';
        if (st === 'accepted') {
          const d = cleanDescr(body.descr !== undefined ? body.descr : b.descr);
          await db.updateCard(b.card, { descr: d });
          await db.updateBio(b.id, { status: 'accepted', descr: d });
          await db.logAdmin({ admin_id: uid, target_id: b.user_id, action: 'bio-acceptee', detail: { card: b.card, edited: body.descr !== undefined && cleanDescr(body.descr) !== b.descr } });
          await db.notify(b.user_id, 'Ta proposition pour la carte « ' + nm + ' » a été acceptée' + (body.descr !== undefined && cleanDescr(body.descr) !== b.descr ? ' (avec quelques retouches)' : '') + ' : elle est en ligne !').catch(() => {});
        } else {
          const why = String(body.reason || '').replace(/\s+/g, ' ').trim().slice(0, 500);
          await db.updateBio(b.id, { status: 'refused', reason: why });
          await db.logAdmin({ admin_id: uid, target_id: b.user_id, action: 'bio-refusee', detail: { card: b.card } });
          await db.notify(b.user_id, 'Ta proposition pour la carte « ' + nm + ' » a été refusée' + (why ? ' — raison : ' + why : '') + '.').catch(() => {});
        }
        return ok({ ok: true });
      }
      case 'aonline': {
        const rows = await db.recentSeen(150);
        const total = (await db.allProfiles()).length;
        return ok({ now: now(), total, rows: rows.map((p) => ({ id: p.user_id, name: p.name, avatar: p.avatar || '', lastSeen: p.last_seen || null, createdAt: p.created_at || null, isAdmin: !!p.is_admin })) });
      }
      case 'aplayers': {
        const q = String(body.q || '').trim().toLowerCase().slice(0, 40);
        const sort = ['lastSeen', 'score', 'createdAt', 'name', 'opened'].includes(body.sort) ? body.sort : 'lastSeen';
        let rows = await db.listPlayers();
        const total = rows.length;
        if (q) rows = rows.filter((r) => (r.name || '').toLowerCase().includes(q) || (r.discordId || '') === q);
        const date = (k) => (x, y) => (Date.parse(y[k]) || 0) - (Date.parse(x[k]) || 0);
        const cmp = { name: (x, y) => String(x.name).localeCompare(String(y.name), 'fr'), score: (x, y) => (y.score || 0) - (x.score || 0), opened: (x, y) => (y.opened || 0) - (x.opened || 0), lastSeen: date('lastSeen'), createdAt: date('createdAt') }[sort];
        rows.sort(cmp);
        return ok({ total, rows: rows.slice(0, 100) });
      }
      case 'aplayer': {
        const p = await db.getProfile(String(body.id || ''));
        if (!p) throw new G.GameError('Joueur introuvable', 404);
        const row = await db.loadSave(p.user_id);
        const T = G.normalizeState(row ? row.data : {}, now());
        const sum = G.summary(T, cards);
        return ok({ player: { id: p.user_id, name: p.name, avatar: p.avatar || '', discordId: p.discord_id || '', createdAt: p.created_at || null, lastSeen: p.last_seen || null, isAdmin: !!p.is_admin, customName: p.custom_name || '', noAvatar: !!p.no_avatar, isOwner: adminIds.includes(p.discord_id || ''), summary: sum },
          state: { money: T.money, stock: T.stock, wp: T.wp, col: T.col, holo: T.holo || {}, pulled: T.pulled, opened: T.opened },
          luck: +T.lk || 0, base: Math.round(K.winProb(CAS_CFG) * 1000) / 10, caslog: ((T.cas && T.cas.log) || []).slice().reverse(),
          acts: (await db.recentActs(p.user_id, 150).catch(() => [])).map((l) => ({ id: l.id, at: l.at, action: l.action, detail: l.detail })) });
      }
      case 'aluck': {   // chance personnelle à la machine à sous, en points de % (le joueur ne la voit pas)
        const id = String(body.id || ''); await guardTarget(id);
        const v = Math.max(-40, Math.min(40, Math.round(+body.v || 0)));
        await withState(id, (T) => { if (v) T.lk = v; else delete T.lk; return {}; }, false);
        await db.logAdmin({ admin_id: uid, target_id: id, action: 'chance', detail: { v } }).catch(() => {});
        return ok({ luck: v });
      }
      case 'apact': {
        const id = String(body.id || '');
        await guardTarget(id);
        const r = await withState(id, (T) => { G.playerAction(T, cards, body.a, body.v, +body.i, now()); return {}; }, false);
        await db.logAdmin({ admin_id: uid, target_id: id, action: String(body.a), detail: { v: body.v ?? null, i: body.i ?? null } });
        return ok({ state: { money: r.S.money, stock: r.S.stock, wp: r.S.wp, col: r.S.col, holo: r.S.holo || {}, pulled: r.S.pulled, opened: r.S.opened }, summary: G.summary(r.S, cards) });
      }
      case 'aresetall': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        if (body.confirm !== 'RESET') throw new G.GameError('Confirmation manquante');
        const rows = await db.allSaves(); let done = 0;
        for (let k = 0; k < rows.length; k += 8) {
          await Promise.all(rows.slice(k, k + 8).map((r) => withState(r.user_id, (S) => { G.resetPlayer(S, now()); }).then(() => { done++; })));
        }
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'resetall', detail: { players: done } });
        return ok({ ok: true, done });
      }
      case 'aadmins': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const list = await db.listAdmins();
        const admins = list.filter((p) => !adminIds.includes(p.discord_id || '')).map((p) => { let pm = null; try { pm = p.perms == null ? null : (Array.isArray(p.perms) ? p.perms : JSON.parse(p.perms)); } catch (e) { pm = null; } return { id: p.user_id, name: p.name, avatar: p.avatar || '', lastSeen: p.last_seen || null, perms: pm }; });
        return ok({ catalog: PERMS.map((x) => ({ key: x[0], name: x[1], desc: x[2] })), defaults: PERM_DEFAULT, admins });
      }
      case 'asetperms': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const p = await db.getProfile(String(body.id || ''));
        if (!p) throw new G.GameError('Joueur introuvable', 404);
        if (adminIds.includes(p.discord_id || '')) throw new G.GameError('Le propriétaire a tous les droits');
        if (!p.is_admin) throw new G.GameError('Ce joueur n\'est pas admin');
        const keys = PERMS.map((x) => x[0]);
        const perms = (Array.isArray(body.perms) ? body.perms : []).filter((k, i, arr) => keys.includes(k) && arr.indexOf(k) === i);
        try { await db.setPerms(p.user_id, perms); } catch (e) { if (e && e.message === 'perms_col') throw new G.GameError('Lance d\'abord le SQL « migration_v3 » dans Supabase pour gérer les droits'); throw e; }
        await db.logAdmin({ admin_id: uid, target_id: p.user_id, action: 'droits', detail: { perms } });
        return ok({ perms });
      }
      case 'adeluser': {   // supprime le compte d'un joueur (connexion Discord, sauvegarde, profil) : définitif
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut supprimer un compte', 403);
        const p = await db.getProfile(String(body.id || ''));
        if (!p) throw new G.GameError('Joueur introuvable', 404);
        if (p.user_id === uid || adminIds.includes(p.discord_id || '')) throw new G.GameError('Impossible de supprimer le compte du propriétaire');
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'compte-supprime', detail: { name: p.name || '', discord: p.discord_id || '' } }).catch(() => {});
        await db.deleteUser(p.user_id);
        return ok({ ok: true });
      }
      case 'asetadmin': {
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut nommer des admins', 403);
        const p = await db.getProfile(String(body.id || ''));
        if (!p) throw new G.GameError('Joueur introuvable', 404);
        if (adminIds.includes(p.discord_id || '')) throw new G.GameError('Le propriétaire est toujours admin');
        await db.setAdminFlag(p.user_id, !!body.v);
        await db.setPerms(p.user_id, body.v ? PERM_DEFAULT : null).catch(() => {});   // nouvel admin : droits limités par défaut (colonne absente : accès complet comme avant)
        await db.logAdmin({ admin_id: uid, target_id: p.user_id, action: body.v ? 'admin+' : 'admin-', detail: {} });
        return ok({ isAdmin: !!body.v });
      }
      case 'acards': {
        const [drafts, profs] = await Promise.all([db.listDrafts(), db.allProfiles()]);
        const nm = {}, isStaff = {}; profs.forEach((p) => { nm[p.user_id] = p.name; isStaff[p.user_id] = !!p.is_admin || adminIds.includes(p.discord_id || ''); });
        return ok({ drafts: drafts.map((d) => ({ id: d.id, name: d.name, cat: d.cat, rarity: d.rarity, descr: d.descr || '', img: d.img || '', by: nm[d.created_by] || '?', player: !isStaff[d.created_by], status: d.status || 'jury', at: d.created_at,
          votes: Object.keys(d.votes || {}).map((u) => ({ name: nm[u] || '?', rarity: d.votes[u] })), mine: (d.votes || {})[uid] === undefined ? null : d.votes[uid] })) });
      }
      case 'acardnew': {
        const name = String(body.name || '').trim().slice(0, 40), cat = +body.cat, rarity = +body.rarity, descr = cleanDescr(body.descr);
        if (!name) throw new G.GameError('Donne un nom à la carte');
        if (!CAT_IDS.includes(cat)) throw new G.GameError('Catégorie invalide');
        if (![0, 1, 2, 3, 4, 5].includes(rarity)) throw new G.GameError('Rareté invalide');
        const pub = body.status === 'public';
        if (pub && !isOwner) throw new G.GameError('Seul le propriétaire peut publier une carte', 403);
        if (nameTaken(cards, name, cat)) throw new G.GameError('Une carte de cette catégorie porte déjà ce nom');
        const img = await storeImage(body.image);
        if (pub) { const id = await db.addCard({ name, cat, rarity, descr, img }); return ok({ ok: true, id, public: true }); }
        await db.addDraft({ name, cat, rarity, descr, img, created_by: uid });
        return ok({ ok: true, public: false });
      }
      case 'acarddraftedit': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const d = await db.getDraft(+body.id);
        if (!d) throw new G.GameError('Carte introuvable', 404);
        const f = {};
        if (body.name !== undefined) {
          const name = String(body.name).trim().slice(0, 40);
          if (!name) throw new G.GameError('Nom vide');
          if (nameTaken(cards, name, body.cat !== undefined ? +body.cat : d.cat)) throw new G.GameError('Une carte de cette catégorie porte déjà ce nom');
          f.name = name;
        }
        if (body.cat !== undefined) { if (!CAT_IDS.includes(+body.cat)) throw new G.GameError('Catégorie invalide'); f.cat = +body.cat; }
        if (body.rarity !== undefined) { if (![0, 1, 2, 3, 4, 5].includes(+body.rarity)) throw new G.GameError('Rareté invalide'); f.rarity = +body.rarity; }
        if (body.descr !== undefined) f.descr = cleanDescr(body.descr);
        if (body.image) f.img = await storeImage(body.image);
        await db.updateDraft(d.id, f);
        return ok({ ok: true });
      }
      case 'acodes': {
        const [rows, byUser, saves] = await Promise.all([db.listPlayers(), db.codesByUser(), db.allSaves()]);
        const wh = {}; saves.forEach((s) => { wh[s.user_id] = s.data && s.data.wheel; });
        const out = rows.map((r) => ({ id: r.id, name: r.name, codes: byUser[r.id] || 0, wheel: C.WH.map((_, k) => (Array.isArray(wh[r.id]) ? +wh[r.id][k] || 0 : 0)) }));
        out.sort((x, y) => y.codes - x.codes || String(x.name).localeCompare(String(y.name), 'fr'));
        return ok({ rows: out, total: out.length });
      }
      case 'ajury': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const [jurors, profs, saves] = await Promise.all([db.listJurors(), db.allProfiles(), db.allSaves()]);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p; });
        const lists = [];
        saves.forEach((r) => { const j = r.data && r.data.jl; if (j && j.sent) lists.push({ id: r.user_id, name: (nm[r.user_id] || {}).name || '?', sent: j.sent, t: j.sentT || {}, o: j.sentO || [] }); });
        lists.sort((a, b) => b.sent - a.sent);
        const sum = {};
        lists.forEach((l) => Object.keys(l.t).forEach((k) => { (sum[k] = sum[k] || []).push(+l.t[k]); }));
        const avg = {}; Object.keys(sum).forEach((k) => { avg[k] = { n: sum[k].length, avg: sum[k].reduce((x, y) => x + y, 0) / sum[k].length }; });
        return ok({ jurors, lists, avg });
      }
      case 'ajurydel': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = String(body.id || '');
        if (!(await db.getProfile(id))) throw new G.GameError('Joueur introuvable', 404);
        await withState(id, (S) => { if (S.jl) { S.jl.sent = 0; S.jl.sentT = {}; S.jl.sentO = []; } });
        return ok({ ok: true });
      }
      case 'asetjury': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = String(body.id || '');
        const pr = await db.getProfile(id);
        if (!pr) throw new G.GameError('Joueur introuvable', 404);
        await db.setJury(id, !!body.on);
        if (body.on) await withState(id, (S) => { if (S.jl) { S.jl.t = {}; S.jl.o = []; } });   // nouvelle session : brouillon vide, l'ancien envoi reste visible
        if (body.on) await db.notify(id, 'Tu es maintenant membre du jury : un onglet Jury est apparu dans le menu pour classer les nouvelles cartes.').catch(() => {});
        return ok({ ok: true });
      }
      case 'acardaccept': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const d = await db.getDraft(+body.id);
        if (!d) throw new G.GameError('Carte introuvable', 404);
        await db.updateDraft(d.id, { status: 'jury' });
        if (d.created_by) await withState(d.created_by, (S) => { S.accepted = (S.accepted || 0) + 1; }, false).catch(() => {});
        if (d.created_by && d.created_by !== uid) await db.notify(d.created_by, 'Ta carte « ' + d.name + ' » a été validée : elle passe devant le jury. Tu peux proposer de nouvelles cartes. Tu seras prévenu quand elle sera publiée.').catch(() => {});
        return ok({ ok: true });
      }
      case 'acardvote': {
        const d = await db.getDraft(+body.id);
        if (!d) throw new G.GameError('Carte introuvable', 404);
        const r = +body.rarity;
        if (![0, 1, 2, 3, 4, 5].includes(r)) throw new G.GameError('Rareté invalide');
        const votes = Object.assign({}, d.votes || {}); votes[uid] = r;
        await db.setDraftVotes(d.id, votes);
        return ok({ ok: true });
      }
      case 'acardpub': {
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut publier une carte', 403);
        const d = await db.getDraft(+body.id);
        if (!d) throw new G.GameError('Carte introuvable', 404);
        const rarity = body.rarity === undefined ? d.rarity : +body.rarity;
        if (![0, 1, 2, 3, 4, 5].includes(rarity)) throw new G.GameError('Rareté invalide');
        if (nameTaken(cards, d.name, d.cat)) throw new G.GameError('Une carte de cette catégorie porte déjà ce nom');
        const id = await db.addCard({ name: d.name, cat: d.cat, rarity, descr: d.descr || '', img: d.img || '' });
        await db.deleteDraft(d.id);
        if (d.created_by && d.created_by !== uid) await db.notify(d.created_by, 'Ta carte « ' + d.name + ' » est publiée ! Elle est maintenant dans les packs.').catch(() => {});
        return ok({ ok: true, id });
      }
      case 'acardpubmany': {
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut publier une carte', 403);
        const items = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
        let done = 0; const skipped = [];
        for (const it of items) {
          const d = await db.getDraft(+it.id);
          const rarity = it.rarity === undefined ? (d && d.rarity) : +it.rarity;
          if (!d || ![0, 1, 2, 3, 4, 5].includes(rarity)) { skipped.push(d ? d.name : '?'); continue; }
          if (nameTaken(cards, d.name, d.cat)) { skipped.push(d.name); continue; }
          await db.addCard({ name: d.name, cat: d.cat, rarity, descr: d.descr || '', img: d.img || '' });
          await db.deleteDraft(d.id);
          if (d.created_by && d.created_by !== uid) await db.notify(d.created_by, 'Ta carte « ' + d.name + ' » est publiée ! Elle est maintenant dans les packs.').catch(() => {});
          done++;
        }
        return ok({ ok: true, done, skipped });
      }
      case 'acarddel': {
        const d = await db.getDraft(+body.id);
        if (!d) throw new G.GameError('Carte introuvable', 404);
        if (!isOwner && d.created_by !== uid) throw new G.GameError('Tu ne peux supprimer que tes propositions', 403);
        await db.deleteDraft(d.id);
        if (d.created_by && d.created_by !== uid) {
          const reason = String(body.reason || '').trim().slice(0, 300);
          await db.notify(d.created_by, 'Ta carte « ' + d.name + ' » a été refusée.' + (reason ? ' Raison : ' + reason : '')).catch(() => {});
        }
        return ok({ ok: true });
      }
      case 'acardedit': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.id;
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        const f = {};
        if (body.name !== undefined) {
          const name = String(body.name).trim().slice(0, 40);
          if (!name) throw new G.GameError('Nom vide');
          if (nameTaken(cards, name, body.cat !== undefined ? +body.cat : cards[id][1], id)) throw new G.GameError('Une carte de cette catégorie porte déjà ce nom');
          f.name = name;
        }
        if (body.cat !== undefined) { if (!CAT_IDS.includes(+body.cat)) throw new G.GameError('Catégorie invalide'); f.cat = +body.cat; }
        if (body.rarity !== undefined) { if (![0, 1, 2, 3, 4, 5].includes(+body.rarity)) throw new G.GameError('Rareté invalide'); f.rarity = +body.rarity; }
        if (body.descr !== undefined) f.descr = cleanDescr(body.descr);
        if (body.image) f.img = await storeImage(body.image);
        const oldR = cards[id][2];
        await db.updateCard(id, f);
        let comp = 0;
        if (f.rarity !== undefined && f.rarity < oldR) comp = await compPay((await holdersOf(id)).map((u) => ({ uid: u, key: 'd' + id + '_' + f.rarity, why: 'car la carte « ' + cards[id][0] + ' » est passée de ' + RARN[oldR] + ' à ' + RARN[f.rarity], by: uid })), 'rareté ' + cards[id][0]);
        return ok({ ok: true, comp });
      }
      case 'acomp': {   // compensations du passé : cartes retirées, effacées, et raretés baissées (noms donnés par le propriétaire)
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const own = (await db.loadSave(uid)) || {}; const OD = own.data || {};
        const W = (Array.isArray(OD.wiped) ? OD.wiped : []).map(Number), WA = OD.wipedAt || {};
        const plan = [];   // { id, name, why, key, users }
        for (let id = 0; id < cards.length; id++) {
          const c = cards[id]; if (!c || c[0] === '?') continue;   // '?' = carte oubliée pour toujours
          // journal : seulement avant l'effacement ; si une autre carte porte le même nom (ex. Lakitu Éditeur / Creative Warrior), seulement avant la publication des Creative Warriors (6 déc. 22 h 35)
          const twin = cards.some((d, j) => d && j !== id && d[0] !== '?' && nameKey(d[0]) === nameKey(c[0]));
          let cut = WA[id] || Date.parse('2026-12-06T21:20:00Z'); if (twin) cut = Math.min(cut, Date.parse('2026-12-06T21:35:00Z'));
          if (W.includes(id)) plan.push({ id, name: c[0], cat: c[1], why: 'effacée', key: 'x' + id, users: await holdersFromLogs(c[0], new Date(cut).toISOString()) });
          else if (c[5]) plan.push({ id, name: c[0], cat: c[1], why: 'retirée', key: 'x' + id, users: await holdersOf(id) });
        }
        const bad = [];
        for (const raw of String(body.down || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) {
          const m = /^(.*?)\s*(?:\((.+)\))?$/.exec(raw), nm = nameKey(m[1]), cat = m[2] ? CATN.findIndex((x) => nameKey(x).indexOf(nameKey(m[2])) === 0 || nameKey(m[2]).indexOf(nameKey(x)) === 0) : -1;
          const hit = cards.map((c, i) => [c, i]).filter(([c, i]) => c && !c[5] && !W.includes(i) && nameKey(c[0]) === nm && (cat < 0 || c[1] === cat));
          if (hit.length !== 1) { bad.push(raw + (hit.length ? ' (plusieurs cartes : précise la catégorie entre parenthèses)' : ' (introuvable)')); continue; }
          const [c, i] = hit[0];
          plan.push({ id: i, name: c[0], cat: c[1], why: 'rareté baissée', key: 'dp' + i, users: await holdersOf(i) });
        }
        const saves = await db.allSaves(), comp = {}; saves.forEach((r) => { comp[r.user_id] = (r.data && r.data.comp) || {}; });
        plan.forEach((p) => { p.todo = p.users.filter((u) => !(comp[u] || {})[p.key]); });
        if (!body.go) return ok({ dry: true, coins: C.COMP, bad, rows: plan.map((p) => ({ id: p.id, name: p.name, cat: p.cat, why: p.why, players: p.users.length, todo: p.todo.length })), total: plan.reduce((t, p) => t + p.todo.length, 0) * C.COMP });
        let n = 0;
        for (const p of plan) n += await compPay(p.todo.map((u) => ({ uid: u, key: p.key, why: 'car la carte « ' + p.name + ' » ' + (p.why === 'rareté baissée' ? 'a baissé de rareté' : 'a été retirée'), by: uid })), p.why + ' ' + p.name);
        return ok({ ok: true, paid: n, coins: n * C.COMP, bad });
      }
      case 'acardforget': {   // carte effacée oubliée pour toujours : plus de nom, plus d'image, plus aucune trace visible (le numéro reste réservé)
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.id;
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        const own = (await db.loadSave(uid)) || {}; if (!((own.data && own.data.wiped) || []).includes(id)) throw new G.GameError('Efface d\'abord la carte partout');
        await db.updateCard(id, { name: '?', img: '', descr: '', retired: true });
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'carte-oubliee', detail: { id } }).catch(() => {});
        return ok({ ok: true });
      }
      case 'acardretire': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.id;
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        await db.updateCard(id, { retired: !!body.retired });
        let comp = 0;
        if (body.retired) comp = await compPay((await holdersOf(id)).map((u) => ({ uid: u, key: 'x' + id, why: 'car la carte « ' + cards[id][0] + ' » a été retirée', by: uid })), 'retrait ' + cards[id][0]);
        return ok({ ok: true, comp });
      }
      case 'acardwipe': {
        // efface la carte partout : collections, doublons, équipes, vitrines, tier lists ; la carte est retirée des packs et n'apparaît plus nulle part
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.id;
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        await db.updateCard(id, { retired: true });
        const comp = await compPay((await holdersOf(id)).map((u) => ({ uid: u, key: 'x' + id, why: 'car la carte « ' + cards[id][0] + ' » a été retirée', by: uid })), 'effacement ' + cards[id][0]);
        await withState(uid, (S) => { S.wiped = (Array.isArray(S.wiped) ? S.wiped : []).filter((x) => x !== id).concat(id); S.wipedAt = Object.assign({}, S.wipedAt, { [id]: now() }); }, false);
        wipedCache = null;
        // seulement les sauvegardes qui ont encore la carte, 8 à la fois (les autres seront nettoyées à leur prochaine connexion)
        const todo = (await db.allSaves()).filter((r) => r.data && hasCard(r.data, id));
        let n = 0;
        for (let k = 0; k < todo.length; k += 8) {
          await Promise.all(todo.slice(k, k + 8).map((r) => withState(r.user_id, (S) => { G.purgeCard(S, id); }).then(() => { n++; }).catch(() => {})));
        }
        return ok({ ok: true, holders: n, comp });
      }
      case 'acardremove': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.id;
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        if (id !== cards.length - 1) throw new G.GameError('Seule la dernière carte ajoutée peut être supprimée pour de bon (les numéros des autres cartes sont utilisés par les collections). Utilise « Retirer des packs ».');
        const holders = (await db.allSaves()).filter((r) => r.data && ((r.data.col || {})[id] > 0 || (r.data.pulled || {})[id] > 0)).length;
        if (holders) throw new G.GameError(holders + ' joueur(s) possèdent cette carte : utilise « Retirer des packs » à la place.');
        await db.updateCard(id, { retired: true });
        for (const r of await db.allSaves()) await withState(r.user_id, (S) => { G.purgeCard(S, id); });
        await db.deleteCard(id);
        return ok({ ok: true });
      }
      case 'aown': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const rows = await db.cardOwners();
        const pr = rows.length ? await db.getProfiles(rows.map((r) => r.user_id)) : {};
        return ok({ rows: rows.map((r) => ({ card: r.card_id, cardName: cards[r.card_id] ? cards[r.card_id][0] : '?', user: r.user_id, name: (pr[r.user_id] || {}).name || 'Joueur', avatar: (pr[r.user_id] || {}).avatar || '', imgAt: r.img_at || null })) });
      }
      case 'aownset': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.card, user = String(body.user || '');
        if (!cards[id]) throw new G.GameError('Carte inconnue', 404);
        const p = await db.getProfile(user);
        if (!p) throw new G.GameError('Joueur introuvable', 404);
        const taken = (await db.cardOwners()).find((r) => r.card_id === id && r.user_id !== user);
        if (taken) throw new G.GameError('Cette carte est déjà associée à un autre joueur : retire d\'abord l\'association');
        await db.cardOwnerSet(id, user);
        await db.logAdmin({ admin_id: uid, target_id: user, action: 'macarte+', detail: { card: id } });
        await db.notify(user, 'La carte « ' + cards[id][0] + ' » est maintenant liée à ton compte : va dans Collection > Ma carte pour changer son logo et sa description.').catch(() => {});
        return ok({ ok: true });
      }
      case 'aownauto': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        // Rapproche les cartes Éditeur / Influenceur des joueurs inscrits dont le pseudo est identique (ou proche = suggestion à valider)
        const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const rows = await db.cardOwners();
        const usedC = new Set(rows.map((r) => r.card_id)), usedU = new Set(rows.map((r) => r.user_id));
        const players = (await db.listPlayers()).filter((p) => !usedU.has(p.id) && norm(p.name).length >= 2);
        const cand = [];
        cards.forEach((c, i) => { if (c && !c[5] && IS_PLAYER_CAT(c[1]) && !usedC.has(i) && norm(c[0]).length >= 2) cand.push(i); });
        const exact = [], sugg = [];
        for (const i of cand) {
          const n = norm(cards[i][0]);
          const eq = players.filter((p) => norm(p.name) === n);
          if (eq.length === 1) { exact.push({ card: i, p: eq[0] }); continue; }
          if (eq.length > 1) continue;
          const near = players.filter((p) => { const m = norm(p.name); return Math.min(m.length, n.length) >= 4 && (m.includes(n) || n.includes(m)); });
          if (near.length === 1) sugg.push({ card: i, p: near[0] });
        }
        // un joueur ne doit pas être lié à deux cartes : on écarte les doublons
        const cnt = {}; exact.forEach((x) => { cnt[x.p.id] = (cnt[x.p.id] || 0) + 1; });
        const good = exact.filter((x) => cnt[x.p.id] === 1);
        const out = (x) => ({ card: x.card, cardName: cards[x.card][0], user: x.p.id, name: x.p.name, avatar: x.p.avatar || '' });
        if (body.apply) {
          for (const x of good) {
            await db.cardOwnerSet(x.card, x.p.id);
            await db.logAdmin({ admin_id: uid, target_id: x.p.id, action: 'macarte+', detail: { card: x.card, auto: true } });
            await db.notify(x.p.id, 'La carte « ' + cards[x.card][0] + ' » est maintenant liée à ton compte : va dans Collection > Ma carte pour changer son logo et sa description.').catch(() => {});
          }
        }
        return ok({ applied: body.apply ? good.map(out) : [], found: good.map(out), suggestions: sugg.filter((x) => !good.some((g) => g.p.id === x.p.id)).map(out) });
      }
      case 'aowndel': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const id = +body.card;
        await db.cardOwnerDel(id);
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'macarte-', detail: { card: id } });
        return ok({ ok: true });
      }
      case 'asetident': {
        const id = String(body.id || '');
        const p = await guardTarget(id);
        const c = cleanName(body.name);
        if (c === null) throw new G.GameError('Pseudo invalide : 2 à 20 caractères (lettres, chiffres, espace, _ . -)');
        const noAvatar = typeof body.noAvatar === 'boolean' ? body.noAvatar : !!p.no_avatar;
        const out = await db.setIdentity(id, c, noAvatar);
        await db.logAdmin({ admin_id: uid, target_id: id, action: 'ident', detail: { name: c || null, noAvatar } });
        return ok({ profile: out });
      }
      case 'apost': {
        const text = String(body.text || '').trim().slice(0, 20000);
        if (!text) throw new G.GameError('Annonce vide');
        await db.addAnnouncement(text);
        return ok({ ok: true });
      }
      case 'adelann': { await db.deleteAnnouncement(+body.id); return ok({ ok: true }); }
      case 'alog': {
        const [logs, profs] = await Promise.all([db.recentLogs(200), db.allProfiles()]);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p.name; });
        return ok({ canDelete: isOwner, rows: logs.map((l) => ({ id: l.id, at: l.at, admin: nm[l.admin_id] || '?', target: nm[l.target_id] || '(compte supprimé)', action: l.action, detail: l.detail })) });
      }
      case 'aacts': {
        const q = String(body.q || '').trim().toLowerCase();
        const profs = await db.allProfiles();
        const nm = {}, av = {}; profs.forEach((p) => { nm[p.user_id] = p.name; av[p.user_id] = p.avatar || ''; });
        const names = profs.filter((p) => p.name).map((p) => ({ name: p.name, avatar: p.avatar || '' })).sort((x, y) => String(x.name).localeCompare(String(y.name), 'fr', { sensitivity: 'base' }));
        let who = null;
        if (q) {
          const hit = profs.filter((p) => String(p.name || '').toLowerCase().includes(q));
          if (!hit.length) return ok({ names, rows: [], none: true });
          who = hit.length === 1 ? hit[0].user_id : null;
          if (!who) { const ex = hit.find((p) => String(p.name || '').toLowerCase() === q); who = ex ? ex.user_id : null; }
          if (!who) { const all = (await db.recentActs(null, 1500)).filter((x) => hit.some((p) => p.user_id === x.user_id)).slice(0, 300); return ok({ canDelete: isOwner, names, rows: all.map((l) => ({ id: l.id, at: l.at, who: nm[l.user_id] || '?', avatar: av[l.user_id] || '', action: l.action, detail: l.detail })) }); }
        }
        const rows = await db.recentActs(who, who ? 300 : 300);
        return ok({ canDelete: isOwner, names, rows: rows.map((l) => ({ id: l.id, at: l.at, who: nm[l.user_id] || '?', avatar: av[l.user_id] || '', action: l.action, detail: l.detail })) });
      }
      case 'aactdel': {
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut supprimer l\'activité des joueurs', 403);
        if (body.all === true) await db.deleteActs({ all: true });
        else if (body.days > 0) await db.deleteActs({ before: new Date(now() - Math.floor(+body.days) * dayMs).toISOString() });
        else if (body.name) { const pr = (await db.allProfiles()).find((x) => String(x.name || '').toLowerCase() === String(body.name).toLowerCase()); if (!pr) throw new G.GameError('Joueur introuvable'); await db.deleteActs({ uid: pr.user_id }); }
        else { const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((x) => Number.isFinite(x)).slice(0, 500); if (!ids.length) throw new G.GameError('Rien de sélectionné'); await db.deleteActs({ ids }); }
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'actdel', detail: { n: Array.isArray(body.ids) ? body.ids.length : 0, all: !!body.all, days: body.days || 0, name: body.name || '' } });
        return ok({ ok: true });
      }
      case 'alogdel': {
        if (!isOwner) throw new G.GameError('Seul le propriétaire peut supprimer le journal', 403);
        if (body.all === true) await db.deleteLogs({ all: true });
        else if (body.days > 0) await db.deleteLogs({ before: new Date(now() - Math.floor(+body.days) * dayMs).toISOString() });
        else { const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((x) => Number.isFinite(x)).slice(0, 500); if (!ids.length) throw new G.GameError('Rien de sélectionné'); await db.deleteLogs({ ids }); }
        return ok({ ok: true });
      }
      case 'acasreset': {   // remet à zéro les statistiques des jeux (mises, gains, tirages, pubs) de tous les joueurs ; les soldes ne bougent pas
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        if (body.confirm !== 'RESET') throw new G.GameError('Confirmation manquante');
        const rows = (await db.allSaves()).filter((r) => r.data && r.data.cas && ((r.data.cas.log || []).length || Object.values(r.data.cas.st || {}).some((v) => +v > 0)));
        let done = 0;
        for (let k = 0; k < rows.length; k += 8) {
          await Promise.all(rows.slice(k, k + 8).map((r) => withState(r.user_id, (S) => { const c = K.cas(S); c.st = { bet: 0, won: 0, hb: 0, hw: 0, ads: 0 }; c.log = []; }).then(() => { done++; })));
        }
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'casreset', detail: { players: done } }).catch(() => {});
        return ok({ ok: true, done });
      }
      case 'acasino': {   // statistiques du casino et derniers tirages (tirés de la sauvegarde de chaque joueur)
        const T = { bet: 0, won: 0, hb: 0, hw: 0, scb: 0, scw: 0, scn: 0, ads: 0, cred: 0, n: 0, fs: 0, hn: 0, players: 0, slotPlayers: 0, hlPlayers: 0, scPlayers: 0 };
        const per = [], recent = [], adsP = []; let adsT = 0;
        const saves = await db.allSaves(), byUser = await db.codesByUser().catch(() => ({}));
        const R = { runs: 0, runners: 0, codes: 0, coders: 0, wheel: C.WH.map(() => 0), wRuns: 0 };
        const wk = G.parisKeys(now()).wk;
        saves.forEach((r) => { const S = r.data || {}; const rn = S.runs || 0; if (rn) { R.runs += rn; R.runners++; } const c = byUser[r.user_id] || 0; if (c) { R.codes += c; R.coders++; }
          if (Array.isArray(S.wheel)) S.wheel.forEach((v, k) => { if (k < R.wheel.length) R.wheel[k] += +v || 0; });
          if (S.per && S.per.wk === wk) R.wRuns += S.per.wr || 0; });
        R.labels = C.WH.map((w) => (w.t === 'pack' ? (w.g === 8 ? 'Pack Mythique' : WPN[w.g] || 'Pack') : w.t === 'coins' ? w.v + ' Coins' : w.t === 'card' ? (w.g === 9 ? 'Carte Holo' : 'Carte au hasard') : w.t === 'relance' ? 'Relance (ancienne)' : 'Rien (ancien)'));
        R.p = C.WH.map((w) => w.p);
        saves.forEach((r) => {
          const k = r.data && r.data.cas; if (!k) return;
          const st = k.st || {}, n = st.n || 0, hn = st.hn || 0, scn = st.scn || (st.scb ? 1 : 0);
          if (st.ads > 0) { const rw = Math.round(st.ads / (CAS_CFG.ADS.coins || 100)); adsT += st.ads; adsP.push({ id: r.user_id, rewards: rw, ads: rw * (CAS_CFG.ADS.n || 3), coins: st.ads }); }
          if (!n && !scn && !st.bet) return;
          T.players++; if (n || st.bet) T.slotPlayers++; if (scn) T.scPlayers++;
          ['bet', 'won', 'hb', 'hw', 'scb', 'scw', 'n', 'fs', 'hn'].forEach((x) => { T[x] += st[x] || 0; }); T.scn += scn;
          T.cred += (k.cred || 0) + (k.cj || 0) + (k.cc || 0);
          per.push({ id: r.user_id, n, hn, scn, bet: (st.bet || 0) + (st.hb || 0) + (st.scb || 0), won: (st.won || 0) + (st.hw || 0) + (st.scw || 0), cred: k.cred || 0 });
          (k.log || []).forEach((e) => recent.push(Object.assign({ id: r.user_id }, e)));
        });
        recent.sort((a, b) => b.t - a.t);
        const rec = recent.slice(0, 150), top = per.sort((a, b) => (b.n + b.hn + b.scn) - (a.n + a.hn + a.scn));
        T.ads = adsT; adsP.sort((a, b) => b.ads - a.ads);
        const pr = await db.getProfiles([...new Set([...rec, ...top, ...adsP].map((x) => x.id))]);
        const nm = (x) => Object.assign(x, { name: (pr[x.id] || {}).name || 'Joueur', avatar: (pr[x.id] || {}).avatar || '' });
        return ok({ runs: R, totals: T, recent: rec.map(nm), top: top.map(nm), adsPlayers: adsP.map(nm), rtp: [10, 50, 100, 1000].map((b) => ({ b, rtp: K.rtp(CAS_CFG, b).rtp })), rtpHolo: slotRtpMC(), rtpHoloBase: K.rtpH(CAS_CFG), rtpScr: CAS_CFG.SCR_P.reduce((s, p, i) => s + p * CAS_CFG.SCR_M[i], 0) });
      }
      case 'aadvent': {   // calendrier de l'Avent : voir / régler les récompenses + qui a ouvert quoi
        if (body.set) {
          if (!isOwner) throw new G.GameError('Seul le propriétaire peut changer les récompenses', 403);
          const cfg = advClean(body.cfg || {});
          await withState(uid, (S) => { S.advCfg = cfg; return {}; }, false);
          advCache = cfg; advAt = now();
          await db.logAdmin({ admin_id: uid, target_id: uid, action: 'avent', detail: { jours: Object.keys(cfg).length } }).catch(() => {});
        }
        const t = advToday(), cfg = await advCfg(), cnt = {};
        (await db.allSaves()).forEach((r) => { const a = r.data && r.data.adv; if (a && a.y === t.y) (a.d || []).forEach((d) => { cnt[d] = (cnt[d] || 0) + 1; }); });
        return ok({ cfg, today: t.day, year: t.y, counts: cnt, packs: ADV_PACKS.map((g) => [g, WPN[g]]), bets: K.DEF.BETS, fsBet: ADV_FS_BET, days: ADV_DAYS, canEdit: isOwner });
      }
      case 'aref': {   // parrainage : qui a parrainé qui, quand, refus, objectif de joueurs
        const [saves, profs] = await Promise.all([db.allSaves(), db.allProfiles()]);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p; });
        const who = (id) => ({ id, name: (nm[id] || {}).name || '(compte supprimé)', avatar: (nm[id] || {}).avatar || '' });
        const ok2 = [], no = [], par = {}; let ask = 0, skip = 0;
        saves.forEach((r) => {
          const d = r.data || {};
          if (d.refBy) { ok2.push({ f: who(r.user_id), p: who(d.refBy), t: d.refAt || 0, dAge: d.refDAge != null ? d.refDAge : null }); par[d.refBy] = (par[d.refBy] || 0) + 1; }
          else if (d.refNo) no.push({ f: who(r.user_id), p: who(d.refNo.p), t: d.refNo.t || 0, r: d.refNo.r });
          else if (d.refSkip) skip++;
          else if (d.refAsk) ask++;
        });
        const lastOf = (id) => Math.max(0, ...ok2.filter((x) => x.p.id === id).map((x) => x.t));
        const top = Object.keys(par).map((id) => Object.assign(who(id), { n: par[id], last: lastOf(id) })).sort((a, b) => b.n - a.n || b.last - a.last);
        ok2.sort((a, b) => b.t - a.t); no.sort((a, b) => b.t - a.t);
        return ok({ players: profs.length, goal: 200, ok: ok2.slice(0, 300), no: no.slice(0, 200), top, counts: { ok: ok2.length, no: no.length, skip, ask, parrains: top.length } });
      }
      case 'aholo': {   // stats et liste des Holo : qui possède quoi, par rareté, par carte, taux réel / théorique
        const [saves, profs] = await Promise.all([db.allSaves(), db.allProfiles()]);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p; });
        const R = [0, 1, 2, 3, 4, 5];
        const rows = []; let total = 0, holoOnly = 0, both = 0, nSaves = 0;
        const byRar = R.map(() => ({ n: 0, players: 0, cards: 0, tot: 0, drawn: 0, holoDrawn: 0 }));
        const perCard = {};   // id -> { n, holders }
        cards.forEach((c) => { if (c && !c[5] && byRar[c[2]]) byRar[c[2]].tot++; });
        saves.forEach((r) => {
          const d = r.data || {}, p = nm[r.user_id]; if (!p) return;
          nSaves++;
          if (d.hs && Array.isArray(d.hs.d) && Array.isArray(d.hs.h)) R.forEach((k) => { byRar[k].drawn += +d.hs.d[k] || 0; byRar[k].holoDrawn += +d.hs.h[k] || 0; });
          const list = []; const seen = {};
          Object.keys(d.holo || {}).forEach((k) => {
            const col = (d.col || {})[k] || 0, n = Math.min(d.holo[k] || 0, col);
            if (!(n > 0) || !cards[k]) return;
            list.push({ card: +k, name: cards[k][0], rar: cards[k][2], n, only: n >= col });
            if (n >= col) holoOnly++; else both++;
            const pc = perCard[k] || (perCard[k] = { n: 0, holders: 0 }); pc.n += n; pc.holders++;
          });
          if (!list.length) return;
          list.sort((x, y) => y.rar - x.rar || x.name.localeCompare(y.name, 'fr'));
          const cnt = list.reduce((t, x) => t + x.n, 0); total += cnt;
          list.forEach((x) => { byRar[x.rar].n += x.n; if (!seen[x.rar]) { seen[x.rar] = 1; byRar[x.rar].players++; } });
          rows.push({ id: r.user_id, name: p.name, avatar: p.avatar || '', count: cnt, distinct: list.length, cards: list.slice(0, 200) });
        });
        Object.keys(perCard).forEach((k) => { byRar[cards[k][2]].cards++; });
        rows.sort((x, y) => y.count - x.count || y.distinct - x.distinct);
        const topCards = Object.keys(perCard).map((k) => ({ card: +k, name: cards[k][0], rar: cards[k][2], n: perCard[k].n, holders: perCard[k].holders })).sort((x, y) => y.rar - x.rar || y.n - x.n).slice(0, 15);
        const missing = []; cards.forEach((c, k) => { if (c && !c[5] && c[2] >= 4 && !perCard[k]) missing.push({ card: k, name: c[0], rar: c[2] }); });
        missing.sort((x, y) => y.rar - x.rar || x.name.localeCompare(y.name, 'fr'));
        const th = (k) => +(C.HOLO.p[k] || 0);
        const distinctAll = Object.keys(perCard).length, totAll = byRar.reduce((t, x) => t + x.tot, 0);
        return ok({
          total, players: rows.length, allPlayers: nSaves, holoOnly, both, distinctAll, totAll,
          avg: rows.length ? +(total / rows.length).toFixed(1) : 0, max: rows[0] ? { name: rows[0].name, count: rows[0].count } : null,
          byRar: byRar.map((x, k) => Object.assign(x, { theo: th(k) })), topCards, missing: missing.slice(0, 40), rows: rows.slice(0, 300),
        });
      }
      case 'aowners': {
        const cid = +body.card;
        if (!cards[cid]) throw new G.GameError('Carte inconnue');
        const [saves, profs] = await Promise.all([db.allSaves(), db.allProfiles()]);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p; });
        const rows = [];
        saves.forEach((r) => {
          const d = r.data || {}, n = (d.col && d.col[cid]) || 0, pl = (d.pulled && d.pulled[cid]) || 0;
          if ((n > 0 || pl > 0) && nm[r.user_id]) rows.push({ id: r.user_id, name: nm[r.user_id].name, avatar: nm[r.user_id].avatar || '', count: n, pulled: pl });
        });
        rows.sort((x, y) => y.count - x.count || y.pulled - x.pulled);
        return ok({ card: cid, rows: rows.slice(0, 200) });
      }
      // ---------- tableau de bord, marché et cadeaux (admin) ----------
      case 'adash': {
        const [profs, saves, drafts, tp, players] = await Promise.all([db.allProfiles(), db.allSaves(), db.listDrafts().catch(() => []), db.countPendingTimes().catch(() => 0), db.listPlayers().catch(() => [])]);
        const t = now(), ts = (x) => (x ? Date.parse(x) || 0 : 0);
        const nm = {}; profs.forEach((p) => { nm[p.user_id] = p; });
        const parisDay = parisDayOf;
        const signups = []; for (let k = 6; k >= 0; k--) { const day = parisDay(t - k * dayMs); signups.push({ day, n: profs.filter((p) => parisDay(ts(p.created_at)) === day).length }); }
        const actMap = db.activeByDay ? await db.activeByDay(parisDay(t - 6 * dayMs)) : null;   // vrai historique : chaque jour où le joueur est venu
        const actives = []; for (let k = 6; k >= 0; k--) { const day = parisDay(t - k * dayMs); actives.push({ day, n: actMap ? (actMap[day] || 0) : profs.filter((p) => ts(p.last_seen) && parisDay(ts(p.last_seen)) === day).length }); }
        let coins = 0, opened = 0, wpTot = 0, pulledTot = 0, copiesTot = 0, holoTot = 0; const rich = [], score = players.map((p) => ({ id: p.id, name: p.name, v: p.score || 0 }));
        saves.forEach((r) => {
          const d = r.data || {}, p = nm[r.user_id]; if (!p) return;
          coins += d.money || 0; opened += d.opened || 0; Object.keys(d.pulled || {}).forEach((k) => { if (cards[k]) pulledTot += d.pulled[k] || 0; }); Object.keys(d.col || {}).forEach((k) => { if (cards[k]) copiesTot += d.col[k] || 0; }); Object.keys(d.wp || {}).forEach((g) => { wpTot += d.wp[g] || 0; }); Object.keys(d.holo || {}).forEach((k) => { if (cards[k]) holoTot += Math.min(d.holo[k] || 0, (d.col || {})[k] || 0); });
          rich.push({ id: r.user_id, name: p.name, v: d.money || 0 });
        });
        const [open, sold7] = await Promise.all([db.marketOpen(), db.marketSold(500, new Date(t - 7 * dayMs).toISOString())]);
        const sold24 = sold7.filter((l) => t - Date.parse(l.closed_at) < dayMs);
        const sum = (a) => a.reduce((n, l) => n + (l.final || 0), 0);
        const top = (a) => a.sort((x, y) => y.v - x.v).slice(0, 5);
        return ok({
          now: t,
          users: { total: profs.length, online: profs.filter((p) => t - ts(p.last_seen) < 300000).length, new24h: profs.filter((p) => t - ts(p.created_at) < dayMs).length, active24h: profs.filter((p) => t - ts(p.last_seen) < dayMs).length, active7d: profs.filter((p) => t - ts(p.last_seen) < 7 * dayMs).length },
          pending: { times: tp, cards: drafts.filter((d) => d.status === 'new').length, jury: drafts.filter((d) => d.status === 'jury').length },
          market: { offers: open.filter((l) => !isTrade(l)).length, trades: open.filter(isTrade).length, sold24: sold24.length, volume24: sum(sold24), sold7: sold7.length, volume7: sum(sold7) },
          eco: { coins, avg: profs.length ? Math.round(coins / profs.length) : 0, opened, waiting: wpTot, pulled: pulledTot, copies: copiesTot, holo: holoTot },
          signups, actives, rich: top(rich), score: top(score),
        });
      }
      case 'amarket': {
        const [open, sold] = await Promise.all([db.marketOpen(), db.marketSold(30, new Date(now() - 7 * dayMs).toISOString())]);
        const ids = [...new Set([].concat(...open.map((l) => [l.seller]), ...sold.map((l) => [l.seller, l.buyer])).filter(Boolean))];
        const pr = ids.length ? await db.getProfiles(ids) : {};
        const who = (id) => (id ? ((pr[id] || {}).name || 'Joueur') : '');
        return ok({
          now: now(),
          offers: open.filter((l) => !isTrade(l)).map((l) => ({ id: l.id, card: l.card, seller: who(l.seller), sellerId: l.seller, price: l.buynow, endsAt: Date.parse(l.ends_at) })),
          trades: open.filter(isTrade).map((l) => Object.assign({ id: l.id, seller: who(l.seller), sellerId: l.seller, endsAt: Date.parse(l.ends_at) }, tradeOf(l))),
          sold: sold.map((l) => ({ id: l.id, card: l.card, seller: who(l.seller), buyer: who(l.buyer), price: l.final, at: Date.parse(l.closed_at) })),
        });
      }
      case 'amcancel': {
        const l = await db.marketGet(+body.id);
        if (!l || l.status !== 'open') throw new G.GameError('Offre introuvable ou déjà terminée', 404);
        if (!(await db.marketUpdateIf(l.id, { status: 'open' }, { status: 'expired', closed_at: isoNow(), card_done: true, pay_done: true }))) throw new G.GameError('Offre déjà terminée');
        await db.logAdmin({ admin_id: uid, target_id: l.seller, action: isTrade(l) ? 'echange-retire' : 'offre-retiree', detail: { id: l.id } }).catch(() => {});
        await db.notify(l.seller, 'Un administrateur a retiré ' + (isTrade(l) ? 'ton échange' : 'ton offre pour « ' + cardName(cards, l.card) + ' »') + ' du marché. Tes cartes n\'ont pas bougé.').catch(() => {});
        return ok({ ok: true });
      }
      case 'agift': {
        if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
        const coins = Math.max(0, Math.min(100000, Math.floor(+body.coins) || 0)), g = +body.pack, n = Math.max(0, Math.min(10, Math.floor(+body.n) || 0));
        if (n && ![0, 2, 3, 4, 5, 6].includes(g)) throw new G.GameError('Pack inconnu');
        if (!coins && !n) throw new G.GameError('Rien à offrir : mets des Coins et/ou un pack');
        const only7 = body.who === 'active7d';
        const profs = (await db.allProfiles()).filter((p) => !only7 || t7(p));
        function t7(p) { return now() - (Date.parse(p.last_seen) || 0) < 7 * dayMs; }
        const msg = String(body.msg || '').replace(/\r\n?/g, '\n').split('\n').map((x) => x.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
        const text = (msg ? msg + '\n\n🎁 ' : '🎁 Cadeau : ') + [coins ? money(coins) + ' Coins' : '', n ? n + ' × ' + WPN[g] : ''].filter(Boolean).join(' + ') + ' (en attente dans ton compte / tes Packs en attente).';
        let done = 0;
        for (let i = 0; i < profs.length; i += 10) {
          await Promise.all(profs.slice(i, i + 10).map(async (p) => {
            try {
              await withState(p.user_id, (S) => { if (coins) S.money = Math.min(1e12, S.money + coins); if (n) { if (!S.wp) S.wp = {}; S.wp[g] = (S.wp[g] || 0) + n; } return {}; }, false);
              await db.notify(p.user_id, text).catch(() => {});
              done++;
            } catch (e) { console.error('cadeau : échec pour un joueur', e && e.message); }
          }));
        }
        await db.logAdmin({ admin_id: uid, target_id: uid, action: 'gift', detail: { coins, g: n ? g : null, n, who: only7 ? '7j' : 'tous', players: done } }).catch(() => {});
        return ok({ ok: true, players: done });
      }
      case 'aover': {
        const [profs, saves, codes] = await Promise.all([db.allProfiles(), db.allSaves(), db.codeStats()]);
        const t = now(), nm = {};
        profs.forEach((p) => { nm[p.user_id] = p; });
        const ts = (x) => (x ? Date.parse(x) || 0 : 0);
        const users = {
          total: profs.length,
          new24h: profs.filter((p) => t - ts(p.created_at) < dayMs).length,
          new7d: profs.filter((p) => t - ts(p.created_at) < 7 * dayMs).length,
          active24h: profs.filter((p) => t - ts(p.last_seen) < dayMs).length,
          active7d: profs.filter((p) => t - ts(p.last_seen) < 7 * dayMs).length,
          admins: profs.filter((p) => p.is_admin).length,
        };
        const nC = cards.length;
        const owners = Array(nC).fill(0), pulled = Array(nC).fill(0), copies = Array(nC).fill(0), mythOwn = {};
        const tot = { opened: 0, money: 0, stock: 0, copies: 0, pulled: 0, wp: {} };
        saves.forEach((r) => {
          if (!nm[r.user_id]) return;
          const d = r.data || {};
          tot.opened += d.opened || 0; tot.money += d.money || 0; tot.stock += d.stock || 0;
          Object.keys(d.wp || {}).forEach((g) => { tot.wp[g] = (tot.wp[g] || 0) + (d.wp[g] || 0); });
          Object.keys(d.col || {}).forEach((k) => {
            const n = d.col[k] || 0, c = cards[k]; if (!c || n <= 0) return;
            owners[k]++; copies[k] += n; tot.copies += n;
            if (c[2] === 5) (mythOwn[k] = mythOwn[k] || []).push({ id: r.user_id, name: nm[r.user_id].name, count: n });
          });
          Object.keys(d.pulled || {}).forEach((k) => { if (cards[k]) { pulled[k] += d.pulled[k] || 0; tot.pulled += d.pulled[k] || 0; } });
        });
        const byRarity = [0, 1, 2, 3, 4, 5].map((r) => ({ r, cards: 0, pulled: 0, copies: 0 }));
        const cardRows = [];
        cards.forEach((c, i) => {
          if (!c) return;
          byRarity[c[2]].cards++; byRarity[c[2]].pulled += pulled[i]; byRarity[c[2]].copies += copies[i];
          cardRows.push({ id: i, owners: owners[i], pulled: pulled[i], copies: copies[i] });
        });
        const mythics = cards.map((c, i) => (c && c[2] === 5 ? { id: i, owners: (mythOwn[i] || []).sort((x, y) => y.count - x.count) } : null)).filter(Boolean);
        const recent = profs.slice().sort((x, y) => ts(y.created_at) - ts(x.created_at)).slice(0, 10).map((p) => ({ id: p.user_id, name: p.name, avatar: p.avatar || '', createdAt: p.created_at || null }));
        return ok({ users, totals: tot, byRarity, cards: cardRows, mythics, recent, codes });
      }
    }
    throw new G.GameError('Action inconnue');
  }

  // Proposition de carte d'un joueur (site ou bot Discord) : mêmes règles partout
  async function submitCard(uid, body) {
    const cards = await db.getCards();
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40), cat = +body.cat, rarity = +body.rarity, descr = cleanDescr(body.descr);
    if (name.length < 2) throw new G.GameError('Donne un nom à la carte (2 caractères minimum)');
    if (!CAT_IDS.includes(cat)) throw new G.GameError('Catégorie invalide');
    if (![0, 1, 2, 3, 4, 5].includes(rarity)) throw new G.GameError('Rareté invalide');
    const drafts = await db.listDrafts();
    if (drafts.filter((d) => d.created_by === uid && d.status === 'new').length >= C.CARD_PROPOSALS_MAX) throw new G.GameError('Tu as déjà ' + C.CARD_PROPOSALS_MAX + ' propositions en attente : attends qu\'elles soient traitées');
    const lc = name.toLowerCase();
    if (nameTaken(cards, name, cat)) throw new G.GameError('Cette carte existe déjà dans cette catégorie');
    if (drafts.some((d) => String(d.name).toLowerCase() === lc && (d.cat | 0) === cat)) throw new G.GameError('Cette carte a déjà été proposée');
    const img = await storeImage(body.image);
    await db.addDraft({ name, cat, rarity, descr, img, created_by: uid, status: 'new' });
  }

  async function handle(token, body, meta = {}) {
    // Aperçu public pour la page d'accueil (avant connexion) : seulement la liste des cartes, aucune donnée de joueur.
    if (body && body.action === 'preview') return { status: 200, json: { cards: await db.getCards(), releases: C.RELEASES } };
    if (body && body.action === 'pubshare') {
      const out = await publicShare(db, body.sid);
      return out ? { status: 200, json: out } : { status: 404, json: { error: 'Lien introuvable' } };
    }
    const user = await db.getUser(token);
    if (!user) return { status: 401, json: { error: 'Connecte-toi pour jouer' } };
    const uid = user.id;
    const isOwner = adminIds.includes(user.discordId || '');
    // mode test (propriétaire seulement) : les doublons se convertissent en jetons au lieu de Coins
    const BETA = (S) => !!S;   // nouvelle version (jetons, ticket à gratter, machine Holo) : sortie pour tout le monde le 22/12
    const toJet = (S, fn) => fn();   // les jetons ont été retirés (22/12) : la vente des doublons redonne des Coins
    const isAdmin = isOwner;
    const a0 = body && body.action;
    // Anti double compte : un NOUVEAU compte créé avec Google (sans Discord) sur un appareil déjà utilisé par un autre compte est refusé.
    // Le joueur doit se connecter avec son compte existant puis lier Google dans « Paramètres du compte ».
    if (a0 === 'me' && !user.discordId && !(await db.loadSave(uid))) {
      const dvH = netHash(typeof body.dv === 'string' ? body.dv.slice(0, 64) : '');
      const hit = dvH && (await db.allSaves()).find((r) => r.user_id !== uid && r.data && (r.data.dvH || []).includes(dvH));
      if (hit) {
        await db.deleteUser(uid).catch(() => {});
        return { status: 409, json: { dup: true, error: 'Tu as déjà un compte Edit Legends sur cet appareil. Connecte-toi avec Discord, puis lie ton compte Google dans « Paramètres du compte » (👤).' } };
      }
    }
    // profil et jour d'activité : une fois toutes les 10 min par joueur (et à chaque chargement), pas à chaque clic
    const pk = uid + '|' + parisDayOf(now());
    if (a0 === 'me' || !profSeen.has(pk) || now() - profSeen.get(pk) > 600000) {
      const sv0 = await db.loadSave(uid).catch(() => null);
      if (sv0 && sv0.data && sv0.data.cav) user.avatar = sv0.data.cav;   // avatar choisi sur le site
      await db.upsertProfile(user, isAdmin);
      if (db.markActive) await db.markActive(uid, parisDayOf(now())).catch(() => {});
      if (profSeen.size > 5000) profSeen.clear();
      profSeen.set(pk, now());
    }   // jour d'activité (stats « actifs par jour »)
    const admin = isAdmin || (await db.isAdmin(uid));
    const cards = await db.getCards();
    const a = body && body.action;
    let result;
    await settleBoards().catch(() => {});   // toujours AVANT d'agir sur la sauvegarde du joueur : sinon sa première action après lundi minuit efface ses runs de la semaine écoulée avant le versement

    try {
      switch (a) {
        case 'me': {
          await settleMarket(cards).catch(() => {});
          const dvH = netHash(typeof body.dv === 'string' ? body.dv.slice(0, 64) : '');
          result = await withState(uid, (S) => { if (S.ipH) delete S.ipH; if (dvH) S.dvH = pushUniq(S.dvH, dvH, 6); return {}; });
          const pr = (await db.getProfile(uid)) || {};
          const Wd = await wipedIds(); const cardsOut = Wd.length ? cards.map((c, i) => (c && Wd.includes(i) ? c.slice(0, 5).concat(2) : c)) : cards;
          return { status: 200, json: { state: result.S, cards: cardsOut, config: Object.assign(publicConfig(), { CASINO: K.publicCas(CAS_CFG) }), isAdmin: admin, isOwner, perms: admin && !isOwner ? await db.getPerms(uid).catch(() => null) : null, isJury: !!(await db.isJury(uid)), mycard: await myCardInfo(uid, cards).catch(() => null), advent: await advPublic(result.S).catch(() => null), ref: { code: refCode(uid), n: result.S.refN || 0 }, login: { discord: !!user.discordId, google: !!user.google }, profile: { id: uid, name: pr.name || user.name, avatar: pr.avatar != null ? pr.avatar : user.avatar, custom: pr.custom_name || '', noAvatar: !!pr.no_avatar, discordName: pr.d_name || user.name } } };
        }
        case 'open': {
          result = await withState(uid, (S) => {
            if (body.kind === 'free') {
              const n = Math.max(1, Math.min(10, Math.floor(+body.n) || 1));
              const ids = [], holo = [];
              for (let k = 0; k < n; k++) {
                try { const r = G.openFree(S, cards, rand, now()); ids.push(...r); holo.push(...(r.holo || r.map(() => false))); } catch (e) { if (k === 0) throw e; break; }
              }
              return { cards: ids, holo };
            }
            if (body.kind === 'buy') return G.queuePack(S, +body.g);   // acheté = mis dans les packs en attente, pas ouvert tout de suite
            throw new G.GameError('Type de pack inconnu');
          });
          break;
        }
        case 'sell': {
          // « tout vendre » garde les exemplaires proposés au marché ou en échange, plus un exemplaire qui reste après leur vente
          let keep = null;
          if (body.all) {
            const openAll = await db.marketOpen();
            keep = {};
            cards.forEach((c, i) => { if (c) { const k = Math.max(listedCount(openAll, uid, i, false), listedCount(openAll, uid, i, true)); if (k) keep[i] = k + 1; /* + 1 : il t'en reste un une fois l'offre conclue */ } });
            /* « tout sauf » : les raretés exclues (0 à 5) ne sont jamais vendues, il reste tous leurs exemplaires */
            const exc = Array.isArray(body.except) ? body.except.map(Number).filter((r) => r >= 0 && r <= 5) : [];
            if (exc.length) cards.forEach((c, i) => { if (c && exc.includes(c[2])) keep[i] = 1e9; });
          }
          // une carte proposée au marché ou en échange ne compte pas comme doublon : on garde un exemplaire de plus
          const lim1 = !body.all ? await listedMax(uid, +body.i) : 0;
          result = await withState(uid, (S) => {
            if (!body.all && lim1 && G.normalOf(S, +body.i) - 1 - lim1 < 1) throw new G.GameError('Cette carte est proposée au marché ou en échange : tu ne peux pas la vendre tant que l\'offre existe.');
            return toJet(S, () => ({ gain: body.all ? G.sellAll(S, cards, keep) : G.sellOne(S, cards, +body.i) }));
          });
          break;
        }
        case 'sellholo': {
          // vend UNE Holo en double (il en reste toujours au moins une) au prix de la carte x SELL_MULT
          result = await withState(uid, (S) => {
            const i = +body.i;
            if (!cards[i] || !(G.holoOf(S, i) > 1)) throw new G.GameError('Aucune Holo en double à vendre');
            G.releaseCard(S, i, true);
            const v = C.RAR[cards[i][2]].v * ((C.HOLO && C.HOLO.SELL_MULT) || 2);
            return toJet(S, () => { S.money = Math.min(1e12, S.money + v); S.sold = (S.sold || 0) + 1; return { gain: v }; });
          });
          break;
        }
        case 'sellmany': {
          const limMap = {};
          for (const it of Array.isArray(body.items) ? body.items.slice(0, 500) : []) { const i = Array.isArray(it) ? +it[0] : NaN; if (cards[i] && !(i in limMap)) limMap[i] = await listedMax(uid, i); }
          result = await withState(uid, (S) => {
            const take = {}; for (const it of Array.isArray(body.items) ? body.items : []) { const i = Array.isArray(it) ? +it[0] : NaN; take[i] = (take[i] || 0) + (Math.floor(+it[1]) || 0); }
            Object.keys(take).forEach((k) => { const l = limMap[k] || 0; if (l && take[k] > G.normalOf(S, k) - l - 1) throw new G.GameError('« ' + cards[k][0] + ' » est proposée au marché ou en échange : tu ne peux pas la vendre tant que l\'offre existe.'); });
            return toJet(S, () => G.sellMany(S, cards, body.items));
          });
          break;
        }
        case 'openall': {
          // ouvre tous les packs et cartes en attente (sauf « Mythique au choix », qui demande un choix) ; 100 packs max par appel
          let nb = 0;
          result = await withState(uid, (S) => {
            const ids = [], holo = [];
            const take = (r) => { ids.push(...r); holo.push(...(r.holo || r.map(() => false))); };
            for (const g of [0, 2, 3, 4, 10, 6, 8, 9]) {
              while ((S.wp[g] || 0) > 0 && nb < 100) { take(G.openWaiting(S, cards, g, rand)); nb++; }
            }
            while (Array.isArray(S.wc) && S.wc.length && nb < 100) { take(G.openWaiting(S, cards, 7, rand)); nb++; }
            if (!nb) throw new G.GameError('Aucun pack en attente');
            return { cards: ids, holo };
          });
          break;
        }
        case 'openwp': {
          result = await withState(uid, (S) => { const r = G.openWaiting(S, cards, +body.g, rand, body.card === undefined ? undefined : +body.card); return { cards: r.slice(), holo: r.holo || r.map(() => false) }; });
          break;
        }
        case 'prefs': {
          result = await withState(uid, (S) => { G.sanitizePrefs(S, body.prefs || {}, cards); return {}; });
          return { status: 200, json: { ok: true } };
        }
        case 'spinpay': {
          // tour de roue payé en Coins (sans code) : ne compte pas comme un run
          result = await withState(uid, (S) => {
            if (S.money < C.SPIN_PRICE) throw new G.GameError('Pas assez de Coins');
            S.money -= C.SPIN_PRICE; S.spins = (S.spins || 0) + 1;
            return G.spinForReward(S, rand, cards);
          });
          break;
        }
        case 'code': {
          const code = normalizeCode(body.code);
          let locked = 0;
          // 1) verrou anti-devinette
          result = await withState(uid, (S) => { if (S.lock && now() < S.lock) locked = Math.ceil((S.lock - now()) / 1000); return {}; });
          if (locked) return { status: 429, json: { error: 'Trop d\'essais, attends ' + locked + ' s' } };
          // 2) consommation atomique et définitive du code
          const used = codeFormatOk(code) && (await db.useCode(code, uid));
          if (!used) {
            let lockMsg = null;
            await withState(uid, (S) => {
              S.bad = (S.bad || 0) + 1;
              if (S.bad >= C.BAD_TRIES) { S.bad = 0; S.lock = now() + C.LOCK_MS; lockMsg = 'Trop d\'essais, attends ' + Math.ceil(C.LOCK_MS / 1000) + ' s'; }
              return {};
            });
            return { status: 400, json: { error: lockMsg || 'Code invalide ou déjà utilisé' } };
          }
          // 3) la roue décide
          try {
            const bst = G.wheelBoost(now());
            result = await withState(uid, (S) => { S.bad = 0; G.trackRun(S, now()); return G.spinForReward(S, rand, cards, bst); });
          } catch (e) { await db.unuseCode(code); throw e; }
          break;
        }
        // ---------- parrainage : code demandé une seule fois, à la création du compte ----------
        case 'advclaim': {
          const t = advToday(), d = Math.floor(+body.d) || 0;
          if (!t.day) throw new G.GameError('Le calendrier de l\'Avent est fermé');
          if (d < 1 || d > ADV_DAYS) throw new G.GameError('Case inconnue');
          if (d > t.day) throw new G.GameError('Cette case s\'ouvre le ' + d + ' décembre à minuit');
          if (!advCan(t, d)) throw new G.GameError('Trop tard : la case du ' + d + ' décembre ne pouvait être ouverte que ce jour-là');
          const r = (await advCfg())[d];
          if (!r) throw new G.GameError('Pas encore de cadeau dans cette case, reviens plus tard');
          const res = await withState(uid, (S) => {
            if (!S.adv || S.adv.y !== t.y) S.adv = { y: t.y, d: [] };
            if (S.adv.d.includes(d)) throw new G.GameError('Case déjà ouverte');
            S.adv.d.push(d);
            if (r.coins) S.money = Math.min(1e12, S.money + r.coins);
            if (r.jet) S.money = Math.min(1e12, S.money + r.jet);   // jours réglés en jetons : donnés en Coins
            if (r.n) { if (!S.wp) S.wp = {}; S.wp[r.g] = (S.wp[r.g] || 0) + r.n; }
            if (r.fs) { const k = K.cas(S); if (!k.free) k.fbet = r.fb || ADV_FS_BET; k.free += r.fs; }
            return {};
          }, false);
          return { status: 200, json: { ok: true, d, r: advLabel(r), state: res.S, advent: await advPublic(res.S) } };
        }
        case 'refskip': {
          await withState(uid, (S) => { if (S.refAsk) S.refSkip = now(); delete S.refAsk; return {}; }, false);
          return { status: 200, json: { ok: true } };
        }
        case 'refcode': {
          const code = normalizeCode(body.code);
          const st = (await withState(uid, (S) => ({ ask: !!S.refAsk && !S.refBy, dvH: S.dvH || [] }), false)).extra;
          if (!st.ask) throw new G.GameError('Le code de parrainage se met seulement à la création du compte');
          const stop = async (msg, why) => {
            await withState(uid, (S) => { delete S.refAsk; if (why) S.refNo = { r: why.r, p: why.parrain, t: now() }; return {}; }, false);
            if (why) await db.logAdmin({ admin_id: uid, target_id: why.parrain || uid, action: 'parrainage-refuse', detail: { code, raison: why.r } }).catch(() => {});
            return { status: 400, json: { error: msg, done: true } };
          };
          const bad = async () => {
            let left = 0;
            await withState(uid, (S) => { S.refBad = (S.refBad || 0) + 1; left = REF.BAD_MAX - S.refBad; if (left <= 0) delete S.refAsk; return {}; }, false);
            return { status: 400, json: { error: left > 0 ? 'Code de parrainage introuvable' : 'Code introuvable, trop d\'essais : tu peux continuer sans parrain', done: left <= 0 } };
          };
          if (code.length !== 6) return bad();
          const parrain = (await db.allProfiles()).find((p) => refCode(p.user_id) === code);
          if (!parrain) return bad();
          if (parrain.user_id === uid) return { status: 400, json: { error: 'C\'est ton propre code 😉' } };
          const dc = discordCreated(user.discordId), dAge = dc ? Math.floor((now() - dc) / dayMs) : null;
          const [pp, mp] = await Promise.all([db.getProfile(parrain.user_id), db.getProfile(uid)]);
          const pNames = [parrain.name, pp && pp.d_name, pp && pp.custom_name].filter(Boolean), fNames = [user.name, mp && mp.name, mp && mp.custom_name].filter(Boolean);
          if (namesLinked(pNames, fNames)) return stop('Parrainage refusé : ton pseudo ressemble trop à celui de ton parrain (double compte).', { parrain: parrain.user_id, r: 'meme-pseudo' });
          const myDv = st.dvH.concat(netHash(typeof body.dv === 'string' ? body.dv.slice(0, 64) : '')).filter(Boolean);
          const day = parisDayOf(now()), fId = user.discordId || uid;
          // vérifications sur le compte du parrain (sans rien modifier)
          const chk = (await withState(parrain.user_id, (P) => ({
            same: (P.dvH || []).some((x) => myDv.includes(x)),
            again: (P.refs || []).includes(fId),
          }), false)).extra;
          if (chk.same) return stop('Parrainage refusé : ton compte est sur le même appareil que ton parrain (double compte).', { parrain: parrain.user_id, r: 'meme-appareil' });
          if (chk.again) return stop('Ce compte Discord a déjà été parrainé par ce joueur.', { parrain: parrain.user_id, r: 'deja-parraine' });
          // le filleul est lié une fois pour toutes et reçoit un pack, puis le parrain reçoit le sien
          const fRes = await withState(uid, (S) => { if (!S.refAsk || S.refBy) throw new G.GameError('Code de parrainage déjà utilisé'); S.refBy = parrain.user_id; S.refAt = now(); if (dAge != null) S.refDAge = dAge; delete S.refAsk; if (!S.wp) S.wp = {}; S.wp[REF.PACK] = (S.wp[REF.PACK] || 0) + 1; return {}; }, false);
          await withState(parrain.user_id, (P) => {
            if (!P.wp) P.wp = {};
            P.wp[REF.PACK] = (P.wp[REF.PACK] || 0) + 1;
            P.refN = (P.refN || 0) + 1;
            P.refs = pushUniq(P.refs, fId, 2000);
            P.refDay = P.refDay && P.refDay.d === day ? { d: day, n: P.refDay.n + 1 } : { d: day, n: 1 };
            return {};
          }, false);
          const pr = (await db.getProfile(uid)) || {};
          await db.notify(parrain.user_id, '🤝 ' + (pr.name || user.name || 'Un nouveau joueur') + ' s\'est inscrit avec ton code de parrainage : +1 Pack Épique+ (dans tes Packs en attente) !').catch(() => {});
          await db.logAdmin({ admin_id: uid, target_id: parrain.user_id, action: 'parrainage', detail: { code, dAge } }).catch(() => {});
          return { status: 200, json: { ok: true, parrain: parrain.name || '', state: fRes.S } };
        }
        // ---------- casino (tout est tiré ici, jamais dans la page) ----------
        case 'casins': { result = await withState(uid, (S) => (BETA(S) ? K.credInsert(S, body.v, true) : K.slotInsert(S, body.v)), false); break; }
        case 'casspin': {
          result = await withState(uid, (S) => {
            if (!BETA(S)) return K.slotSpin(S, CAS_CFG, body.b, rand, now(), false);
            // mode test : chaque tour se paie directement en jetons, les gains vont directement en Coins
            const k = K.cas(S), b = Math.floor(+body.b);
            // la mise se prend dans le crédit (jetons d'abord, puis Coins) ; les gains vont dans le crédit, en Coins
            let src = '';
            if (!k.free) { if (!CAS_CFG.BETS.includes(b)) throw new G.GameError('Mise inconnue'); src = K.credPay(k, b); k.cred = b; } else k.cred = 0;
            const r = K.slotSpin(S, CAS_CFG, b, rand, now(), true);
            const lg = k.log && k.log[k.log.length - 1]; if (lg && !lg.f) lg.c = src;
            k.cc = Math.min(1e12, k.cc + k.cred); k.cred = 0; r.cred = 0; r.jet = S.jet; r.cj = k.cj; r.cc = k.cc;
            return r;
          }, false); break;
        }
        case 'scratch': { result = await withState(uid, (S) => { if (!BETA(S)) throw new G.GameError('Bientôt disponible'); return K.scratch(S, CAS_CFG, body.c, rand, now(), 'cred'); }, false); break; }
        case 'setbeta': {   // mode test : le propriétaire voit la prochaine mise à jour avant tout le monde
          if (!isOwner) throw new G.GameError('Réservé au propriétaire', 403);
          result = await withState(uid, (S) => { S.beta = !!body.on; return { beta: S.beta }; }, false); break;
        }
        case 'cascash': { result = await withState(uid, (S) => (BETA(S) ? K.credCash(S) : K.slotCash(S)), false); break; }
        case 'hlstart': { result = await withState(uid, (S) => K.hlStart(S, CAS_CFG, cards, C.RAR, body.b, rand), false); break; }
        case 'hlguess': { result = await withState(uid, (S) => K.hlGuess(S, CAS_CFG, cards, C.RAR, body.d, rand, now()), false); break; }
        case 'hlcash': { result = await withState(uid, (S) => K.hlCash(S, now()), false); break; }
        case 'adstart': { result = await withState(uid, (S) => K.adStart(S, CAS_CFG, parisDayOf(now()), now()), false); break; }
        case 'adclaim': { result = await withState(uid, (S) => { const m0 = S.money; const r = K.adClaim(S, CAS_CFG, parisDayOf(now()), now()); return r; }, false); break; }
        case 'admin': {   // « Mes outils » : Coins, packs et cartes pour son propre compte, réservé au propriétaire
          if (!isOwner) return { status: 403, json: { error: 'Réservé au propriétaire' } };
          result = await withState(uid, (S) => G.adminAction(S, cards, body.a, body.v, +body.i, rand, now()), false);
          break;
        }

        // ---------- communauté ----------
        case 'board': {
          await settleBoards().catch(() => {});   // récompenses de la semaine écoulée, versées dès la première visite après lundi minuit
          const sort = RANK_SORTS.includes(body.sort) ? body.sort : 'score';
          if (body.scope === 'friends') return { status: 200, json: await friendsBoard(uid, sort, body.period === 'week' ? 'week' : 'all') };
          const top = Math.max(boardTop, Math.min(300, Math.floor(+body.limit) || boardTop));   // le site demande tout le classement (300 max)
          const period = body.period === 'day' || body.period === 'week' ? body.period : 'all';
          const pkey = period === 'day' ? G.parisKeys(now()).dk : G.parisKeys(now()).wk;
          const launch = period !== 'all' && pkey <= (opts.periodAll || C.PERIOD_ALL || {})[period];   // site tout neuf : la période = tout l'historique
          if (period !== 'all' && !launch) {
            // période en cours (heure de Paris) : points et runs gagnés depuis minuit / lundi minuit
            const keys = G.parisKeys(now());
            const ps = sort === 'runs' ? 'runs' : 'score';
            const all = (await db.periodBoard(period, period === 'day' ? keys.dk : keys.wk)).filter((r) => r[ps] > 0)
              .sort((a, b) => b[ps] - a[ps] || (a.id < b.id ? -1 : 1));
            const decorate = async (list, off) => { const pr = await db.getProfiles(list.map((r) => r.id)); return list.map((r, i) => Object.assign({}, r, { rank: off + i + 1, name: (pr[r.id] || {}).name || 'Joueur', avatar: (pr[r.id] || {}).avatar || '' })); };
            const rows = await decorate(all.slice(0, top), 0);
            const idx = all.findIndex((r) => r.id === uid); const rank = idx >= 0 ? idx + 1 : null;
            let near = null;
            if (rank && rank > top) { const off = Math.max(top, rank - 2); near = await decorate(all.slice(off, rank + 1), off); }
            const sm = (await db.getSummaries([uid]))[uid] || EMPTY_SUM;
            const mine = idx >= 0 ? all[idx] : { score: 0, runs: 0 };
            await attachTitles([...rows, ...(near || [])]);
            return { status: 200, json: { sort: ps, period, rows, near, total: all.length, me: Object.assign({ rank }, sm, { score: mine.score, runs: mine.runs }) } };
          }
          if (sort === 'runs') {
            const all = await db.runsBoard();
            const decorate = async (list, off) => { const pr = await db.getProfiles(list.map((r) => r.id)); return list.map((r, i) => Object.assign({}, r, { rank: off + i + 1, name: (pr[r.id] || {}).name || 'Joueur', avatar: (pr[r.id] || {}).avatar || '' })); };
            const rows = await decorate(all.slice(0, top), 0);
            const sm = (await db.getSummaries([uid]))[uid] || EMPTY_SUM;
            const idx = all.findIndex((r) => r.id === uid); const rank = idx >= 0 ? idx + 1 : null;
            let near = null;
            if (rank && rank > top) { const off = Math.max(top, rank - 2); near = await decorate(all.slice(off, rank + 1), off); }
            await attachTitles([...rows, ...(near || [])]);
            return { status: 200, json: { sort, period, launch, rows, near, total: all.length, me: Object.assign({ rank }, sm, { runs: idx >= 0 ? all[idx].runs : 0 }) } };
          }
          const rows = (await db.leaderboard(sort, top, 0)).map((r, i) => Object.assign({ rank: i + 1 }, r));
          const m = (await db.getSummaries([uid]))[uid] || EMPTY_SUM;
          let rank = null, near = null;
          if (!m.hidden && m.owned > 0) rank = await db.rankOf(sort, m[sort], uid);
          // Hors du haut du classement : le joueur juste au-dessus, lui, et celui juste en dessous
          if (rank && rank > top) {
            const offset = Math.max(top, rank - 2);
            near = (await db.leaderboard(sort, rank - offset + 1, offset)).map((r, i) => Object.assign({ rank: offset + i + 1 }, r));
          }
          await attachTitles([...rows, ...(near || [])]);
          return { status: 200, json: { sort, period, launch, rows, near, total: await db.rankedCount(), me: Object.assign({ rank }, m) } };
        }
        case 'missions': {
          const ext = await missionExt(uid);
          result = await withState(uid, (S) => { S.runs = Math.max(S.runs || 0, ext.runs); S.fr = ext.friends; return {}; }, false);
          const st = await db.titleStats();
          return { status: 200, json: Object.assign({ state: result.S }, M.view(result.S, M.context(result.S, cards, stored(result.S), now()), st)) };
        }
        case 'claim': {
          // sans requête supplémentaire : amis et runs viennent des valeurs enregistrées à l'ouverture de l'onglet
          let got = null;
          result = await withState(uid, (S) => { got = M.claim(S, M.context(S, cards, stored(S), now()), Array.isArray(body.ids) ? body.ids.map(String).slice(0, 80) : null); return {}; }, false);
          try {
            const gp = (got && got.packs || []).map((x) => x.label || ('pack ' + x.rw + ' x' + x.n)).join(', '), gt = (got && got.titles || []).length;
            await db.logAct({ user_id: uid, action: 'claim', detail: ('Récupère ses récompenses de missions : ' + (gp || 'aucun pack') + (gt ? ' + ' + gt + ' titre(s)' : '') + (result.S ? ' | solde : ' + result.S.money + ' Coins' : '')).slice(0, 1800) });
          } catch (e) { /* journal */ }
          const st = await db.titleStats();
          return { status: 200, json: Object.assign({ state: result.S, got }, M.view(result.S, M.context(result.S, cards, stored(result.S), now()), st)) };
        }
        case 'settitle': {
          const id = body.id === null || body.id === '' || body.id === undefined ? null : String(body.id);
          result = await withState(uid, (S) => {
            if (id !== null && !(S.titles || {})[id]) throw new G.GameError('Titre non débloqué', 403);
            S.title = id; return {};
          }, false);
          const st = await db.titleStats();
          return { status: 200, json: Object.assign({ state: result.S }, M.view(result.S, M.context(result.S, cards, stored(result.S), now()), st)) };
        }
        case 'search': {
          const q = String(body.q || '').trim().slice(0, 40);
          if (q.length < 1) return { status: 200, json: { rows: [] } };
          const rels = await relMap(uid);
          const ql = q.toLowerCase();
          const rows = (await db.searchProfiles(q, uid)).sort((x, y) => (String(y.name).toLowerCase().startsWith(ql) ? 1 : 0) - (String(x.name).toLowerCase().startsWith(ql) ? 1 : 0) || String(x.name).localeCompare(String(y.name), 'fr')).slice(0, 8);
          return { status: 200, json: { rows: rows.map((r) => Object.assign(r, { rel: rels[r.id] || '' })) } };
        }
        case 'fsuggest': {   // 5 joueurs récemment actifs qui ne sont pas encore amis (différents à chaque appel)
          const rels = await relMap(uid);
          const recent = await db.recentSeen(80);
          let pool = recent.filter((p) => p.user_id !== uid && !rels[p.user_id]);
          const sums = await db.getSummaries(pool.map((p) => p.user_id));
          pool = pool.filter((p) => !(sums[p.user_id] || {}).hidden && ((sums[p.user_id] || {}).owned || 0) > 0);
          for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
          return { status: 200, json: { rows: pool.slice(0, 5).map((p) => ({ id: p.user_id, name: p.name, avatar: p.avatar || '', owned: (sums[p.user_id] || {}).owned || 0, score: (sums[p.user_id] || {}).score || 0, rel: '' })) } };
        }
        case 'friends': return { status: 200, json: await friendsOverview(uid) };
        case 'fadd': {
          const id = String(body.id || '');
          if (!id || id === uid) throw new G.GameError('Joueur invalide');
          if (!(await db.getProfile(id))) throw new G.GameError('Joueur introuvable', 404);
          const row = await db.getFriendRow(uid, id);
          if (row && row.status === 'accepted') return { status: 200, json: { rel: 'friend' } };
          if (row && row.a === id) { await db.setFriendStatus(id, uid, 'accepted'); return { status: 200, json: { rel: 'friend' } }; }
          if (row) return { status: 200, json: { rel: 'sent' } };
          const all = await db.listFriends(uid);
          if (all.length >= 300) throw new G.GameError('Liste d\'amis pleine');
          if (all.filter((r) => r.status === 'pending' && r.a === uid).length >= 50) throw new G.GameError('Trop de demandes en attente');
          await db.addFriendRow(uid, id);
          return { status: 200, json: { rel: 'sent' } };
        }
        case 'faccept': {
          const id = String(body.id || '');
          const row = await db.getFriendRow(uid, id);
          if (!row || row.status !== 'pending' || row.b !== uid) throw new G.GameError('Aucune demande de ce joueur', 404);
          await db.setFriendStatus(id, uid, 'accepted');
          return { status: 200, json: { rel: 'friend' } };
        }
        case 'fremove': {
          await db.deleteFriend(uid, String(body.id || ''));
          return { status: 200, json: { rel: 'none' } };
        }
        case 'profile': {
          const id = String(body.id || '');
          const p = await db.getProfile(id);
          if (!p) throw new G.GameError('Joueur introuvable', 404);
          const sum = (await db.getSummaries([id]))[id] || EMPTY_SUM;
          const rel = id === uid ? 'self' : await relation(uid, id);
          const canSee = rel === 'self' || rel === 'friend';
          if (sum.hidden && !canSee && !admin) throw new G.GameError('Ce profil est privé', 403);
          const out = { id, name: p.name, avatar: p.avatar || '', owned: sum.owned, mythics: sum.mythics, score: sum.score, opened: sum.opened, hidden: sum.hidden, rel, since: p.created_at || null };
          if (!sum.hidden && sum.owned > 0) out.rank = await db.rankOf('score', sum.score, id);
          const row = await db.loadSave(id);
          const T = G.normalizeState(row ? row.data : {}, now());
          { const hs = G.summary(T, cards); out.holo = hs.holo; out.holoRar = hs.holoRar; }   // Holo possédées (total et par rareté) : visibles sur le profil
          await attachTitles([out]);
          const vv = T.vitrine.map((x, q) => [x, q]).filter((a) => a[0] != null && (T.col[a[0]] || 0) > 0);
          out.vitrine = vv.map((a) => a[0]);
          out.vitrineHs = vv.map(([x, q]) => (Array.isArray(T.vith) ? (T.vith[q] && G.holoOf(T, x) ? 1 : 0) : (G.holoOf(T, x) ? (G.normalOf(T, x) > 0 ? 2 : 1) : 0)));   // état Holo choisi pour chaque carte de la vitrine   // état Holo de chaque carte de la vitrine (0 normale, 1 Holo, 2 Holo+normale)
          if (canSee) { out.col = T.col; out.team = T.team; out.extra = T.extra; }
          return { status: 200, json: { profile: out } };
        }
        // battement de coeur : upsertProfile (ci-dessus) a déjà mis à jour « vu pour la dernière fois »
        case 'ping': {
          const fr = await db.listFriends(uid);
          const anns = await db.listAnnouncements(5);
          const notes = await db.listNotes(uid);
          await settleTimes().catch(() => {});
    await settleBoards().catch(() => {});
          await settleMarket(cards).catch(() => {});
          const tp = admin ? await db.countPendingTimes().catch(() => 0) : 0;
          let cp = 0;
          if (admin) { try { cp = (await db.listDrafts()).filter((d) => d.status === 'new').length; } catch (e) { /* pastille facultative */ } }
          let mc = 0;
          try { const sv = await db.loadSave(uid); if (sv) { const T2 = G.normalizeState(sv.data, now()); mc = M.readyCount(T2, M.context(T2, cards, stored(T2), now())); } } catch (e) { /* pastille facultative */ }
          return { status: 200, json: { ok: true, mc, tp, cp, reqs: fr.filter((r) => r.status === 'pending' && r.b === uid).length, ann: anns.map((x) => ({ id: x.id, text: x.text, at: x.created_at })), notes: notes.map((x) => ({ id: x.id, text: x.text, at: x.created_at })) } };
        }
        // ---------- propositions de cartes par les joueurs ----------
        case 'cardsubmit': { await submitCard(uid, body); return { status: 200, json: { ok: true } }; }
        case 'notread': {
          await db.readNotes(uid, (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Number.isFinite).slice(0, 20));
          return { status: 200, json: { ok: true } };
        }
        case 'cardmine': {
          const drafts = (await db.listDrafts()).filter((d) => d.created_by === uid);
          return { status: 200, json: { rows: drafts.map((d) => ({ id: d.id, name: d.name, cat: d.cat, rarity: d.rarity, img: d.img || '', status: d.status || 'jury' })) } };
        }
        case 'cardmydel': {
          const d = await db.getDraft(+body.id);
          if (!d || d.created_by !== uid) throw new G.GameError('Proposition introuvable', 404);
          if (d.status !== 'new') throw new G.GameError('Cette carte est déjà acceptée : tu ne peux plus l\'annuler');
          await db.deleteDraft(d.id);
          return { status: 200, json: { ok: true } };
        }
        case 'namechk': {   // vérifie un pseudo pendant la saisie (sans rien changer)
          const c = cleanName(body.name);
          if (c === null || !c) return { status: 200, json: { ok: false, why: 'Pseudo invalide : 2 à 20 caractères (lettres, chiffres, espace, _ . -)' } };
          if (await db.nameTaken(c, uid)) return { status: 200, json: { ok: false, why: 'Ce pseudo est déjà pris' } };
          return { status: 200, json: { ok: true } };
        }
        case 'setident': {
          const pr = await db.getProfile(uid);
          let custom = pr && pr.custom_name || '';
          if (body.name !== undefined) {
            const c = cleanName(body.name);
            if (c === null) throw new G.GameError('Pseudo invalide : 2 à 20 caractères (lettres, chiffres, espace, _ . -)');
            if (c && await db.nameTaken(c, uid)) throw new G.GameError('Ce pseudo est déjà pris');
            custom = c;
          }
          let noAvatar = typeof body.noAvatar === 'boolean' ? body.noAvatar : !!(pr && pr.no_avatar), av;
          if (body.avData) {   // logo envoyé depuis les fichiers du joueur (recadré en 256 px dans la page)
            const day = parisDayOf(now());
            const lim = (await withState(uid, (S) => { const u = S.avUp && S.avUp.d === day ? S.avUp.n : 0; if (u >= 5) throw new G.GameError('Tu as déjà changé 5 fois de logo aujourd\'hui, réessaie demain'); S.avUp = { d: day, n: u + 1 }; return {}; }, false));
            const u = await storeImage(body.avData);
            const m = /\/storage\/v1\/object\/public\/cards\/([A-Za-z0-9._-]+)$/.exec(u);
            body.av = m ? '/cimg/' + m[1] : '';
          }
          if (body.av !== undefined) {   // avatar choisi dans la liste (/img/av/N.png), envoyé (/cimg/…) ou '' = photo du compte
            av = typeof body.av === 'string' && (/^\/img\/av\/([1-9]|1[0-2])\.png$/.test(body.av) || /^\/cimg\/c[a-z0-9]+\.(webp|png|jpg)$/.test(body.av)) ? body.av : '';
            await withState(uid, (S) => { if (av) S.cav = av; else delete S.cav; return {}; }, false);
            noAvatar = false; if (!av) av = undefined;
          }
          return { status: 200, json: { profile: await db.setIdentity(uid, custom, noAvatar, av) } };
        }
        // ---------- classement des temps de la map ----------
        case 'times': return { status: 200, json: await timesView(uid, body.device) };
        case 'timesubmit': {
          const ms = T.parseTime(body.time);
          if (ms == null) throw new G.GameError('Temps invalide : écris le temps restant affiché par le chrono (moins de 10:00), comme 7:52.000');
          const link = T.cleanLink(body.link);
          if (!link) throw new G.GameError('Lien de la vidéo invalide : il doit commencer par https://');
          const device = T.DEVICES.includes(body.device) ? body.device : null;
          let platform = T.PLATFORMS.includes(body.platform) ? body.platform : null;
          if (device === 'Switch' || device === 'Mobile') platform = device;
          if (!device) throw new G.GameError('Choisis ton périphérique');
          if (!platform) throw new G.GameError('Choisis ta plateforme');
          const wk = G.parisKeys(now()).wk;
          const mine = await db.listTimes({ week: wk, user: uid });
          if (mine.filter((r) => r.status === 'pending').length >= C.TIME_MAX_PENDING) throw new G.GameError('Tu as déjà ' + C.TIME_MAX_PENDING + ' temps en attente de validation');
          const best = Math.max(0, ...mine.filter((r) => r.status === 'accepted' && r.device === device).map((r) => r.ms));
          if (ms <= best) throw new G.GameError('Ton meilleur temps validé cette semaine (' + device + ') est ' + T.fmtTime(best) + ' : propose un meilleur temps (plus de temps restant au chrono)');
          await db.addTime({ user_id: uid, week: wk, ms, link, note: String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 200), device, platform, hide_run: body.hide === true, status: 'pending' });
          return { status: 200, json: { ok: true } };
        }
        case 'timedel': {
          const r = await db.getTime(+body.id);
          if (!r || r.user_id !== uid) throw new G.GameError('Temps introuvable', 404);
          if (r.status !== 'pending') throw new G.GameError('Ce temps est déjà traité');
          await db.deleteTime(r.id);
          return { status: 200, json: { ok: true } };
        }
        // ---------- Propositions de biographie (tout joueur, même sans carte) ----------
        case 'biolist': { const mine = (await db.listBios()).filter((b) => b.user_id === uid).slice(-30).reverse(); return { status: 200, json: { rows: mine.map((b) => ({ id: b.id, card: b.card, status: b.status, reason: b.reason || '', descr: b.descr })) } }; }
        case 'biosave': {
          const ci = +body.card;
          if (!cards[ci]) throw new G.GameError('Carte introuvable', 404);
          const d = cleanDescr(body.descr);
          if (!d) throw new G.GameError('Écris au moins une information');
          if (badText(d)) throw new G.GameError('Texte refusé : pas d\'obscénité ni d\'insulte (sanction possible)');
          if (d === (cards[ci][3] || '')) throw new G.GameError('Rien n\'a changé par rapport au texte actuel');
          const mine = (await db.listBios()).filter((b) => b.user_id === uid && b.status === 'pending');
          if (mine.some((b) => b.card === ci)) throw new G.GameError('Tu as déjà une proposition en attente pour cette carte');
          if (mine.length >= 5) throw new G.GameError('Tu as déjà 5 propositions en attente : attends qu\'elles soient traitées');
          await db.addBio({ card: ci, user_id: uid, descr: d });
          return { status: 200, json: { ok: true } };
        }
        // ---------- Ma carte ----------
        case 'mycard': return { status: 200, json: { card: await myCardInfo(uid, cards) } };
        case 'mycardsave': {
          const o = await db.cardOwnerOf(uid);
          if (!o || !cards[o.card_id]) throw new G.GameError('Aucune carte n\'est associée à ton compte', 403);
          const f = {}, logs = [];
          if (body.descr !== undefined) {
            // on garde les retours à la ligne (aération) : espaces nettoyés par ligne, au plus une ligne vide d'affilée
            const d = String(body.descr).replace(/\r\n?/g, '\n').split('\n').map((x) => x.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, C.MYCARD_DESCR_MAX);
            if (badText(d)) throw new G.GameError('Description refusée : pas d\'obscénité ni d\'insulte (sanction possible)');
            f.descr = d; logs.push('descr');
          }
          if (body.image) {
            const next = o.img_at ? Date.parse(o.img_at) + C.MYCARD_LOGO_DAYS * 86400000 : 0;
            if (next > now()) throw new G.GameError('Tu as déjà changé ton logo ce mois-ci : prochain changement le ' + new Date(next).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }));
            f.img = await storeImage(body.image); logs.push('logo');
          }
          if (!logs.length) throw new G.GameError('Rien à modifier');
          await db.updateCard(o.card_id, f);
          if (f.img) await db.cardOwnerTouch(o.card_id, isoNow());
          await db.logAdmin({ admin_id: uid, target_id: uid, action: 'macarte:' + logs.join('+'), detail: { card: o.card_id, descr: f.descr !== undefined ? f.descr : undefined } });
          const c2 = (await db.getCards())[o.card_id];
          return { status: 200, json: { ok: true, card: await myCardInfo(uid, await db.getCards()), row: c2 } };
        }

        // ---------- marché ----------
        case 'mlist': {
          await settleMarket(cards).catch(() => {});
          await pruneOffers(uid, cards).catch(() => {});
          return { status: 200, json: await marketView(uid) };
        }
        case 'msell': {
          const i = +body.i;
          if (!cards[i]) throw new G.GameError('Carte inconnue', 404);
          // Vente à prix fixe : le vendeur fixe un prix au moins égal au minimum de la rareté, l'acheteur l'achète ou non
          const min = MK.MIN[cards[i][2]], buynow = Math.floor(+body.buynow), start = buynow;
          if (!(buynow >= min)) throw new G.GameError('Prix minimum pour cette rareté : ' + money(min) + ' Coins');
          if (buynow > MK.MAX_PRICE) throw new G.GameError('Prix trop élevé');
          const openAll = await db.marketOpen();
          if (openAll.filter((l) => l.seller === uid && !isTrade(l)).length >= MK.MAX_ACTIVE) throw new G.GameError('Tu as déjà ' + MK.MAX_ACTIVE + ' offres en cours');
          // la carte reste dans la collection jusqu'à la vente : il faut un exemplaire non déjà proposé
          const listed = listedCount(openAll, uid, i, false);
          result = await withState(uid, (S) => { if (G.normalOf(S, i) <= listed) throw new G.GameError(listed ? 'Tu as déjà mis en vente tous tes exemplaires de cette carte' : 'Tu ne possèdes pas cette carte'); return {}; }, false);
          await db.marketInsert({ seller: uid, card: i, start, buynow, bid: 0, bidder: null, bids: 0, ends_at: new Date(now() + MK.HOURS * 3600000).toISOString() });
          break;
        }
        case 'mcancel': {
          const l = await db.marketGet(+body.id);
          if (!l || l.seller !== uid || isTrade(l)) throw new G.GameError('Offre introuvable', 404);
          const f = { status: 'expired', closed_at: isoNow(), card_done: !escrowed(l), pay_done: true };
          if (!(await db.marketUpdateIf(l.id, { status: 'open', bid: 0, bidder: null }, f))) throw new G.GameError('Impossible d\'annuler : l\'offre a déjà reçu une mise ou est terminée');
          await marketDeliver(Object.assign({}, l, f), cards);
          result = await withState(uid, () => ({}), false);
          break;
        }
        // ---------- échanges ----------
        case 'tsell': {
          const give = (Array.isArray(body.give) ? body.give : []).map(Number), want = +body.want;
          if (![1, 3].includes(give.length) || !give.every((x) => Number.isInteger(x) && cards[x])) throw new G.GameError('Choisis 1 ou 3 cartes à donner');
          if (!Number.isInteger(want) || !cards[want] || cards[want][5]) throw new G.GameError('Carte demandée inconnue');
          if (give.includes(want)) throw new G.GameError('Tu ne peux pas échanger une carte contre elle-même');
          const rw = cards[want][2];
          if (give.length === 1 ? cards[give[0]][2] !== rw : (rw < 1 || !give.every((x) => cards[x][2] === rw - 1))) throw new G.GameError(give.length === 1 ? 'Il faut deux cartes de même rareté' : 'Il faut 3 cartes de la rareté juste en dessous');
          const openAll = await db.marketOpen();
          if (openAll.filter((l) => l.seller === uid && isTrade(l)).length >= TR.MAX_ACTIVE) throw new G.GameError('Tu as déjà ' + TR.MAX_ACTIVE + ' échanges en cours');
          result = await withState(uid, (S) => {
            const need = {}; give.forEach((x) => { need[x] = (need[x] || 0) + 1; });
            Object.keys(need).forEach((k) => { if (G.normalOf(S, +k) - listedCount(openAll, uid, +k, true) < need[k]) throw new G.GameError('Tu n\'as pas assez d\'exemplaires libres de « ' + cards[k][0] + ' » (déjà proposés ailleurs ?)'); });
            return {};
          }, false);
          await db.marketInsert({ seller: uid, card: give[0], start: give.length > 1 ? give[1] : -1, bid: give.length > 2 ? give[2] : -1, buynow: want, bidder: null, bids: -1, ends_at: new Date(now() + TR.HOURS * 3600000).toISOString() });
          break;
        }
        case 'tcancel': {
          const l = await db.marketGet(+body.id);
          if (!l || l.seller !== uid || !isTrade(l)) throw new G.GameError('Échange introuvable', 404);
          if (!(await db.marketUpdateIf(l.id, { status: 'open' }, { status: 'expired', closed_at: isoNow(), card_done: true, pay_done: true }))) throw new G.GameError('Cet échange est déjà terminé');
          result = await withState(uid, () => ({}), false);
          break;
        }
        case 'taccept': {
          const l = await db.marketGet(+body.id);
          if (!l || !isTrade(l)) throw new G.GameError('Échange introuvable', 404);
          if (l.status !== 'open' || Date.parse(l.ends_at) <= now()) throw new G.GameError('Cet échange est terminé');
          if (l.seller === uid) throw new G.GameError('C\'est ton propre échange');
          const { give, want } = tradeOf(l);
          const openAll = await db.marketOpen();
          // 1) on prend l'échange (un seul preneur possible), 2) le preneur donne la carte demandée et reçoit les siennes, 3) l'auteur donne ses cartes et reçoit la carte voulue ; sinon on défait
          if (!(await db.marketUpdateIf(l.id, { status: 'open' }, { status: 'swapped', buyer: uid, final: 0, closed_at: isoNow(), card_done: true, pay_done: true }))) throw new G.GameError('Quelqu\'un a été plus rapide : cet échange vient d\'être accepté');
          let takerRes;
          try {
            takerRes = await withState(uid, (S) => {
              if (G.normalOf(S, want) - listedCount(openAll, uid, want, true) < 1) throw new G.GameError('Tu n\'as pas la carte demandée « ' + cardName(cards, want) + ' » (ou elle est déjà proposée ailleurs)');
              G.releaseCard(S, want); give.forEach((x) => G.giveCard(S, x)); S.trades = (S.trades || 0) + 1; return {};
            }, false);
          } catch (e) { await db.marketUpdateIf(l.id, { status: 'swapped', buyer: uid }, { status: 'open', buyer: null, final: null, closed_at: null }).catch(() => {}); throw e; }
          try {
            await withState(l.seller, (S) => { give.forEach((x) => G.releaseCard(S, x)); G.giveCard(S, want); S.trades = (S.trades || 0) + 1; return {}; }, false);
          } catch (e) {
            if (!(e instanceof G.GameError)) { await withState(uid, (S) => { give.forEach((x) => G.releaseCard(S, x)); G.giveCard(S, want); S.trades = Math.max(0, (S.trades || 1) - 1); return {}; }, false).catch(() => {}); await db.marketUpdateIf(l.id, { status: 'swapped', buyer: uid }, { status: 'open', buyer: null, final: null, closed_at: null }).catch(() => {}); throw e; }
            await withState(uid, (S) => { give.forEach((x) => G.releaseCard(S, x)); G.giveCard(S, want); S.trades = Math.max(0, (S.trades || 1) - 1); return {}; }, false).catch(() => {});
            await db.marketUpdateIf(l.id, { status: 'swapped', buyer: uid }, { status: 'expired' }).catch(() => {});
            await db.notify(l.seller, 'Ton échange pour « ' + cardName(cards, want) + ' » a été annulé : tu n\'avais plus toutes les cartes proposées.').catch(() => {});
            throw new G.GameError('L\'auteur n\'a plus les cartes : échange annulé, rien n\'a changé pour toi');
          }
          await pruneOffers(uid, cards).catch(() => {}); await pruneOffers(l.seller, cards).catch(() => {});
          const tn = await pname(uid);
          await db.notify(l.seller, tn + ' a accepté ton échange : tu as donné « ' + give.map((x) => cardName(cards, x)).join(' + ') + ' » et reçu « ' + cardName(cards, want) + ' ».').catch(() => {});
          result = { S: takerRes.S, extra: { traded: true } };
          break;
        }
        case 'mbid': throw new G.GameError('Il n\'y a pas d\'enchères : achète la carte au prix demandé');
        case 'mbuy': {
          const l = await db.marketGet(+body.id);
          if (l && isTrade(l)) throw new G.GameError('Offre introuvable', 404);
          if (!l || l.status !== 'open' || Date.parse(l.ends_at) <= now()) throw new G.GameError('Cette offre est terminée');
          if (l.seller === uid) throw new G.GameError('Tu ne peux pas acheter ta propre carte');
          const price = l.buynow;
          // 1) débit de l'acheteur, 2) prise de l'offre seulement si elle est encore ouverte (un seul acheteur possible), sinon remboursement
          result = await withState(uid, (S) => { if (S.money < price) throw new G.GameError('Pas assez de Coins'); S.money -= price; return {}; }, false);
          const f = { status: 'sold', buyer: uid, final: price, bid: price, bidder: uid, bids: 1, closed_at: isoNow(), card_done: false, pay_done: false };
          let took = false;
          try { took = await db.marketUpdateIf(l.id, { status: 'open', bid: l.bid, bidder: l.bidder }, f); } catch (e) { took = false; }
          if (!took) { await addMoney(uid, price); throw new G.GameError('Quelqu\'un a été plus rapide : cette carte vient d\'être vendue'); }
          const out = await marketDeliver(Object.assign({}, l, f), cards).catch((e) => { console.error('marché : livraison à réessayer', e && e.message); });
          if (out === 'void') throw new G.GameError('Le vendeur n\'a plus cette carte : vente annulée, tu es remboursé');
          result = out && out.S ? { S: out.S, extra: { bought: true, price } } : await withState(uid, () => ({ bought: true, price }), false);
          break;
        }

        case 'share': return { status: 200, json: { sid: await db.ensureShareId(uid) } };

        // ---------- jury : tier list des cartes proposées ----------
        case 'jlcards': case 'jlsave': case 'jlsend': {
          if (!admin && !(await db.isJury(uid))) return { status: 403, json: { error: 'Réservé au jury' } };
          const drafts = (await db.listDrafts()).filter((d) => d.status === 'jury');
          const items = [];
          if (admin) cards.forEach((c, i) => { if (c && !c[5]) items.push({ k: 'c' + i, name: c[0], cat: c[1], rarity: c[2], img: c[4] || '', draft: false }); });
          drafts.forEach((d) => items.push({ k: 'd' + d.id, name: d.name, cat: d.cat, rarity: d.rarity, img: d.img || '', draft: true }));
          const keys = new Set(items.map((x) => x.k));
          if (a === 'jlcards') {
            const r = await withState(uid, () => ({}));
            return { status: 200, json: { items, jl: r.S.jl || null } };
          }
          if (a === 'jlsave') {
            const t = {}; const src = body.t && typeof body.t === 'object' ? body.t : {};
            Object.keys(src).forEach((k) => { if (keys.has(k) && ['0', '1', '2', '3', '4', '5'].includes(String(src[k]))) t[k] = String(src[k]); });
            const o = (Array.isArray(body.o) ? body.o : []).filter((k) => typeof k === 'string' && t[k] !== undefined).slice(0, 400);
            await withState(uid, (S) => { S.jl = Object.assign({ sent: 0, sentT: {}, sentO: [] }, S.jl, { t, o }); });
            return { status: 200, json: { ok: true } };
          }
          let nb = 0;
          await withState(uid, (S) => { const j = Object.assign({ t: {}, o: [], sent: 0, sentT: {}, sentO: [] }, S.jl); nb = Object.keys(j.t).filter((k) => keys.has(k)).length; if (!nb) return; j.sentT = Object.assign({}, j.t); j.sentO = j.o.slice(); j.sent = now(); S.jl = j; });
          if (!nb) throw new G.GameError('Classe au moins une carte avant d\'envoyer');
          if (!admin) await db.setJury(uid, false);   // un membre du jury n'a qu'un seul envoi : le rôle est retiré
          const profs = await db.allProfiles();
          const me = profs.find((p) => p.user_id === uid);
          for (const p of profs) if (p.user_id !== uid && adminIds.includes(p.discord_id || '')) await db.notify(p.user_id, (me ? me.name : 'Un membre du jury') + ' t\'a envoyé sa tier list jury (onglet Admin > Jury).').catch(() => {});
          return { status: 200, json: { ok: true } };
        }
        // ---------- administration (réservée) ----------
        case 'atimes': case 'abios': case 'abiodecide': case 'atimedecide': case 'aover': case 'aonline': case 'aplayers': case 'aplayer': case 'aholo': case 'acasino': case 'acasreset': case 'aref': case 'aadvent': case 'aluck': case 'apact': case 'aowners': case 'alog': case 'aacts': case 'asetadmin': case 'adeluser': case 'aadmins': case 'asetperms': case 'aresetall': case 'asetident': case 'apost': case 'adelann': case 'acards': case 'acardnew': case 'acarddraftedit': case 'acardaccept': case 'acardwipe': case 'acomp': case 'acardforget': case 'acodes': case 'ajury': case 'ajurydel': case 'asetjury': case 'acardvote': case 'acardpub': case 'acarddel': case 'acardedit': case 'acardretire': case 'acardremove': case 'acardpubmany': case 'aown': case 'aownset': case 'aownauto': case 'aowndel': case 'adash': case 'amarket': case 'amcancel': case 'agift': case 'alogdel': case 'aactdel': {
          if (!admin) return { status: 403, json: { error: 'Réservé à l\'administrateur' } };
          if (!isOwner && ACTION_PERM[a]) { const pm = await db.getPerms(uid).catch(() => null); if (Array.isArray(pm) && !pm.includes(ACTION_PERM[a])) return { status: 403, json: { error: 'Tu n\'as pas le droit pour ça (« ' + (PERMS.find((x) => x[0] === ACTION_PERM[a]) || [])[1] + ' »). Demande au propriétaire.' } }; }
          return await adminApi(a, body, uid, isOwner, cards);
        }
        case 'delete': {
          await db.deleteUser(uid);
          return { status: 200, json: { ok: true } };
        }
        default:
          return { status: 400, json: { error: 'Action inconnue' } };
      }
    } catch (e) {
      if (e instanceof G.GameError) return { status: e.code, json: { error: e.message } };
      if (e && /^Lance sql\//.test(e.message || '')) return { status: 503, json: { error: e.message } };   // migration SQL pas encore lancée : message clair au lieu de « Erreur serveur »
      throw e;
    }
    if (LOGGED.has(a)) {
      // Journal d'activité : une phrase claire par action + exemplaires restants des cartes concernées (pour comprendre une carte « disparue »)
      try {
        const nm = (i) => (cards[+i] ? cards[+i][0] : 'carte');
        const ex = result.extra || {}, col = (result.S && result.S.col) || {};
        const PN = { 0: 'Pack Normal', 2: 'Pack Rare+', 3: 'Pack Épique+', 4: 'Pack Légendaire+', 5: 'Carte Mythique au choix', 6: 'Carte au hasard', 7: 'Carte achetée au Marché' };
        const RN = ['Commun', 'Atypique', 'Rare', 'Épique', 'Légendaire', 'Mythique'];
        const list = (ids) => { const c = {}; (ids || []).forEach((x) => { c[x] = (c[x] || 0) + 1; }); const ks = Object.keys(c).filter((k) => cards[+k]); const by = {}; ks.forEach((k) => { const r = cards[+k][2]; by[r] = (by[r] || 0) + c[k]; }); const sum = Object.keys(by).sort((x, y) => y - x).map((r) => by[r] + ' ' + RN[r]).join(', '); return ks.sort((x, y) => cards[+y][2] - cards[+x][2]).map((k) => nm(k) + ' (' + RN[cards[+k][2]] + ')' + (c[k] > 1 ? ' x' + c[k] : '')).join(', ') + (ks.length ? ' — total : ' + sum : ''); };
        const wheel = (r) => { if (!r || r.res === undefined || !C.WH[r.res]) return ''; const w = C.WH[r.res]; const rel = r.spins && r.spins.length > 1 ? ' (' + (r.spins.length - 1) + ' relance(s))' : ''; return ' → ' + (w.t === 'pack' ? PN[w.g] : w.t === 'card' ? 'une carte à récupérer dans ses packs en attente' : w.t === 'coins' ? '+' + (r.coins || w.v) + ' Coins' : w.t === 'relance' ? 'relance' : 'rien') + rel; };
        const touched = [];
        let t = '';
        if (a === 'open') {
          const n = Array.isArray(ex.cards) ? ex.cards.length : 0;
          t = body.kind === 'free' ? 'Ouvre ' + n + ' pack(s) gratuit(s) : ' + list(ex.cards) : 'Achète et ouvre un ' + (PN[+body.g] || 'pack') + ' : ' + list(ex.cards);
          touched.push(...(ex.cards || []));
        } else if (a === 'openall') { t = 'Ouvre tous ses packs en attente : ' + list(ex.cards || ex.ids); touched.push(...(ex.cards || ex.ids || [])); }
        else if (a === 'openwp') { t = 'Ouvre un pack en attente (' + (PN[+body.g] || 'pack') + ') : ' + list(ex.cards); touched.push(...(ex.cards || [])); }
        else if (a === 'sell') { t = body.all ? 'Vend tous ses doublons' : 'Vend 1 exemplaire de « ' + nm(body.i) + ' »'; t += ' : +' + (ex.gain !== undefined ? (typeof ex.gain === 'object' ? JSON.stringify(ex.gain) : ex.gain) : '?') + ' Coins'; if (!body.all) touched.push(+body.i); }
        else if (a === 'sellmany') { const its = (Array.isArray(body.items) ? body.items : []).filter((x) => Array.isArray(x) && cards[+x[0]]); t = 'Vend des doublons : ' + its.map((x) => nm(x[0]) + ' x' + (+x[1] || 0)).join(', '); its.forEach((x) => touched.push(+x[0])); }
        else if (a === 'casins') t = 'Machine à sous : insère ' + (+body.v || 0) + ' Coins';
        else if (a === 'cascash') t = 'Machine à sous : encaisse ' + (ex.cashed || 0) + ' Coins';
        else if (a === 'hlcash') t = 'Plus ou moins : encaisse ' + (ex.cashed || 0) + ' Coins';
        else if (a === 'adclaim') t = 'Regarde 3 pubs : +' + (ex.got || 0) + ' Coins';
        else if (a === 'spinpay') t = 'Tourne la roue (payée en Coins)' + wheel(ex);
        else if (a === 'code') t = 'Entre un code de la map (run) et tourne la roue' + wheel(ex);
        else if (a === 'claim') t = 'Récupère des récompenses de missions';
        else if (a === 'settitle') t = body.id ? 'Équipe un titre' : 'Retire son titre';
        else if (a === 'timesubmit') t = 'Envoie un temps pour le classement de la map : ' + String(body.time || '').slice(0, 14);
        else if (a === 'timedel') t = 'Retire son temps du classement de la map';
        else if (a === 'msell') { t = 'Met « ' + nm(body.i) + ' » en vente au Marché à ' + (+body.buynow || 0) + ' Coins'; touched.push(+body.i); }
        else if (a === 'mcancel') t = 'Retire son offre du Marché (#' + body.id + ')';
        else if (a === 'tsell') { const g = (Array.isArray(body.give) ? body.give : []).filter((x) => cards[+x]); t = 'Propose un échange : donne ' + g.map((x) => nm(x)).join(' + ') + ' contre ' + nm(body.want); touched.push(...g.map(Number)); }
        else if (a === 'tcancel') t = 'Retire son échange (#' + body.id + ')';
        else if (a === 'taccept' || a === 'mbuy') {
          const l = body.id !== undefined ? await db.marketGet(+body.id).catch(() => null) : null;
          if (a === 'taccept' && l) { const tr = tradeOf(l); t = 'Accepte l\'échange de ' + (await pname(l.seller)) + ' : donne ' + nm(tr.want) + ', reçoit ' + tr.give.map((x) => nm(x)).join(' + '); touched.push(tr.want, ...tr.give); }
          else if (a === 'mbuy' && l) { t = 'Achète « ' + nm(l.card) + ' » à ' + (await pname(l.seller)) + ' pour ' + l.final + ' Coins (la carte arrive dans ses packs en attente)'; }
          else t = a === 'mbuy' ? 'Achète une carte au Marché' : 'Accepte un échange';
        }
        else if (a === 'mycardsave') t = 'Modifie sa carte « Ma carte » (description / logo)';
        else if (a === 'biosave') t = 'Propose une biographie pour sa carte';
        else if (a === 'cardsubmit') t = 'Propose une nouvelle carte : ' + String(body.name || '').slice(0, 40);
        else t = a;
        const uniq = [...new Set(touched.filter((x) => Number.isInteger(+x) && cards[+x]).map(Number))].slice(0, 25);
        const after = uniq.length ? ' | exemplaires qu\'il a maintenant : ' + uniq.map((i) => nm(i) + ' x' + (col[i] || 0)).join(', ') : '';
        const money = result.S && typeof result.S.money === 'number' ? ' | solde : ' + result.S.money + ' Coins' : '';
        await db.logAct({ user_id: uid, action: a, detail: (t + after + money).slice(0, 1800) });
        if (a === 'taccept' && ex.traded && body.id !== undefined) {
          const l = await db.marketGet(+body.id);
          if (l) await db.logAct({ user_id: l.seller, action: 'échange accepté', detail: ('Son échange est accepté par ' + (await pname(uid)) + ' : donne ' + tradeOf(l).give.map((x) => nm(x)).join(' + ') + ', reçoit ' + nm(tradeOf(l).want)).slice(0, 600) });
        }
        if (a === 'mbuy' && ex.bought && body.id !== undefined) {
          const l = await db.marketGet(+body.id);
          if (l) await db.logAct({ user_id: l.seller, action: 'carte vendue', detail: ('Sa carte « ' + nm(l.card) + ' » est achetée par ' + (await pname(uid)) + ' pour ' + l.final + ' Coins').slice(0, 600) });
        }
      } catch (e) { /* le journal ne doit jamais bloquer une action */ }
    }
    return { status: 200, json: Object.assign({ state: result.S }, result.extra, body.nc !== undefined && +body.nc !== cards.length ? { catalog: cards } : {}) };
  }
  handle.submitCard = submitCard;
  // la chance personnelle (lk) n'est jamais envoyée au joueur
  const pub = async function (token, body, meta) {
    if (body && body.action === 'demo') return require('./demo')(db, token, body, createHandler);   // visite guidée (rien n'est enregistré)
    const out = await handle(token, body, meta);
    const js = out && out.json;
    if (js && js.state && typeof js.state === 'object' && 'lk' in js.state) { js.state = Object.assign({}, js.state); delete js.state.lk; }
    return out;
  };
  return Object.assign(pub, handle);
}

module.exports = { createHandler, publicShare, botProfile, normalizeCode, codeFormatOk };
