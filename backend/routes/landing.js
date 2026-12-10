// LANDING NUMBERS AND TESTIMONIALS for the public Login page (no login needed to read).
//   * only real numbers: members who joined, people added to family trees, pages created, countries chosen at sign-up
//   * testimonials are written by the site admin (Admin Panel > Testimonials) after the person agreed; none are made up
//   * the numbers are cached for 10 minutes so a busy home page does not load the database
module.exports = function landing(app, { pool }) {
  const TTL_MS = 10 * 60 * 1000;
  let ready = null;
  const init = () => {
    if (!ready) ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS site_testimonials (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        place VARCHAR(80) NULL,
        quote VARCHAR(400) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        shown TINYINT NOT NULL DEFAULT 1,
        created_at DATETIME(3) NULL
      )`);
      try { await pool.query(`ALTER TABLE profiles ADD COLUMN country VARCHAR(60) NULL`); } catch { /* already there */ }
    })().catch((e) => { ready = null; throw e; });
    return ready;
  };
  init().catch((e) => console.error('landing init:', e.message));

  const one = async (sql) => { try { const [r] = await pool.query(sql); return Number(Object.values(r[0] || {})[0]) || 0; } catch { return 0; } };
  let cache = null;
  app.get('/api/public/landing', async (req, res) => {
    try {
      await init();
      if (!cache || Date.now() - cache.at > TTL_MS) {
        const members = await one(`SELECT COUNT(*) FROM users WHERE COALESCE(is_temp, 0) = 0`);
        const people = await one(`SELECT COUNT(*) FROM profiles`);
        const pages = await one(`SELECT COUNT(*) FROM pages WHERE deleted_at IS NULL`);
        let countries = [];
        try {
          const [c] = await pool.query(`SELECT MIN(TRIM(country)) AS name, COUNT(*) AS n FROM profiles WHERE country IS NOT NULL AND TRIM(country) <> '' AND is_claimed = 1 GROUP BY LOWER(TRIM(country)) ORDER BY n DESC LIMIT 30`);
          countries = c.map((x) => ({ name: x.name, n: Number(x.n) }));
        } catch { /* no country column yet */ }
        const [t] = await pool.query(`SELECT id, name, place, quote FROM site_testimonials WHERE shown = 1 ORDER BY sort_order ASC, created_at DESC LIMIT 12`);
        cache = { at: Date.now(), body: { success: true, members, people, pages, countries, testimonials: t } };
      }
      res.set('Cache-Control', 'public, max-age=300');
      res.json(cache.body);
    } catch (e) { console.error('landing:', e.message); res.status(500).json({ success: false }); }
  });

  // ---- admin: testimonials (admin key in the x-admin-key header, same as the rest of the Admin Panel)
  const ADMIN_KEY = process.env.ADMIN_KEY;
  const adminAuth = (req, res, next) => {
    const key = req.headers['x-admin-key'];
    if (!ADMIN_KEY || !key || key !== ADMIN_KEY) return res.status(401).json({ success: false, message: 'Unauthorized' });
    next();
  };
  const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  app.get('/api/admin/testimonials', adminAuth, async (req, res) => {
    try { await init(); const [r] = await pool.query(`SELECT * FROM site_testimonials ORDER BY sort_order ASC, created_at DESC`); res.json({ success: true, data: r }); }
    catch (e) { res.status(500).json({ success: false, message: e.message }); }
  });
  app.post('/api/admin/testimonials', adminAuth, async (req, res) => {
    try {
      await init();
      const b = req.body || {};
      const name = clean(b.name, 80), place = clean(b.place, 80), quote = clean(b.quote, 400);
      if (!name || quote.length < 10) return res.status(400).json({ success: false, message: 'Please give a name and what they said (at least 10 letters)' });
      const id = require('crypto').randomUUID();
      await pool.query(`INSERT INTO site_testimonials (id, name, place, quote, sort_order, shown, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`, [id, name, place || null, quote, parseInt(b.sort_order, 10) || 0, new Date().toISOString().slice(0, 23).replace('T', ' ')]);
      cache = null;
      res.json({ success: true, id });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
  });
  app.put('/api/admin/testimonials/:id', adminAuth, async (req, res) => {
    try {
      await init();
      const b = req.body || {};
      const [r] = await pool.query(`SELECT * FROM site_testimonials WHERE id = ? LIMIT 1`, [String(req.params.id)]);
      if (!r.length) return res.status(404).json({ success: false, message: 'Not found' });
      const x = r[0];
      const name = b.name === undefined ? x.name : clean(b.name, 80);
      const place = b.place === undefined ? x.place : clean(b.place, 80);
      const quote = b.quote === undefined ? x.quote : clean(b.quote, 400);
      if (!name || quote.length < 10) return res.status(400).json({ success: false, message: 'Please give a name and what they said (at least 10 letters)' });
      const shown = b.shown === undefined ? x.shown : (b.shown ? 1 : 0);
      const sort = b.sort_order === undefined ? x.sort_order : (parseInt(b.sort_order, 10) || 0);
      await pool.query(`UPDATE site_testimonials SET name = ?, place = ?, quote = ?, shown = ?, sort_order = ? WHERE id = ?`, [name, place || null, quote, shown, sort, x.id]);
      cache = null;
      res.json({ success: true });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
  });
  app.delete('/api/admin/testimonials/:id', adminAuth, async (req, res) => {
    try { await init(); await pool.query(`DELETE FROM site_testimonials WHERE id = ?`, [String(req.params.id)]); cache = null; res.json({ success: true }); }
    catch (e) { res.status(500).json({ success: false, message: e.message }); }
  });
};
