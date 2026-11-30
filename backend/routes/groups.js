// GROUPS: My Friends, school, college and custom groups, plus the groups other people shared with me.
// Moved out of server.js unchanged. Needs the express app and the db pool.
// It hands back the small helpers other parts of the server use (finding a profile, notifying someone, ...).
module.exports = function groups(app, { pool }) {
  // ---------------------------------------------------------------------------------------------
  // GROUPS: My Friends (made automatically), school, college and custom groups.
  //   * a group belongs to the person who made it; the members are ordinary profiles
  //   * removing someone from a group only removes them from the group (their profile stays)
  //   * a person you created only for a group, with no family links and no login, is cleaned up when you remove them
  // ---------------------------------------------------------------------------------------------
  const GROUP_KINDS = ['friends', 'school', 'college', 'custom'];
  // Uses YOUR existing tables profile_groups / profile_group_members. The first start only adds the columns that
  // are still missing (owner_profile_id, kind, is_default, visibility); nothing existing is changed or removed.
  // Rows that belong to the older design (no owner_profile_id) are simply ignored here.
  const groupsReady = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_groups (
        id VARCHAR(100) NOT NULL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        description TEXT NULL,
        image_url TEXT NULL,
        owner_user_id VARCHAR(100) NOT NULL,
        privacy VARCHAR(20) NULL,
        status VARCHAR(20) NULL,
        member_count INT NULL,
        invite_code VARCHAR(20) NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_group_members (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        group_id VARCHAR(36) NOT NULL,
        profile_id VARCHAR(36) NOT NULL,
        added_by VARCHAR(36) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (group_id, profile_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_notifications (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        to_profile_id VARCHAR(36) NOT NULL,
        from_profile_id VARCHAR(36) NULL,
        kind VARCHAR(20) NOT NULL,
        group_id VARCHAR(36) NULL,
        relation_type VARCHAR(20) NULL,
        message TEXT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        responded_at DATETIME NULL
      )`);
      try { await pool.query(`CREATE INDEX idx_pn_to ON profile_notifications (to_profile_id)`); } catch { /* already there */ }
      // a member who has their own account must accept before they count as being in the group
      try { await pool.query(`ALTER TABLE profile_group_members ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'accepted'`); } catch { /* already there */ }
      // columns this feature needs (a failure here just means the column is already there)
      for (const col of [
        `owner_profile_id VARCHAR(36) NULL`,
        `kind VARCHAR(20) NOT NULL DEFAULT 'custom'`,
        `is_default TINYINT NOT NULL DEFAULT 0`,
        `visibility VARCHAR(10) NOT NULL DEFAULT 'private'`,   // 'private' = only me, 'family' = relatives can find these people by searching
      ]) { try { await pool.query(`ALTER TABLE profile_groups ADD COLUMN ${col}`); } catch { /* already there */ } }
      for (const ix of [
        `CREATE INDEX idx_pg_owner_profile ON profile_groups (owner_profile_id)`,
        `CREATE INDEX idx_pgm_profile ON profile_group_members (profile_id)`,
      ]) { try { await pool.query(ix); } catch { /* already there */ } }
    } catch (e) { console.error('group tables:', e.message); }
  })();

  const groupHome = async (ref) => {
    const [r] = await pool.query(`SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [ref, ref, ref]);
    return r[0] || null;
  };
  const cleanPhoto = (p) => { const u = p.photo_compressed_url || p.photo_url || ''; return u.startsWith('blob:') || u.startsWith('data:') ? '' : u; };
  // one pending request per (person, group / relation); asks the person to accept or reject
  const notifyPerson = async (to, from, kind, extra = {}) => {
    await groupsReady;
    if (kind !== 'info') {
      const [dup] = await pool.query(`SELECT id FROM profile_notifications WHERE to_profile_id = ? AND from_profile_id = ? AND kind = ? AND status = 'pending' AND COALESCE(group_id,'') = ? AND COALESCE(relation_type,'') = ? LIMIT 1`,
        [to, from, kind, extra.group_id || '', extra.relation_type || '']);
      if (dup.length) return;
    }
    await pool.query(`INSERT INTO profile_notifications (id, to_profile_id, from_profile_id, kind, group_id, relation_type, message, status) VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?)`,
      [to, from, kind, extra.group_id || null, extra.relation_type || null, extra.message || null, kind === 'info' ? 'info' : 'pending']);
  };

  const groupMemberOut = (p) => ({ id: p.id, display_name: p.display_name, nickname: p.nickname || '', gender: p.gender || '', photo_url: cleanPhoto(p), is_claimed: p.is_claimed ? 1 : 0, owner_user_id: p.owner_user_id });

  const loadGroups = async (home) => {
    await groupsReady;
    let [gs] = await pool.query(`SELECT * FROM profile_groups WHERE owner_profile_id = ? ORDER BY is_default DESC, created_at, name`, [home.id]);
    if (!gs.some((g) => g.is_default)) {
      try {
        await pool.query(`INSERT INTO profile_groups (id, owner_user_id, owner_profile_id, name, kind, is_default) VALUES (UUID(), ?, ?, 'My Friends', 'friends', 1)`, [home.owner_user_id || home.id, home.id]);
      } catch { /* made by a parallel request */ }
      [gs] = await pool.query(`SELECT * FROM profile_groups WHERE owner_profile_id = ? ORDER BY is_default DESC, created_at, name`, [home.id]);
    }
    const ids = gs.map((g) => g.id);
    const byGroup = new Map(ids.map((i) => [i, []]));
    if (ids.length) {
      const [ms] = await pool.query(`SELECT group_id, profile_id, status FROM profile_group_members WHERE group_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at, id`, ids);
      const pids = [...new Set(ms.map((m) => m.profile_id))];
      const pmap = new Map();
      if (pids.length) {
        const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${pids.map(() => '?').join(',')})`, pids);
        ps.forEach((p) => pmap.set(p.id, p));
      }
      ms.forEach((m) => { const p = pmap.get(m.profile_id); if (p) byGroup.get(m.group_id).push({ ...groupMemberOut(p), status: m.status === 'pending' ? 'pending' : 'accepted' }); });
    }
    return gs.map((g) => ({ id: g.id, name: g.name, kind: g.kind, is_default: g.is_default ? 1 : 0, visibility: g.visibility === 'family' ? 'family' : 'private', members: byGroup.get(g.id) }));
  };

  // a person made only for a group: no login, no family links, not in any other group -> remove the profile too
  const dropOrphan = async (pid, home) => {
    const [pr] = await pool.query(`SELECT id, is_claimed, owner_user_id FROM profiles WHERE id = ? LIMIT 1`, [pid]);
    const P = pr[0];
    if (!P || P.is_claimed || P.owner_user_id !== home.owner_user_id) return;
    const [u] = await pool.query(`SELECT id FROM users WHERE id = ? LIMIT 1`, [pid]);
    const [g] = await pool.query(`SELECT id FROM profile_group_members WHERE profile_id = ? LIMIT 1`, [pid]);
    const [r] = await pool.query(`SELECT id FROM profile_relations WHERE owner_profile_id = ? OR related_profile_id = ? LIMIT 1`, [pid, pid]);
    const [c] = await pool.query(`SELECT id FROM profiles WHERE father_id = ? OR mother_id = ? LIMIT 1`, [pid, pid]);
    if (!u.length && !g.length && !r.length && !c.length) await pool.query(`DELETE FROM profiles WHERE id = ?`, [pid]);
  };

  app.get('/api/groups', async (req, res) => {
    try {
      const home = await groupHome(String(req.query.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { console.error('groups error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  app.post('/api/groups', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String((req.body || {}).home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const name = String((req.body || {}).name || '').trim().replace(/\s+/g, ' ');
      const kind = GROUP_KINDS.includes((req.body || {}).kind) ? req.body.kind : 'custom';
      if (!name) return res.status(400).json({ success: false, error: 'Please type a group name' });
      if (name.length > 60) return res.status(400).json({ success: false, error: 'Group name is too long (60 letters at most)' });
      const [cnt] = await pool.query(`SELECT COUNT(*) AS n FROM profile_groups WHERE owner_profile_id = ?`, [home.id]);
      if (Number(cnt[0].n) >= 30) return res.status(400).json({ success: false, error: 'You can have up to 30 groups' });
      const [same] = await pool.query(`SELECT id FROM profile_groups WHERE owner_profile_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`, [home.id, name]);
      if (same.length) return res.status(409).json({ success: false, error: 'You already have a group with that name' });
      try {
        await pool.query(`INSERT INTO profile_groups (id, owner_user_id, owner_profile_id, name, kind, is_default) VALUES (UUID(), ?, ?, ?, ?, 0)`, [home.owner_user_id || home.id, home.id, name, kind]);
      } catch { return res.status(409).json({ success: false, error: 'You already have a group with that name' }); }
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { console.error('group create error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id, name  (the default My Friends group keeps its name)
  app.post('/api/groups/:id/rename', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String((req.body || {}).home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [g] = await pool.query(`SELECT * FROM profile_groups WHERE id = ? AND owner_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      if (!g.length) return res.status(404).json({ success: false, error: 'Group not found' });
      if (g[0].is_default) return res.status(400).json({ success: false, error: 'The My Friends group cannot be renamed' });
      const name = String((req.body || {}).name || '').trim().replace(/\s+/g, ' ');
      if (!name || name.length > 60) return res.status(400).json({ success: false, error: 'Please type a group name (60 letters at most)' });
      const [same] = await pool.query(`SELECT id FROM profile_groups WHERE owner_profile_id = ? AND LOWER(name) = LOWER(?) AND id <> ? LIMIT 1`, [home.id, name, g[0].id]);
      if (same.length) return res.status(409).json({ success: false, error: 'You already have a group with that name' });
      try { await pool.query(`UPDATE profile_groups SET name = ? WHERE id = ?`, [name, g[0].id]); }
      catch { return res.status(409).json({ success: false, error: 'You already have a group with that name' }); }
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id  (members are only taken out of the group; people you made just for it are cleaned up)
  app.post('/api/groups/:id/delete', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String((req.body || {}).home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [g] = await pool.query(`SELECT * FROM profile_groups WHERE id = ? AND owner_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      if (!g.length) return res.status(404).json({ success: false, error: 'Group not found' });
      if (g[0].is_default) return res.status(400).json({ success: false, error: 'The My Friends group cannot be deleted' });
      const [ms] = await pool.query(`SELECT profile_id FROM profile_group_members WHERE group_id = ?`, [g[0].id]);
      await pool.query(`DELETE FROM profile_group_members WHERE group_id = ?`, [g[0].id]);
      await pool.query(`DELETE FROM profile_groups WHERE id = ?`, [g[0].id]);
      for (const m of ms) await dropOrphan(m.profile_id, home);
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { console.error('group delete error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id + EITHER profile_id (someone already on ClanDeck) OR display_name (+ gender) to make a new person
  app.post('/api/groups/:id/members', async (req, res) => {
    try {
      await groupsReady;
      const b = req.body || {};
      const home = await groupHome(String(b.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [g] = await pool.query(`SELECT * FROM profile_groups WHERE id = ? AND owner_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      if (!g.length) return res.status(404).json({ success: false, error: 'Group not found' });
      const [cnt] = await pool.query(`SELECT COUNT(*) AS n FROM profile_group_members WHERE group_id = ?`, [g[0].id]);
      if (Number(cnt[0].n) >= 500) return res.status(400).json({ success: false, error: 'A group can have up to 500 members' });

      let pid, needsOk = false;
      if (b.profile_id) {
        const [pr] = await pool.query(`SELECT id, owner_user_id, is_claimed, visibility FROM profiles WHERE id = ? LIMIT 1`, [b.profile_id]);
        const P = pr[0];
        if (!P) return res.status(404).json({ success: false, error: 'Person not found' });
        if (P.id === home.id) return res.status(400).json({ success: false, error: 'That is you' });
        const mine = P.owner_user_id === home.owner_user_id;
        const open = P.is_claimed && String(P.visibility || 'public').toLowerCase() !== 'private';
        if (!mine && !open) return res.status(403).json({ success: false, error: 'That profile is private' });
        pid = P.id;
        needsOk = !!P.is_claimed;   // a person with their own account must accept
      } else {
        const name = String(b.display_name || '').trim().replace(/\s+/g, ' ');
        if (!name) return res.status(400).json({ success: false, error: 'Please type a name' });
        if (name.length > 80) return res.status(400).json({ success: false, error: 'That name is too long' });
        const gender = b.gender === 'Female' ? 'Female' : 'Male';
        const [[u]] = await pool.query('SELECT UUID() AS uuid');
        pid = u.uuid;
        await pool.query(
          `INSERT INTO profiles (id, owner_user_id, display_name, gender, show_in_deck, is_claimed, created_by_user_id, created_at) VALUES (?, ?, ?, ?, 1, 0, ?, NOW())`,
          [pid, home.owner_user_id, name, gender, home.owner_user_id]
        );
      }
      const [dup] = await pool.query(`SELECT id FROM profile_group_members WHERE group_id = ? AND profile_id = ? LIMIT 1`, [g[0].id, pid]);
      if (dup.length) return res.status(409).json({ success: false, error: 'Already in this group' });
      await pool.query(`INSERT INTO profile_group_members (id, group_id, profile_id, added_by, status) VALUES (UUID(), ?, ?, ?, ?)`, [g[0].id, pid, home.id, needsOk ? 'pending' : 'accepted']);
      if (needsOk) await notifyPerson(pid, home.id, 'group_add', { group_id: g[0].id });
      res.json({ success: true, added: pid, data: await loadGroups(home) });
    } catch (e) { console.error('group add member error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id, profile_id
  app.post('/api/groups/:id/members/remove', async (req, res) => {
    try {
      await groupsReady;
      const b = req.body || {};
      const home = await groupHome(String(b.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [g] = await pool.query(`SELECT id FROM profile_groups WHERE id = ? AND owner_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      if (!g.length) return res.status(404).json({ success: false, error: 'Group not found' });
      await pool.query(`DELETE FROM profile_group_members WHERE group_id = ? AND profile_id = ?`, [g[0].id, b.profile_id]);
      await pool.query(`DELETE FROM profile_notifications WHERE kind = 'group_add' AND status = 'pending' AND group_id = ? AND to_profile_id = ?`, [g[0].id, b.profile_id]);
      await dropOrphan(b.profile_id, home);
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { console.error('group remove member error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: home_id, visibility ('private' = only me, 'family' = relatives can find these people by searching)
  app.post('/api/groups/:id/visibility', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String((req.body || {}).home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const v = (req.body || {}).visibility === 'family' ? 'family' : 'private';
      const [g] = await pool.query(`SELECT id FROM profile_groups WHERE id = ? AND owner_profile_id = ? LIMIT 1`, [req.params.id, home.id]);
      if (!g.length) return res.status(404).json({ success: false, error: 'Group not found' });
      await pool.query(`UPDATE profile_groups SET visibility = ? WHERE id = ?`, [v, g[0].id]);
      res.json({ success: true, data: await loadGroups(home) });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // groups made by other people that I accepted: shown in my own profile (their members are visible to me)
  app.get('/api/groups/joined', async (req, res) => {
    try {
      await groupsReady;
      const home = await groupHome(String(req.query.home_id || ''));
      if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
      const [gs] = await pool.query(`SELECT g.* FROM profile_groups g JOIN profile_group_members m ON m.group_id = g.id WHERE m.profile_id = ? AND COALESCE(m.status,'accepted') <> 'pending' AND g.owner_profile_id <> ? ORDER BY g.name`, [home.id, home.id]);
      const out = [];
      for (const g of gs) {
        const [ms] = await pool.query(`SELECT profile_id FROM profile_group_members WHERE group_id = ? AND COALESCE(status,'accepted') <> 'pending' ORDER BY created_at, id`, [g.id]);
        const ids = [...new Set([g.owner_profile_id, ...ms.map((m) => m.profile_id)])].filter((i) => i && i !== home.id);
        const pmap = new Map();
        if (ids.length) { const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id, visibility FROM profiles WHERE id IN (${ids.map(() => '?').join(',')})`, ids); ps.forEach((p) => pmap.set(p.id, p)); }
        const vis = (p) => !(p.is_claimed && String(p.visibility || 'public').toLowerCase() === 'private');
        out.push({ id: g.id, name: g.name, kind: g.kind, owner: pmap.get(g.owner_profile_id) ? groupMemberOut(pmap.get(g.owner_profile_id)) : null,
          members: ms.map((m) => pmap.get(m.profile_id)).filter((p) => p && p.id !== g.owner_profile_id && vis(p)).map(groupMemberOut) });
      }
      res.json({ success: true, data: out });
    } catch (e) { console.error('joined groups error:', e); res.status(500).json({ success: false, error: e.message }); }
  });

  return { groupsReady, groupHome, cleanPhoto, notifyPerson, groupMemberOut };
};