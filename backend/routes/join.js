// FIND YOUR PEOPLE: a new person asks to join someone's family, or to be one of their friends.
// Nothing is linked until the other person accepts (see routes/notifications.js), so nobody can force their way into a tree.
module.exports = function join(app, { pool, requireAuth, groupsReady, notifyPerson }) {
  const RELATIONS = ['Father', 'Mother', 'Spouse', 'Sibling', 'Child'];     // what *I* am to them
  const MAX_WAITING = 20;                                                    // open requests one person can have at a time

  // body: to_profile_id, mode = 'family' | 'friend', relation_type (family only)
  app.post('/api/join/request', requireAuth, async (req, res) => {
    try {
      await groupsReady;
      const me = req.home;
      const b = req.body || {};
      const mode = b.mode === 'friend' ? 'friend' : b.mode === 'family' ? 'family' : '';
      if (!mode) return res.status(400).json({ success: false, error: 'Choose family or friend' });
      const rel = String(b.relation_type || '');
      if (mode === 'family' && !RELATIONS.includes(rel)) return res.status(400).json({ success: false, error: 'Choose how you are related' });
      const [t] = await pool.query(`SELECT id, display_name, is_claimed, visibility FROM profiles WHERE id = ? LIMIT 1`, [String(b.to_profile_id || '')]);
      const to = t[0];
      if (!to || !to.is_claimed || String(to.visibility || 'public').toLowerCase() === 'private') return res.status(404).json({ success: false, error: 'That person was not found' });
      if (to.id === me.id) return res.status(400).json({ success: false, error: 'You cannot send a request to yourself' });
      const [linked] = await pool.query(`SELECT id FROM profile_relations WHERE (owner_profile_id = ? AND related_profile_id = ?) OR (owner_profile_id = ? AND related_profile_id = ?) LIMIT 1`, [me.id, to.id, to.id, me.id]);
      if (mode === 'family' && linked.length) return res.status(409).json({ success: false, error: `${to.display_name} is already in your family` });
      const kind = mode === 'family' ? 'join_family' : 'join_friend';
      const [open] = await pool.query(`SELECT COUNT(*) AS c FROM profile_notifications WHERE from_profile_id = ? AND status = 'pending' AND kind IN ('join_family','join_friend')`, [me.id]);
      if (Number(open[0].c) >= MAX_WAITING) return res.status(429).json({ success: false, error: 'You have many requests waiting. Please wait for answers first.' });
      const [dup] = await pool.query(`SELECT id FROM profile_notifications WHERE from_profile_id = ? AND to_profile_id = ? AND kind = ? AND status = 'pending' LIMIT 1`, [me.id, to.id, kind]);
      if (dup.length) return res.status(409).json({ success: false, error: `Your request to ${to.display_name} is already waiting for an answer` });
      await notifyPerson(to.id, me.id, kind, { relation_type: mode === 'family' ? rel : null });
      res.json({ success: true, to: { id: to.id, display_name: to.display_name } });
    } catch (e) { console.error('join request error:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // my requests that are still waiting (so the page can show "Request sent")
  app.get('/api/join/sent', requireAuth, async (req, res) => {
    try {
      const [r] = await pool.query(`SELECT to_profile_id, kind, relation_type FROM profile_notifications WHERE from_profile_id = ? AND status = 'pending' AND kind IN ('join_family','join_friend')`, [req.home.id]);
      res.json({ success: true, data: r });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // ---- FROM MY CONTACTS: the phone sends only numbers and emails (no names); we answer with the ones who already use ClanDeck.
  // Nothing is saved. Only logged-in people can ask, a few times an hour, and private profiles never appear.
  const asked = new Map();
  const CONTACT_WINDOW = 60 * 60 * 1000, CONTACT_MAX = 12;
  const phoneVariants = (raw) => {
    const d = String(raw || '').replace(/\D/g, '');
    if (d.length < 7 || d.length > 15) return [];
    const out = new Set([d, '+' + d]);
    if (d.length >= 10) { const l10 = d.slice(-10); out.add(l10); out.add('+91' + l10); out.add('91' + l10); out.add('0' + l10); }
    return [...out];
  };
  app.post('/api/join/contacts', requireAuth, async (req, res) => {
    try {
      const me = req.home;
      const now = Date.now();
      const recent = (asked.get(me.id) || []).filter((t) => now - t < CONTACT_WINDOW);
      if (recent.length >= CONTACT_MAX) return res.status(429).json({ success: false, error: 'Please try again in a little while' });
      recent.push(now); asked.set(me.id, recent);
      const b = req.body || {};
      const phones = [...new Set((Array.isArray(b.phones) ? b.phones : []).slice(0, 1000).flatMap(phoneVariants))];
      const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).slice(0, 1000).map((e) => String(e || '').trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120))];
      if (!phones.length && !emails.length) return res.json({ success: true, data: [], checked: 0 });
      const ph = phones.map(() => '?').join(','), em = emails.map(() => '?').join(',');
      const cond = [], args = [me.id];
      if (phones.length) { cond.push(`p.mobile_number IN (${ph})`, `u.mobile IN (${ph})`); args.push(...phones, ...phones); }
      if (emails.length) { cond.push(`LOWER(p.email) IN (${em})`, `LOWER(u.email) IN (${em})`); args.push(...emails, ...emails); }
      const [rows] = await pool.query(
        `SELECT p.id, p.display_name, p.nickname, p.gender, p.location, p.photo_compressed_url, p.photo_url, p.visibility
           FROM profiles p LEFT JOIN users u ON u.id = p.owner_user_id
          WHERE p.is_claimed = 1 AND p.id <> ? AND (${cond.join(' OR ')}) LIMIT 300`, args);
      const [rel] = await pool.query(`SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ?`, [me.id]);
      const linked = new Set(rel.map((r) => r.id));
      const seen = new Set();
      const photo = (p) => { const u = p.photo_compressed_url || p.photo_url || ''; return u.startsWith('blob:') || u.startsWith('data:') ? '' : u; };
      const data = rows.filter((p) => !seen.has(p.id) && seen.add(p.id) && !linked.has(p.id) && String(p.visibility || 'public').toLowerCase() !== 'private')
        .slice(0, 100).map((p) => ({ id: p.id, display_name: p.display_name, nickname: p.nickname || '', gender: p.gender || '', location: p.location || '', photo: photo(p), is_claimed: 1 }));
      res.json({ success: true, data, checked: phones.length + emails.length });
    } catch (e) { console.error('contacts match error:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });
};