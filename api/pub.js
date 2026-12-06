// Pages publiques lisibles sans connexion (et par Google) :
//   /cartes            -> catalogue de toutes les cartes, par rareté
//   /carte/<slug>      -> fiche d'une carte
//   /guide             -> guide complet du jeu
//   /sitemap.xml       -> plan du site avec toutes les fiches
// (réécrites vers /api/pub?p=... par vercel.json)
let createDb = null;
const C = require('../lib/config');

const SITE = 'https://editlegends.fr';
const ADS = 'ca-pub-1952964860459948';
const RAR = [['Commun', '#9aa4b2'], ['Atypique', '#3ddc84'], ['Rare', '#3b9cff'], ['Épique', '#b45cff'], ['Légendaire', '#ffb020'], ['Mythique', '#ff3d81']];
const CATS = ['Éditeur', 'Influenceur', 'Map', 'Structure', 'Creative Warrior', 'Buildfighter', 'Mappeur', 'Joueur esport'];
const CATS_PL = ['Éditeurs', 'Influenceurs', 'Maps', 'Structures', 'Creative Warriors', 'Buildfighters', 'Mappeurs', 'Joueurs esport'];
const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n) => Number(n).toLocaleString('fr-FR');
const pct = (x) => (x >= 1 ? x.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : x.toLocaleString('fr-FR', { maximumSignificantDigits: 2 })) + ' %';

function slugify(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'carte';
}
function imgSrc(f) {
  if (!f) return '';
  const m = /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/cards\/(.+)$/.exec(f);
  if (m) return '/cimg/' + m[1];
  if (/^https?:\/\//.test(f)) return f;
  return '/img/' + encodeURIComponent(f) + (/-sil$/.test(f) ? '.png' : f.indexOf('.') < 0 ? '.jpg' : '');
}

// Cartes visibles (pas retirées), avec slug unique, version et position
function catalog(cards) {
  const out = [], seen = {};
  let pos = 0;
  cards.forEach((c, id) => {
    if (!c || c[5]) return;
    let s = slugify(c[0]);
    if (seen[s]) s += '-' + slugify(CATS[c[1] | 0] || 'carte');
    if (seen[s]) s += '-' + id;
    seen[s] = 1;
    const rel = (C.RELEASES || []).filter((r) => id >= (r.fromId || 0) && (r.toId == null || id <= r.toId)).pop();
    out.push({ id, name: c[0], cat: c[1] | 0, r: c[2] | 0, descr: c[3] || '', img: imgSrc(c[4]), slug: s, ver: rel ? rel.lab : null });
    pos++;
  });
  return out;
}

const CSS = ':root{--bg:#0c0a1a;--fg:#f1eefc;--mut:#a59fcf;--line:#2f2866;--panel:#161233;--acc:#27e0ff}*{box-sizing:border-box}' +
  'body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background-image:radial-gradient(900px 400px at 80% -10%,#2a1c7a55,transparent),radial-gradient(700px 400px at 0 0,#0b4a6a44,transparent)}' +
  '.w{max-width:1040px;margin:0 auto;padding:0 18px 40px}a{color:var(--acc)}' +
  'header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 0;flex-wrap:wrap}header .lg{display:flex;align-items:center;gap:10px;color:var(--fg);text-decoration:none;font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:20px}header .lg img{width:40px;height:40px}' +
  'nav{display:flex;gap:16px;flex-wrap:wrap;align-items:center}nav a{color:var(--fg);text-decoration:none;font-weight:600;opacity:.85}nav a:hover,nav a.on{opacity:1;color:var(--acc)}' +
  '.btn{display:inline-block;background:linear-gradient(135deg,#7c5cff,#4a2fd0);border:1px solid var(--acc);border-radius:10px;padding:9px 18px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#fff!important;text-decoration:none;opacity:1!important}' +
  'h1{font-size:34px;line-height:1.15;margin:18px 0 8px}h2{font-size:24px;margin:32px 0 10px}h3{font-size:19px;margin:22px 0 6px}p{margin:0 0 12px}.mut{color:var(--mut)}' +
  '.lead{font-size:18px;color:#d8d3f5}.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin:16px 0}' +
  '.crumb{font-size:14px;color:var(--mut);margin-top:6px}.crumb a{color:var(--mut)}' +
  '.sec h2{color:var(--c);text-transform:uppercase;letter-spacing:.04em}.sec h2 small{color:var(--mut);font-size:.6em;margin-left:6px;text-transform:none;letter-spacing:0}' +
  '.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:14px}.k{display:block;text-align:center;font-size:14px;color:var(--fg);text-decoration:none;min-width:0}.k:hover span{color:var(--acc)}' +
  '.k span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.k em{display:block;font-style:normal;font-size:12px;color:var(--mut)}' +
  '.im{aspect-ratio:1;border-radius:12px;border:3px solid var(--c);background:#1e1946;display:grid;place-items:center;overflow:hidden;box-shadow:0 0 12px color-mix(in srgb,var(--c) 40%,transparent);margin-bottom:5px}.im img{width:100%;height:100%;object-fit:cover}.im b{font-size:34px}' +
  '.card{display:grid;grid-template-columns:minmax(0,300px) 1fr;gap:26px;align-items:start}@media(max-width:700px){.card{grid-template-columns:1fr}.card .im{max-width:300px;margin:0 auto}}' +
  '.tag{display:inline-block;border:1px solid var(--c);color:var(--c);border-radius:999px;padding:2px 12px;font-weight:700;font-size:14px;margin-right:6px}' +
  'table{width:100%;border-collapse:collapse;margin:8px 0}td,th{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}th{color:var(--mut);font-weight:600}' +
  '.cta{text-align:center;margin:36px 0 10px}.cta p{color:var(--mut)}ul,ol{padding-left:22px}li{margin:4px 0}' +
  '.toc{columns:2;column-gap:30px}@media(max-width:600px){.toc{columns:1}}' +
  'footer{margin-top:34px;padding-top:18px;border-top:1px solid var(--line);text-align:center;color:var(--mut);font-size:13px}footer a{color:var(--mut);margin:0 6px}';

function layout(o) {
  const url = SITE + o.path;
  const nav = [['/', 'Jouer'], ['/cartes', 'Toutes les cartes'], ['/guide', 'Guide du jeu']];
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(o.title) + '</title><meta name="description" content="' + esc(o.desc) + '"><link rel="canonical" href="' + esc(url) + '"><meta name="theme-color" content="#0c0a1a">' +
    '<meta property="og:title" content="' + esc(o.title) + '"><meta property="og:description" content="' + esc(o.desc) + '"><meta property="og:type" content="website"><meta property="og:url" content="' + esc(url) + '">' +
    '<meta property="og:image" content="' + esc(o.image || SITE + '/og.jpg') + '"><meta name="twitter:card" content="summary_large_image"><link rel="icon" type="image/png" href="/favicon.png">' +
    '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ADS + '" crossorigin="anonymous"></script>' +
    (o.ld ? '<script type="application/ld+json">' + JSON.stringify(o.ld).replace(/</g, '\\u003c') + '</script>' : '') +
    '<style>' + CSS + '</style></head><body><div class="w">' +
    '<header><a class="lg" href="/"><img src="/img/logo.png" alt="" width="40" height="40">Edit Legends</a><nav>' +
    nav.map(([h, t]) => '<a href="' + h + '"' + (o.path === h ? ' class="on"' : '') + '>' + t + '</a>').join('') + '<a class="btn" href="/">Ouvrir un pack</a></nav></header>' +
    o.body +
    '<div class="cta"><p>Gratuit, sans mot de passe : 10 packs offerts à l\'inscription, puis 1 pack gratuit chaque heure.</p><a class="btn" href="/">Commencer ma collection</a></div>' +
    '<footer><a href="/cartes">Toutes les cartes</a><a href="/guide">Guide du jeu</a><a href="/mentions.html">Mentions légales</a><a href="/confidentialite.html">Confidentialité</a><a href="/cgu.html">Conditions d\'utilisation</a>' +
    '<p style="margin-top:10px">© 2026 Edit Legends · Projet de fans, non affilié à Epic Games ni à Fortnite.</p></footer></div></body></html>';
}

function tile(k) {
  return '<a class="k" href="/carte/' + k.slug + '" style="--c:' + RAR[k.r][1] + '"><div class="im">' +
    (k.img ? '<img src="' + esc(k.img) + '" alt="Carte ' + esc(k.name) + '" loading="lazy">' : '<b>' + esc(k.name.charAt(0).toUpperCase()) + '</b>') +
    '</div><span>' + esc(k.name) + '</span><em>' + esc(CATS[k.cat] || '') + '</em></a>';
}

function pageCartes(list) {
  const byR = [0, 1, 2, 3, 4, 5].map((r) => list.filter((k) => k.r === r));
  const byC = CATS.map((_, i) => list.filter((k) => k.cat === i).length);
  let body = '<p class="crumb"><a href="/">Accueil</a> › Toutes les cartes</p>' +
    '<h1>Toutes les cartes Edit Legends</h1>' +
    '<p class="lead">Edit Legends compte aujourd\'hui <b>' + list.length + ' cartes</b> à collectionner : les éditeurs, influenceurs, Creative Warriors, Buildfighters, mappeurs, joueurs esport, maps et structures qui font la scène Fortnite. Clique sur une carte pour voir sa fiche : sa rareté, sa catégorie, ses chances d\'apparition dans un pack et sa valeur.</p>' +
    '<div class="panel"><h3 style="margin-top:0">Répartition du catalogue</h3><table><tr><th>Rareté</th><th>Cartes</th><th>Chance par carte tirée</th><th>Points au classement</th></tr>' +
    [5, 4, 3, 2, 1, 0].map((r) => '<tr><td><b style="color:' + RAR[r][1] + '">' + RAR[r][0] + '</b></td><td>' + byR[r].length + '</td><td>' + pct(C.RAR[r].p) + '</td><td>' + C.SCORE[r] + '</td></tr>').join('') + '</table>' +
    '<p class="mut" style="margin:8px 0 0">Par catégorie : ' + CATS_PL.map((n, i) => byC[i] ? byC[i] + ' ' + n.toLowerCase() : '').filter(Boolean).join(', ') + '.</p></div>';
  for (let r = 5; r >= 0; r--) {
    if (!byR[r].length) continue;
    const items = byR[r].slice().sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base', numeric: true }));
    body += '<section class="sec" style="--c:' + RAR[r][1] + '"><h2>' + RAR[r][0] + ' <small>' + items.length + ' cartes</small></h2>' +
      '<p class="mut">' + RARTXT[r] + '</p><div class="g">' + items.map(tile).join('') + '</div></section>';
  }
  return layout({
    path: '/cartes', title: 'Toutes les cartes (' + list.length + ') - Edit Legends, le jeu de cartes de la scène Fortnite',
    desc: 'Le catalogue complet des ' + list.length + ' cartes Edit Legends : éditeurs, influenceurs, Creative Warriors, Buildfighters, mappeurs et joueurs esport de la scène Fortnite, classés par rareté.',
    body,
  });
}

const RARTXT = [
  'Les cartes Communes forment la base de toute collection : elles tombent dans la moitié des tirages et permettent de remplir rapidement son album.',
  'Les cartes Atypiques apparaissent environ une fois sur quatre. Elles sont faciles à compléter mais rapportent déjà deux fois plus de points qu\'une Commune.',
  'Les cartes Rares demandent un peu plus de patience. Un pack Rare+ de la boutique en garantit au moins une.',
  'Les cartes Épiques sont recherchées : moins d\'une carte sur vingt est Épique. Le pack Épique+ en garantit une.',
  'Les cartes Légendaires sont les stars de la collection. Il faut en moyenne une cinquantaine de cartes tirées pour en voir une.',
  'Les cartes Mythiques sont les plus rares du jeu : seulement 0,3 % des cartes tirées. En avoir une, c\'est rare ; en avoir une en Holo, c\'est exceptionnel.',
];

function pageCarte(k, list) {
  const same = list.filter((x) => x.r === k.r);
  const perCard = C.RAR[k.r].p / Math.max(1, same.length);   // % par carte tirée
  const perPack = 1 - Math.pow(1 - perCard / 100, 5);          // au moins une fois dans un pack de 5
  const holoP = (C.HOLO && C.HOLO.p && C.HOLO.p[k.r]) || 0;
  const packsAvg = perPack > 0 ? Math.round(1 / perPack) : 0;
  const sell = C.RAR[k.r].v, sellH = sell * ((C.HOLO && C.HOLO.SELL_MULT) || 2);
  const rn = RAR[k.r][0], cn = CATS[k.cat] || 'Carte';
  const related = list.filter((x) => x.id !== k.id && x.cat === k.cat).sort((a, b) => b.r - a.r || a.name.localeCompare(b.name, 'fr')).slice(0, 12);
  const sameR = list.filter((x) => x.id !== k.id && x.r === k.r && x.cat !== k.cat).slice(0, 6);
  const art = /^[AEIOUYÉÈÊ]/i.test(cn) ? 'l\'' : 'le ';
  const body = '<p class="crumb"><a href="/">Accueil</a> › <a href="/cartes">Toutes les cartes</a> › ' + esc(k.name) + '</p>' +
    '<div class="card" style="--c:' + RAR[k.r][1] + '"><div class="im">' + (k.img ? '<img src="' + esc(k.img) + '" alt="Carte ' + esc(k.name) + ' Edit Legends">' : '<b>' + esc(k.name.charAt(0)) + '</b>') + '</div><div>' +
    '<h1>' + esc(k.name) + '</h1><p><span class="tag">' + rn + '</span><span class="tag" style="--c:#a59fcf">' + esc(cn) + '</span>' + (k.ver ? '<span class="tag" style="--c:#27e0ff">Version ' + esc(k.ver) + '</span>' : '') + '</p>' +
    (k.descr ? '<p class="lead">' + esc(k.descr) + '</p>' : '') +
    '<p>' + esc(k.name) + ' est une carte <b>' + rn + '</b> de la catégorie <b>' + esc(cn) + '</b> dans Edit Legends, le jeu de cartes à collectionner de la scène Fortnite. ' +
    'Elle fait partie des ' + same.length + ' cartes ' + rn.toLowerCase() + 's du jeu' + (k.ver ? ' et est arrivée avec la mise à jour ' + esc(k.ver) : '') + '.</p>' +
    '<p>' + RARTXT[k.r] + '</p></div></div>' +
    '<h2>Comment obtenir ' + esc(k.name) + ' ?</h2>' +
    '<p>Chaque pack contient 5 cartes. À chaque carte tirée, il y a <b>' + pct(C.RAR[k.r].p) + '</b> de chances qu\'elle soit ' + rn.toLowerCase() + ', soit environ <b>' + pct(perCard) + '</b> de tomber précisément sur ' + esc(k.name) + '. ' +
    'Dans un pack, la probabilité de l\'obtenir est donc d\'environ <b>' + pct(perPack * 100) + '</b>' + (packsAvg > 1 ? ', ce qui fait en moyenne un exemplaire tous les <b>' + num(packsAvg) + ' packs</b>' : '') + '.</p>' +
    '<p>Tu peux aussi la trouver sur le <b>marché</b>, où les joueurs mettent en vente leurs doublons, ou viser plus haut avec les packs de la boutique à rareté garantie (Rare+, Épique+ et Légendaire+).</p>' +
    '<h2>La version Holo</h2><p>Chaque carte tirée a une chance d\'être <b>Holo</b>, avec un effet brillant. Pour une carte ' + rn.toLowerCase() + ', cette chance est de <b>' + holoP + ' %</b>. ' +
    'La version Holo compte comme une carte à part au classement : posséder ' + esc(k.name) + ' en normale et en Holo rapporte deux fois les points.</p>' +
    '<div class="panel"><table><tr><th>Rareté</th><td>' + rn + '</td></tr><tr><th>Catégorie</th><td>' + esc(cn) + '</td></tr>' +
    '<tr><th>Chance par carte tirée</th><td>' + pct(perCard) + '</td></tr><tr><th>Chance par pack</th><td>' + pct(perPack * 100) + '</td></tr>' +
    '<tr><th>Chance d\'être Holo</th><td>' + holoP + ' %</td></tr><tr><th>Points au classement</th><td>' + C.SCORE[k.r] + ' (' + (C.SCORE[k.r] * 2) + ' avec la Holo)</td></tr>' +
    '<tr><th>Revente d\'un doublon</th><td>' + num(sell) + ' Coins (' + num(sellH) + ' en Holo)</td></tr></table></div>' +
    (related.length ? '<h2>Autres cartes : ' + esc(CATS_PL[k.cat] || cn) + '</h2><div class="g">' + related.map(tile).join('') + '</div>' : '') +
    (sameR.length ? '<h2>Autres cartes ' + rn.toLowerCase() + 's</h2><div class="g">' + sameR.map(tile).join('') + '</div>' : '');
  return layout({
    path: '/carte/' + k.slug, title: esc(k.name).replace(/&amp;/g, '&') + ' - carte ' + rn + ' (' + cn + ') | Edit Legends',
    desc: k.name + ', carte ' + rn + ' de la catégorie ' + cn + ' dans Edit Legends, le jeu de cartes de la scène Fortnite. Chances d\'obtention, version Holo, points et valeur.',
    image: k.img && /^https?:/.test(k.img) ? k.img : (k.img ? SITE + k.img : null),
    ld: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Accueil', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Toutes les cartes', item: SITE + '/cartes' }, { '@type': 'ListItem', position: 3, name: k.name, item: SITE + '/carte/' + k.slug }] },
    body,
  });
}

function pageGuide(list) {
  const nR = [0, 1, 2, 3, 4, 5].map((r) => list.filter((k) => k.r === r).length);
  const H = C.HOLO.p, P = C.PACKS;
  const sec = [
    ['debuter', 'Bien débuter'], ['packs', 'Les packs'], ['raretes', 'Les six raretés'], ['holo', 'Les cartes Holo'], ['doublons', 'Doublons et Coins'],
    ['boutique', 'Les packs garantis'], ['marche', 'Le marché entre joueurs'], ['missions', 'Missions et récompenses'], ['classement', 'Le classement'],
    ['equipe', 'Équipe de 11, tier list et vitrine'], ['ma-carte', 'Ta propre carte'], ['parrainage', 'Le parrainage'], ['conseils', 'Conseils pour progresser'], ['faq', 'Questions fréquentes'],
  ];
  const body = '<p class="crumb"><a href="/">Accueil</a> › Guide du jeu</p>' +
    '<h1>Guide d\'Edit Legends : comment jouer et compléter ta collection</h1>' +
    '<p class="lead">Edit Legends est un jeu de cartes à collectionner gratuit, fait par un fan pour la communauté Fortnite. Les cartes représentent les éditeurs, influenceurs, Creative Warriors, Buildfighters, mappeurs, joueurs esport, maps et structures qui font vivre la scène de l\'edit. Ce guide explique tout ce qu\'il faut savoir, du premier pack jusqu\'au haut du classement.</p>' +
    '<div class="panel"><b>Sommaire</b><ol class="toc">' + sec.map(([a, t]) => '<li><a href="#' + a + '">' + t + '</a></li>').join('') + '</ol></div>' +

    '<h2 id="debuter">Bien débuter</h2>' +
    '<p>Pour jouer, il suffit de se connecter avec son compte Discord : pas de mot de passe à créer, pas d\'adresse e-mail à donner. Le site garde uniquement ton pseudo, ton avatar et ta progression. Dès ta première connexion, tu reçois <b>10 packs</b> pour lancer ta collection.</p>' +
    '<p>Ensuite, un <b>pack gratuit</b> s\'ajoute à ton stock toutes les heures, même quand tu n\'es pas connecté. Le stock a une limite : pense à revenir régulièrement pour ne pas perdre de packs. Le jeu fonctionne aussi bien sur ordinateur que sur téléphone, directement dans le navigateur, sans rien installer.</p>' +
    '<p>Si un ami t\'a invité, une fenêtre te demande son code de parrainage à ta première connexion : en le mettant, vous gagnez tous les deux un pack Épique+.</p>' +

    '<h2 id="packs">Les packs</h2>' +
    '<p>Un pack contient <b>5 cartes</b>. Chaque carte est tirée au hasard selon les chances de sa rareté, puis une carte précise est choisie parmi toutes celles de cette rareté. L\'ouverture se fait carte par carte, et les cartes les plus rares ont droit à leur propre animation.</p>' +
    '<p>Les packs gagnés grâce aux missions, au classement ou aux cadeaux arrivent dans tes <b>packs en attente</b> sur l\'accueil : c\'est toi qui choisis quand les ouvrir.</p>' +

    '<h2 id="raretes">Les six raretés</h2>' +
    '<p>Chaque carte appartient à une des six raretés du jeu. Plus une carte est rare, moins elle tombe souvent, mais plus elle rapporte de points au classement et de Coins à la revente.</p>' +
    '<div class="panel"><table><tr><th>Rareté</th><th>Cartes</th><th>Chance par carte tirée</th><th>Points</th><th>Revente</th></tr>' +
    [5, 4, 3, 2, 1, 0].map((r) => '<tr><td><b style="color:' + RAR[r][1] + '">' + RAR[r][0] + '</b></td><td>' + nR[r] + '</td><td>' + pct(C.RAR[r].p) + '</td><td>' + C.SCORE[r] + '</td><td>' + num(C.RAR[r].v) + ' Coins</td></tr>').join('') + '</table></div>' +
    '<p>Concrètement, la moitié des cartes tirées sont Communes, alors qu\'une Mythique n\'apparaît en moyenne qu\'une fois toutes les 330 cartes environ, soit à peu près un pack sur 67. C\'est ce qui rend chaque Mythique si précieuse. Tu peux voir toutes les cartes de chaque rareté sur la page <a href="/cartes">Toutes les cartes</a>.</p>' +

    '<h2 id="holo">Les cartes Holo</h2>' +
    '<p>Chaque carte tirée a une chance d\'être <b>Holo</b>. Une carte Holo a un effet brillant arc-en-ciel et elle est marquée d\'une étoile ✨ dans ta collection. Plus une carte est rare, plus sa chance d\'être Holo est grande : ' +
    [0, 1, 2, 3, 4, 5].map((r) => RAR[r][0].toLowerCase() + ' ' + H[r] + ' %').join(', ') + '.</p>' +
    '<p>La version Holo compte comme une carte à part : avoir une carte en normale <i>et</i> en Holo rapporte deux fois ses points au classement. Une Holo se revend aussi deux fois plus cher qu\'une carte normale. Compléter sa collection Holo est le vrai défi des joueurs les plus investis.</p>' +

    '<h2 id="doublons">Doublons et Coins</h2>' +
    '<p>Tu vas vite tomber sur des cartes que tu as déjà. Ces <b>doublons</b> ne rapportent pas de points supplémentaires, mais tu peux les revendre contre des <b>Coins</b>, la monnaie du jeu. Le bouton « Tout vendre » de la collection revend en un clic tous tes doublons en gardant un exemplaire de chaque carte ; tu peux aussi choisir carte par carte.</p>' +
    '<p>Les Coins servent à acheter des packs à rareté garantie dans la boutique ou des cartes sur le marché. Une carte se revend selon sa rareté, de ' + C.RAR[0].v + ' Coins pour une Commune à ' + num(C.RAR[5].v) + ' Coins pour une Mythique.</p>' +

    '<h2 id="boutique">Les packs garantis</h2>' +
    '<p>Sur l\'accueil, tu peux acheter des packs avec tes Coins. Ils contiennent eux aussi 5 cartes, mais la cinquième est garantie d\'une rareté minimale :</p><ul>' +
    P.map((p) => '<li><b>Pack ' + RAR[p.g][0] + '+</b> : ' + num(p.price) + ' Coins, au moins une carte ' + RAR[p.g][0].toLowerCase() + ' ou mieux.</li>').join('') + '</ul>' +
    '<p>Ces packs sont le meilleur moyen de viser les raretés qui te manquent une fois que tes Communes et Atypiques sont complètes.</p>' +

    '<h2 id="marche">Le marché entre joueurs</h2>' +
    '<p>Le marché permet de vendre et d\'acheter des cartes directement entre joueurs, contre des Coins. Tu fixes ton prix, et ta carte reste en vente jusqu\'à ce qu\'un autre joueur l\'achète ou que tu la retires. C\'est souvent le moyen le plus rapide de trouver la dernière carte qui manque à une rareté.</p>' +
    '<p>Avant d\'acheter, compare avec le prix de revente normal de la carte : une Légendaire vaut ' + num(C.RAR[4].v) + ' Coins à la revente, donc une offre bien au-dessus doit vraiment valoir le coup pour toi.</p>' +

    '<h2 id="missions">Missions et récompenses</h2>' +
    '<p>Les missions te donnent des objectifs à remplir : ouvrir un certain nombre de packs, compléter une partie d\'une rareté, trouver une Holo… Chaque mission réussie rapporte des Coins ou des packs. Elles se renouvellent régulièrement, ce qui donne toujours une raison de revenir.</p>' +
    '<p>Des codes sont aussi partagés sur le serveur Discord et sur la map Fortnite d\'Edit Legends : en les entrant dans l\'onglet Code, tu gagnes des récompenses comme des tours de roue ou des packs.</p>' +

    '<h2 id="classement">Le classement</h2>' +
    '<p>Le classement compare les collections de tous les joueurs. Chaque carte <b>différente</b> que tu possèdes rapporte des points selon sa rareté (de 1 point pour une Commune à 60 points pour une Mythique), et la version Holo compte une deuxième fois. Les doublons ne comptent pas, et vendre une carte fait baisser tes points.</p>' +
    '<p>En cas d\'égalité, le joueur qui a le plus de cartes passe devant, puis celui qui a le plus de Mythiques, puis le premier arrivé. Il existe aussi des classements du jour et de la semaine, avec des packs à gagner pour les meilleurs.</p>' +

    '<h2 id="equipe">Équipe de 11, tier list et vitrine</h2>' +
    '<p>Ta collection ne sert pas qu\'à compter des points. Avec l\'<b>équipe de 11</b>, tu composes ton équipe de rêve à partir des joueurs que tu as trouvés. La <b>tier list</b> te permet de classer les éditeurs et influenceurs de S à D, à ta façon. La <b>vitrine</b> met en avant tes plus belles cartes sur ton profil public, et les <b>titres</b> récompensent tes accomplissements.</p>' +

    '<h2 id="ma-carte">Ta propre carte</h2>' +
    '<p>Les membres de la scène peuvent créer leur propre carte depuis l\'onglet « Ma carte » : photo, catégorie et description. Chaque proposition est relue par le jury avant d\'entrer dans le jeu lors d\'une prochaine mise à jour. C\'est comme ça que le catalogue grandit avec la communauté, et que chaque carte est validée par la personne qu\'elle représente.</p>' +

    '<h2 id="parrainage">Le parrainage</h2>' +
    '<p>Ton code de parrainage se trouve dans les paramètres de ton compte. Quand un nouveau joueur le met à sa première connexion, vous recevez tous les deux un <b>pack Épique+</b> dans vos packs en attente. Il n\'y a pas de limite : chaque ami invité te rapporte un pack. Les doubles comptes sont détectés et refusés.</p>' +

    '<h2 id="conseils">Conseils pour progresser</h2><ul>' +
    '<li><b>Connecte-toi souvent</b> : le pack gratuit horaire est ta principale source de cartes, et le stock est limité.</li>' +
    '<li><b>Revends tes doublons</b> régulièrement pour accumuler des Coins, mais garde un œil sur tes Holo : elles valent double.</li>' +
    '<li><b>Vise les packs garantis</b> quand il ne te reste que des cartes rares à trouver : un pack Épique+ est plus efficace que dix packs normaux pour compléter les Épiques.</li>' +
    '<li><b>Surveille le marché</b> pour les dernières cartes manquantes, plutôt que d\'espérer les tirer.</li>' +
    '<li><b>Fais tes missions</b> chaque jour : elles rapportent des packs sans rien dépenser.</li>' +
    '<li><b>Rejoins le Discord</b> pour les codes, les annonces des nouvelles cartes et les événements.</li></ul>' +

    '<h2 id="faq">Questions fréquentes</h2>' +
    '<h3>Edit Legends est-il gratuit ?</h3><p>Oui. Tout le jeu est gratuit : les packs s\'obtiennent avec le temps, les missions et les Coins gagnés en jouant.</p>' +
    '<h3>Faut-il un compte Fortnite ?</h3><p>Non. Il faut seulement un compte Discord pour se connecter. Le jeu n\'est pas affilié à Epic Games.</p>' +
    '<h3>Combien y a-t-il de cartes ?</h3><p>Le jeu compte actuellement ' + list.length + ' cartes, et de nouvelles arrivent à chaque mise à jour. La liste complète est sur la page <a href="/cartes">Toutes les cartes</a>.</p>' +
    '<h3>Peut-on échanger des cartes avec ses amis ?</h3><p>Oui, grâce au marché : un joueur met sa carte en vente et l\'autre l\'achète avec ses Coins.</p>' +
    '<h3>Mes cartes peuvent-elles disparaître ?</h3><p>Non, ta collection est enregistrée sur ton compte. Seule la vente d\'une carte la retire de ta collection.</p>';
  return layout({
    path: '/guide', title: 'Guide du jeu Edit Legends : packs, raretés, Holo, marché et classement',
    desc: 'Comment jouer à Edit Legends, le jeu de cartes gratuit de la scène Fortnite : packs, six raretés, cartes Holo, revente des doublons, marché, missions, classement et parrainage.',
    ld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
      ['Edit Legends est-il gratuit ?', 'Oui. Tout le jeu est gratuit : les packs s\'obtiennent avec le temps, les missions et les Coins gagnés en jouant.'],
      ['Faut-il un compte Fortnite ?', 'Non. Il faut seulement un compte Discord pour se connecter. Le jeu n\'est pas affilié à Epic Games.'],
      ['Combien y a-t-il de cartes ?', 'Le jeu compte actuellement ' + list.length + ' cartes, et de nouvelles arrivent à chaque mise à jour.'],
    ].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    body,
  });
}

function sitemap(list) {
  const u = (p, pr) => '<url><loc>' + SITE + p + '</loc><priority>' + pr + '</priority></url>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    u('/', '1.0') + u('/cartes', '0.9') + u('/guide', '0.9') + list.map((k) => u('/carte/' + k.slug, '0.6')).join('') +
    u('/mentions.html', '0.2') + u('/confidentialite.html', '0.2') + u('/cgu.html', '0.2') + '</urlset>';
}

function render(p, s, cards) {
  const list = catalog(cards);
  if (p === 'cartes') return { status: 200, type: 'text/html', body: pageCartes(list) };
  if (p === 'guide') return { status: 200, type: 'text/html', body: pageGuide(list) };
  if (p === 'sitemap') return { status: 200, type: 'application/xml', body: sitemap(list) };
  if (p === 'carte') {
    const k = list.find((x) => x.slug === s);
    if (k) return { status: 200, type: 'text/html', body: pageCarte(k, list) };
  }
  return { status: 404, type: 'text/html', body: layout({ path: '/404', title: 'Page introuvable - Edit Legends', desc: 'Cette page n\'existe pas.', body: '<h1>Page introuvable</h1><p>Cette carte n\'existe pas ou a été retirée. <a href="/cartes">Voir toutes les cartes</a>.</p>' }).replace('<head>', '<head><meta name="robots" content="noindex">') };
}

let db = null;
module.exports = async (req, res) => {
  try {
    if (!db) {
      const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
      if (!url || !key) throw new Error('config manquante');
      if (!createDb) createDb = require('../lib/supabaseDb').createDb;
      db = createDb(url, key);
    }
    const q = req.query || {};
    const out = render(String(q.p || ''), String(q.s || ''), await db.getCards());
    res.setHeader('Content-Type', out.type + '; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
    res.status(out.status).send(out.body);
  } catch (e) {
    console.error(e);
    res.status(500).send('Erreur serveur');
  }
};
module.exports.render = render;
module.exports.slugify = slugify;
