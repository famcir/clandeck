// NOTIFICATIONS: the "waiting for you" requests (group add, family add, chat request) with Accept / Reject.
// Moved out of server.js unchanged. Accepting a family request also pays the points (awardCard).
module.exports = function notifications(app, { pool, groupsReady, groupHome, groupMemberOut, notifyPerson, awardCard, chatOpenDirect }) {
  // ---------------------------------------------------------------------------------------------
  // NOTIFICATIONS: "Sarath added you to the group Cousins / as his Sibling"  ->  Accept or Reject
  // ---------------------------------------------------------------------------------------------
  app.get('/api/notifications', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String(req.query.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      // default: what needs attention (waiting requests + unread notices); all=1: the whole Notification wall (history too)
      const all = String(req.query.all || '') === '1';
      const [ns] = await pool.query(`SELECT * FROM profile_notifications WHERE to_profile_id = ? ${all ? '' : `AND status IN ('pending','info')`} ORDER BY created_at DESC LIMIT ${all ? 100 : 50}`, [home.id]);
      const pids = [...new Set(ns.map((n) => n.from_profile_id).filter(Boolean))];
      const pmap = new Map();
      if (pids.length) { const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${pids.map(() => '?').join(',')})`, pids); ps.forEach((p) => pmap.set(p.id, groupMemberOut(p))); }
      const gids = [...new Set(ns.map((n) => n.group_id).filter(Boolean))];
      const gmap = new Map();
      if (gids.length) { const [gs] = await pool.query(`SELECT id, name FROM profile_groups WHERE id IN (${gids.map(() => '?').join(',')})`, gids); gs.forEach((g) => gmap.set(g.id, g.name)); }
      res.json({ success: true, data: ns.filter((n) => n.kind !== 'group_add' || gmap.has(n.group_id) || n.status !== 'pending').map((n) => ({ id: n.id, kind: n.kind, status: n.status, from: pmap.get(n.from_profile_id) || null, group_name: gmap.get(n.group_id) || null, relation_type: n.relation_type, message: n.message, created_at: n.created_at, responded_at: n.responded_at })) });
    } catch (e) { console.error('notifications error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id, action = 'accept' | 'reject' | 'dismiss'
  app.post('/api/notifications/:id/respond', async (req, res) => {
    try {
      await groupsReady;
      const b = req.body || {};
      const home = await groupHome(String(b.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [nr] = await pool.query(`SELECT * FROM profile_notifications WHERE id = ? AND to_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      const n = nr[0];
      if (!n) return res.status(404).json({ success: false, error: 'Notification not found' });
      const action = String(b.action || '');
      if (n.kind === 'info') {
        if (action !== 'dismiss') return res.status(400).json({ success: false, error: 'Nothing to accept here' });
        await pool.query(`UPDATE profile_notifications SET status = 'read', responded_at = NOW() WHERE id = ?`, [n.id]);   // stays on the wall as history
        return res.json({ success: true });
      }
      if (n.status !== 'pending') return res.status(409).json({ success: false, error: 'Already answered' });
      if (action !== 'accept' && action !== 'reject') return res.status(400).json({ success: false, error: 'action must be accept or reject' });
      const accept = action === 'accept';
      let about = '';
      if (n.kind === 'group_add') {
        const [g] = await pool.query(`SELECT name FROM profile_groups WHERE id = ? LIMIT 1`, [n.group_id]);
        about = g[0] ? `the group "${g[0].name}"` : 'a group';
        if (accept) await pool.query(`UPDATE profile_group_members SET status = 'accepted' WHERE group_id = ? AND profile_id = ?`, [n.group_id, home.id]);
        else await pool.query(`DELETE FROM profile_group_members WHERE group_id = ? AND profile_id = ?`, [n.group_id, home.id]);
      } else if (n.kind === 'family_add') {
        about = `as their ${n.relation_type || 'relative'}`;
        if (accept && n.from_profile_id) { try { await awardCard(pool, n.from_profile_id, home.id, n.relation_type); } catch (e) { console.error('points award:', e.message); } }
      } else if (n.kind === 'chat_request') {
        if (accept && n.from_profile_id) await chatOpenDirect(n.from_profile_id, home.id);
      }
      await pool.query(`UPDATE profile_notifications SET status = ?, responded_at = NOW() WHERE id = ?`, [accept ? 'accepted' : 'rejected', n.id]);
      // tell the person who added them
      if (n.from_profile_id) {
        const hint = !accept && n.kind === 'family_add' ? ' You can remove the link from Profile Edit (Remove link).' : '';
        const text = n.kind === 'chat_request'
          ? `${home.display_name} ${accept ? 'accepted' : 'declined'} your chat request.`
          : `${home.display_name} ${accept ? 'accepted' : 'declined'} being added ${n.kind === 'group_add' ? 'to ' : ''}${about}.${hint}`;
        await notifyPerson(n.from_profile_id, home.id, 'info', { message: text });
      }
      res.json({ success: true, accepted: accept });
    } catch (e) { console.error('notification respond error:', e); res.status(500).json({ success: false, error: e.message }); }
  });
};