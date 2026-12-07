// SCRAP WALL: short text messages (up to 280 letters, emoji welcome) that family and friends leave on someone's wall.
//   * who may WRITE: the owner, the owner's family, and friends (people in one of the owner's groups, or who have the owner in one of theirs)
//   * who may READ:  the same people, and also any logged-in member when the profile is Public
//   * delete: the writer can delete their own scrap, the wall's owner can delete any scrap on their wall
//   * the owner gets one bell message per writer ("X wrote on your scrap wall"), not one per scrap
const crypto = require('crypto');

module.exports = function scraps(app, { pool, requireAuth, groupsReady, collectFamily, notifyPerson, groupMemberOut }) {
  const MAX_LEN = 280;
  const MAX_PER_HOUR = 20;       // per writer
  const SHOW = 100;              // newest scraps shown

  const ready = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_scraps (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        wall_profile_id VARCHAR(64) NOT NULL,
        author_profile_id VARCHAR(64) NOT NULL,
        body VARCHAR(400) NOT NULL,
        created_at DATETIME(3) NULL
      )`);
      for (const ix of [`CREATE INDEX idx_ps_wall ON profile_scraps (wall_profile_id)`, `CREATE INDEX idx_ps_author ON profile_scraps (author_profile_id)`]) { try { await pool.query(ix); } catch { /* already there */ } }
    } catch (e) { console.error('scraps table:', e.message); }
  })();

  const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
  const iso = (v) => (v instanceof Date ? v.toISOString() : String(v || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v || '')) ? '' : 'Z'));
  const cleanBody = (v) => String(v || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

  // how is this viewer related to the wall's owner?  'owner' | 'family' | 'friend' | 'none'
  const relationTo = async (viewerId, ownerId) => {
    if (viewerId === ownerId) return 'owner';
    try { const fam = await collectFamily(pool, [ownerId]); if (fam.has(viewerId)) return 'family'; } catch { /* fall through */ }
    await groupsReady;
    const [r] = await pool.query(
      `SELECT gm.id FROM profile_group_members gm JOIN profile_groups g ON g.id = gm.group_id
       WHERE gm.status = 'accepted' AND ((g.owner_profile_id = ? AND gm.profile_id = ?) OR (g.owner_profile_id = ? AND gm.profile_id = ?)) LIMIT 1`, [ownerId, viewerId, viewerId, ownerId]);
    return r.length ? 'friend' : 'none';
  };
  const isOpen = async (ownerId) => {
    const [r] = await pool.query(`SELECT is_claimed, visibility FROM profiles WHERE id = ? LIMIT 1`, [ownerId]);
    return !!(r[0] && r[0].is_claimed && String(r[0].visibility || 'public').toLowerCase() !== 'private');
  };

  app.get('/api/scraps', requireAuth, async (req, res) => {
    try {
      await ready;
      const wall = String(req.query.profile_id || req.home.id);
      const rel = await relationTo(req.home.id, wall);
      const canWrite = rel !== 'none';
      if (!canWrite && !(await isOpen(wall))) return res.status(403).json({ success: false, error: 'That wall is private' });
      const [rows] = await pool.query(`SELECT * FROM profile_scraps WHERE wall_profile_id = ? ORDER BY created_at DESC, id DESC LIMIT ${SHOW}`, [wall]);
      const ids = [...new Set(rows.map((r) => r.author_profile_id))];
      const byId = new Map();
      if (ids.length) {
        const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
        ps.forEach((p) => byId.set(p.id, groupMemberOut(p)));
      }
      res.json({
        success: true, can_write: canWrite, mine: rel === 'owner',
        data: rows.map((r) => ({ id: r.id, body: r.body, created_at: iso(r.created_at), author: byId.get(r.author_profile_id) || { id: r.author_profile_id, display_name: 'Someone', photo_url: '' }, can_delete: rel === 'owner' || r.author_profile_id === req.home.id })),
      });
    } catch (e) { console.error('scraps list:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.post('/api/scraps', requireAuth, async (req, res) => {
    try {
      await ready;
      const b = req.body || {};
      const wall = String(b.profile_id || req.home.id);
      const body = cleanBody(b.body);
      if (!body) return res.status(400).json({ success: false, error: 'Write something first' });
      if ([...body].length > MAX_LEN) return res.status(400).json({ success: false, error: `Scraps can be up to ${MAX_LEN} letters` });
      const rel = await relationTo(req.home.id, wall);
      if (rel === 'none') return res.status(403).json({ success: false, error: 'Only family and friends can write on this wall' });
      const [mine] = await pool.query(`SELECT created_at, wall_profile_id, body FROM profile_scraps WHERE author_profile_id = ? ORDER BY created_at DESC LIMIT ${MAX_PER_HOUR}`, [req.home.id]);
      const hourAgo = Date.now() - 3600 * 1000;
      if (mine.length >= MAX_PER_HOUR && new Date(iso(mine[mine.length - 1].created_at)).getTime() > hourAgo) return res.status(429).json({ success: false, error: 'You are writing very fast. Please wait a little' });
      if (mine[0] && mine[0].wall_profile_id === wall && mine[0].body === body && new Date(iso(mine[0].created_at)).getTime() > Date.now() - 60 * 1000) return res.status(409).json({ success: false, error: 'You just wrote the same thing' });
      const id = crypto.randomUUID();
      const t = now();
      await pool.query(`INSERT INTO profile_scraps (id, wall_profile_id, author_profile_id, body, created_at) VALUES (?, ?, ?, ?, ?)`, [id, wall, req.home.id, body, t]);
      if (wall !== req.home.id) {
        try {
          await pool.query(`DELETE FROM profile_notifications WHERE to_profile_id = ? AND from_profile_id = ? AND kind = 'info' AND message LIKE '%wrote on your scrap wall%'`, [wall, req.home.id]);
          const preview = [...body].slice(0, 60).join('') + ([...body].length > 60 ? '…' : '');
          await notifyPerson(wall, req.home.id, 'info', { message: `${req.home.display_name} wrote on your scrap wall: “${preview}”` });
        } catch (e) { console.error('scrap notice:', e.message); }
      }
      res.json({ success: true, data: { id, body, created_at: iso(t), author: groupMemberOut({ ...req.home, photo_compressed_url: req.home.photo_compressed_url, photo_url: req.home.photo_url }), can_delete: true } });
    } catch (e) { console.error('scraps write:', e.message); res.status(500).json({ success: false, error: 'Could not post' }); }
  });

  app.delete('/api/scraps/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_scraps WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const s = r[0];
      if (!s || (s.author_profile_id !== req.home.id && s.wall_profile_id !== req.home.id)) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query(`DELETE FROM profile_scraps WHERE id = ?`, [s.id]);
      res.json({ success: true });
    } catch (e) { console.error('scraps delete:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });
};