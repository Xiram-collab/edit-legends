// Réglages du jeu : source unique, utilisée par le serveur (le client reçoit les mêmes valeurs via /api/game "me").
module.exports = {
  // Compensation (Coins) par carte possédée quand elle baisse de rareté ou est retirée / effacée
  COMP: 150,
  HOUR: 3600000,
  MAXSTOCK: 10,
  START_STOCK: 10,
  // p = chance (%) qu'une carte tirée soit de cette rareté ; v = valeur de revente d'un doublon
  RAR: [
    { p: 50.2, v: 2 },
    { p: 25, v: 5 },
    { p: 17, v: 12 },
    { p: 5.5, v: 40 },
    { p: 2, v: 150 },
    { p: 0.3, v: 600 },
  ],
  // g = rareté minimale garantie sur la 5e carte
  PACKS: [
    { g: 2, price: 500 },
    { g: 3, price: 1000 },
    { g: 4, price: 2000 },
  ],
  // Versions de cartes, dans l'ordre.
  // at = la version s'active quand le catalogue compte au moins « at » cartes visibles (avant, l'accueil reste sur la version d'avant).
  // fromId / toId = numéros (id) des cartes de la version (sans toId : jusqu'à la fin). Une version est active dès qu'une de ses cartes est publiée. Retirer une carte ne décale plus rien.
  RELEASES: [
    { v: 'V3', lab: '1.3', fromId: 115, toId: 175 },
    { v: 'V4', lab: '1.4', fromId: 176, toId: 203 },
    { v: 'V5', lab: '1.5', fromId: 204 },   // Creative Warriors (et 10 éditeurs / influenceurs) ; toId calculé avec la 1.6
    { v: 'V6', lab: '1.6', last: 19, fromId: 1e9 },   // cartes du jury de décembre : les 19 dernières cartes du catalogue (fromId calculé au chargement des cartes)
  ],
  // Accueil : cartes mises en avant au centre (par nom), et cartes à ne pas mettre en avant
  ADVENT_YEAR: 2026,   // le calendrier de l'Avent ne s'ouvre que cette année-là (changer pour le refaire l'an prochain)
  HOME_PIN: ['Cut', 'G4B', 'Bugha'],
  HOME_SKIP: ['Lenain'],
  V3_NEW: 60,
  // Cartes Holo : à chaque carte tirée dans un pack, chance (en %) qu'elle soit Holo, selon sa rareté (0 Commun .. 5 Mythique). Plus la carte est rare, plus sa Holo l'est.
  HOLO: { on: true, p: [4, 5, 6, 12, 25, 40], MARKET_MULT: 4, SELL_MULT: 2 },
  // Roue (somme = 100 %). t = type : none (ancien « rien », gardé pour les anciens compteurs), pack (g = type de pack,
  // 5 = Mythique au choix), relance (tour gratuit), card (une carte au hasard à récupérer dans les packs en attente, g = 6 ; rareté tirée à l'ouverture comme dans un pack), coins (v = Coins).
  // L'ordre ne doit pas changer : les compteurs des joueurs (S.wheel) sont indexés dessus.
  WH: [
    { p: 0, t: 'none' },
    { p: 15, t: 'pack', g: 0 },
    { p: 5, t: 'pack', g: 2 },
    { p: 4, t: 'pack', g: 3 },
    { p: 1, t: 'pack', g: 8 },   // 8 = Mythique au hasard (5 = ancienne « Mythique au choix », gardée pour les packs déjà gagnés)
    { p: 0, t: 'relance' },   // case retirée (0 %) : on la garde pour ne pas décaler les compteurs des joueurs
    { p: 63.5, t: 'card', g: 6 },
    { p: 8, t: 'coins', v: 50 },
    { p: 3, t: 'coins', v: 200 },
    { p: 0.5, t: 'card', g: 9 },   // Holo au hasard : rareté tirée à égalité (1/6 chacune), toujours Holo
  ],
  RELANCE_MAX: 5,
  // Événements « chances boostées » sur la roue des runs (codes de la map uniquement, pas la roue payée).
  // from / to = dates ISO (UTC) ; x = multiplicateur des cases listées dans idx ; la case « carte au hasard » (6) absorbe la différence.
  WH_BOOST: [
    { from: '2026-12-12T15:00:00Z', to: '2026-12-12T17:00:00Z', x: 2, idx: [2, 3, 4, 8, 9] },   // samedi 12/12, 16h-18h (Paris)
    { from: '2026-12-12T21:00:00Z', to: '2026-12-12T23:00:00Z', x: 2, idx: [2, 3, 4, 8, 9] },   // samedi 12/12, 22h-minuit (Paris)
  ],
  // Prix (Coins) d'un tour de roue sans code, pour ceux qui veulent
  // Lancement du site : Jour et Hebdo montrent le Global tant que la clé de la période est <= à ces dates (1er reset : minuit, puis lundi)
  PERIOD_ALL: { day: '2026-11-13', week: '2026-11-09' },
  SPIN_PRICE: 250,
  // Lien du bouton « Me soutenir » (Ko-fi, PayPal, Stripe…). Vide = le bouton affiche que le lien arrive bientôt.
  SUPPORT_URL: 'https://ko-fi.com/editlegends',
  // Points de classement par carte DIFFÉRENTE possédée, selon la rareté (Commun ... Mythique)
  SCORE: [1, 2, 4, 10, 25, 60],
  // Types de packs en attente que l'admin peut donner (5 = une carte Mythique)
  ADMIN_WP: [0, 2, 3, 4, 10, 5, 6, 8, 9],
  // Classement des temps de la map (hebdomadaire, reset le lundi à minuit heure de Paris).
  // Récompense par place (index 0 = 1er) : c = Coins, g = pack en attente offert (3 = Épique+, 2 = Rare+), absent = pas de pack.
  TIME_REWARDS: [
    { c: 2500, g: 4 }, { c: 1800, g: 3 }, { c: 1200, g: 2 }, { c: 800 }, { c: 600 },
    { c: 500 }, { c: 450 }, { c: 400 }, { c: 350 }, { c: 300 },
  ],   // valable pour CHAQUE classement (Manette et Clavier / souris) : top 10 de chacun
  // Récompenses hebdomadaires (chaque lundi à minuit, heure de Paris) du top 20 : Runs (remis à zéro) et Collection (jamais remis à zéro)
  BOARD_REWARDS: {
    runs: [{ c: 2000, g: 4 }, { c: 1500, g: 3 }, { c: 1000, g: 2 }, { c: 700 }, { c: 700 }, { c: 400 }, { c: 400 }, { c: 400 }, { c: 400 }, { c: 400 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }, { c: 200 }],
    coll: [{ c: 1500, g: 4 }, { c: 1000, g: 3 }, { c: 700, g: 2 }, { c: 500 }, { c: 500 }, { c: 300 }, { c: 300 }, { c: 300 }, { c: 300 }, { c: 300 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }, { c: 150 }],
  },
  TIME_MAX_PENDING: 3,            // propositions en attente par joueur
  TIME_GRACE_MS: 3 * 24 * 3600000, // après la fin de la semaine, les récompenses sont versées quand l'admin a tout traité, ou après ce délai
  // Marché entre joueurs (enchères) : mise de départ minimale par rareté, durée d'une offre, plafonds
  MARKET: { MIN: [10, 20, 70, 250, 1000, 3000], OLD_MIN: [10, 25, 100, 500, 1000, 1500], NO_ESCROW_FROM: '2026-11-14T01:21:00Z', REPRICE_BEFORE: '2026-11-14T01:22:00Z', HOURS: 12, MAX_ACTIVE: 5, MAX_PRICE: 10000000, SOLD_SHOWN: 20, SOLD_DAYS: 2 },
  // Échanges entre joueurs : 1 carte contre 1 carte de même rareté, ou 3 cartes de la rareté en dessous contre 1 carte
  TRADE: { HOURS: 12, MAX_ACTIVE: 5 },
  CARD_PROPOSALS_MAX: 30,          // propositions de cartes en attente par joueur
  MYCARD_LOGO_DAYS: 30,            // un joueur associé à sa carte peut changer son logo une fois par mois
  MYCARD_DESCR_MAX: 1300,
  CODE_LIMIT: 100000,       // nombre total de codes du site (affiché dans l'admin)
  BAD_TRIES: 5,
  LOCK_MS: 60000,
};

// Versions « last: n » : la version = les n dernières cartes du catalogue. Calcule fromId (et le toId de la version d'avant).
module.exports.resolveReleases = function (cards) {
  const R = module.exports.RELEASES || [];
  const ids = []; (cards || []).forEach((c, i) => { if (c) ids.push(i); });
  R.forEach((r, k) => {
    if (!r.last) return;
    const prevMax = k > 0 ? (R[k - 1].fromId || 0) : 0;
    const from = ids.length >= r.last ? ids[ids.length - r.last] : 1e9;
    r.fromId = Math.max(from, prevMax + 1);
    if (k > 0 && !R[k - 1].last) R[k - 1].toId = r.fromId - 1;
  });
  return R;
};
