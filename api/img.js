// Images des cartes servies par le CDN de Vercel au lieu de Supabase :
// /cimg/<fichier> -> on va chercher l'image UNE fois sur Supabase, puis Vercel la garde en cache un an.
// (la bande passante Supabase gratuite est limitée à 5 Go par mois)
module.exports = async (req, res) => {
  const p = String((req.query || {}).p || '');
  if (!/^[A-Za-z0-9._\-\/]{1,200}$/.test(p) || p.includes('..')) { res.status(400).send('Mauvais chemin'); return; }
  const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  try {
    const r = await fetch(base + '/storage/v1/object/public/cards/' + p);
    if (!r.ok) { res.setHeader('Cache-Control', 'public, s-maxage=300'); res.status(r.status === 400 ? 404 : r.status).send('Image introuvable'); return; }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.status(200).send(buf);
  } catch (e) {
    res.status(502).send('Erreur image');
  }
};
