// SEARCH: people search, the header search and public profile pages
// Moved out of server.js; behaviour unchanged.
const { collectFamily } = require('../lib/familyCore');

module.exports = function search(app, { cleanPhoto, groupHome, groupMemberOut, groupsReady, pool }) {
// ---------------------------------------------------------------------------------------------
// SEARCH: find a person who already exists, so they can be linked instead of creating a duplicate.
// Privacy: other people's profiles only appear when they have claimed an account and are public.
// Your own family members always appear. Email / phone only match when typed in full, never in part.
// ---------------------------------------------------------------------------------------------
app.get('/api/profiles/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const ownerRef = String(req.query.owner_profile_id || '').trim();
    if (q.length < 2) return res.json({ success: true, data: [] });
    const [orows] = await pool.query(`SELECT id, owner_user_id FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [ownerRef, ownerRef, ownerRef]);
    if (!orows.length) return res.status(404).json({ success: false, error: 'Profile not found' });
    const me = orows[0];
    const like = `%${q.replace(/[%_\\]/g, '')}%`;
    const [rows] = await pool.query(
      `SELECT id, display_name, nickname, gender, location, dob, photo_compressed_url, photo_url, is_claimed, owner_user_id, visibility, email, mobile_number
         FROM profiles
        WHERE id <> ?
          AND (display_name LIKE ? OR nickname LIKE ? OR LOWER(email) = LOWER(?) OR mobile_number = ?)
          AND (owner_user_id = ? OR (is_claimed = 1 AND LOWER(COALESCE(visibility, 'public')) <> 'private'))
        ORDER BY (owner_user_id = ?) DESC, display_name
        LIMIT 25`,
      [me.id, like, like, q, q, me.owner_user_id, me.owner_user_id]
    );
    // leave out people who are already linked to this person
    const [rel] = await pool.query(`SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ?`, [me.id]);
    const linked = new Set(rel.map((r) => r.id));
    const photo = (p) => {
      const u = p.photo_compressed_url || p.photo_url || '';
      return u.startsWith('blob:') || u.startsWith('data:') ? '' : u;
    };
    const keepLinked = String(req.query.include_linked || '') === '1';
    const data = rows.filter((p) => keepLinked || !linked.has(p.id)).slice(0, 10).map((p) => ({
      id: p.id, display_name: p.display_name, nickname: p.nickname || '', gender: p.gender || '',
      location: p.location || '', is_claimed: p.is_claimed ? 1 : 0, mine: p.owner_user_id === me.owner_user_id ? 1 : 0,
      photo: photo(p), exact: (p.email && p.email.toLowerCase() === q.toLowerCase()) || p.mobile_number === q ? 1 : 0,
    }));
    res.json({ success: true, data });
  } catch (e) {
    console.error('search error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// ---------------------------------------------------------------------------------------------
// SEARCH from the header: finds people in your family and people in groups
//   (your own groups, plus groups your relatives chose to share with their family).
// Every result carries the path from YOU to that person, so Line view can draw it:
//   Me > Sister > (College friends) > Arun
// ---------------------------------------------------------------------------------------------
app.get('/api/search', async (req, res) => {
  try {
    await groupsReady;
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ success: true, data: [] });
    const home = await groupHome(String(req.query.home_id || ''));
    if (!home) return res.status(404).json({ success: false, error: 'Profile not found' });
    const like = `%${q.replace(/[%_\\]/g, '')}%`;

    const fam = await collectFamily(pool, [home.id]);
    fam.add(home.id);
    const famIds = [...fam];
    const ph = (a) => a.map(() => '?').join(',');

    // how everybody connects to me: through family relations, and then also through my friends (group members) and THEIR families,
    // so "Meenu's father" is found as  Me > Sanu (friend) > Meenu (wife) > her father
    const rowsOf = new Map();
    const loadRels = async (ids) => {
      const need = ids.filter((id) => !rowsOf.has(id));
      if (!need.length) return;
      need.forEach((id) => rowsOf.set(id, []));
      const [rs] = await pool.query(`SELECT owner_profile_id AS a, related_profile_id AS b, relation_type AS t FROM profile_relations WHERE owner_profile_id IN (${ph(need)})`, need);
      rs.forEach((r) => rowsOf.get(r.a).push({ id: r.b, t: r.t }));
    };
    await loadRels(famIds);
    const prev = new Map([[home.id, null]]);
    const outside = new Set();      // reached through a group (friend), not through my own family
    for (let queue = [home.id]; queue.length;) {
      const next = [];
      for (const cur of queue) for (const e of rowsOf.get(cur) || []) if (!prev.has(e.id)) { prev.set(e.id, { from: cur, t: e.t }); next.push(e.id); }
      queue = next;
    }
    // group members: my groups, and groups a relative shared with the family
    const [grs] = await pool.query(`SELECT id, name, owner_profile_id, visibility FROM profile_groups WHERE owner_profile_id IN (${ph(famIds)})`, famIds);
    const okGroups = grs.filter((g) => g.owner_profile_id === home.id || g.visibility === 'family');
    let seeds = [];
    if (okGroups.length) {
      const [gms] = await pool.query(`SELECT group_id, profile_id FROM profile_group_members WHERE COALESCE(status,'accepted') <> 'pending' AND group_id IN (${ph(okGroups)})`, okGroups.map((g) => g.id));
      const gm = new Map(okGroups.map((g) => [g.id, g]));
      gms.forEach((m) => { const g = gm.get(m.group_id); if (g && !prev.has(m.profile_id)) { prev.set(m.profile_id, { from: g.owner_profile_id, t: g.name, g: true }); outside.add(m.profile_id); seeds.push(m.profile_id); } });
    }
    // ... and on from each friend into THEIR family (a few steps, so it stays quick)
    for (let depth = 0; depth < 4 && seeds.length && prev.size < 800; depth++) {
      await loadRels(seeds);
      const next = [];
      for (const cur of seeds) for (const e of rowsOf.get(cur) || []) if (!prev.has(e.id)) { prev.set(e.id, { from: cur, t: e.t }); outside.add(e.id); next.push(e.id); }
      seeds = next;
    }
    const pathTo = (id) => { const out = []; for (let c = id; prev.get(c); c = prev.get(c).from) out.unshift({ id: c, rel: prev.get(c).t }); return out; };
    const groupEdgeOf = (id) => { let found = null; for (let c = id; prev.get(c); c = prev.get(c).from) if (prev.get(c).g) found = prev.get(c); return found; };

    // every profile whose name matches. Private profiles stay hidden (unless they are in my own family or my own group)
    const [named] = await pool.query(`SELECT id, is_claimed, visibility FROM profiles WHERE (display_name LIKE ? OR nickname LIKE ?) AND id <> ? LIMIT 300`, [like, like, home.id]);
    const hits = new Map();   // person id -> { kind, path:[{id,rel}], group?, owner? }
    named.forEach((p) => {
      const isPrivate = String(p.visibility || 'public').toLowerCase() === 'private';
      if (prev.has(p.id)) {
        if (!outside.has(p.id)) { hits.set(p.id, { kind: 'family', path: pathTo(p.id) }); return; }
        const edge = groupEdgeOf(p.id);
        const myOwnFriend = edge && prev.get(p.id).g && edge.from === home.id;
        if (isPrivate && !myOwnFriend) return;
        hits.set(p.id, { kind: 'group', path: pathTo(p.id), group: edge ? edge.t : '', owner: edge ? edge.from : null });
      } else if (!isPrivate) {
        hits.set(p.id, { kind: 'member', path: [{ id: p.id, rel: p.is_claimed ? 'Member' : 'Profile' }], claimed: p.is_claimed ? 1 : 0 });
      }
    });

    const rank = (k) => (k === 'family' ? 0 : k === 'group' ? 1 : 2);
    const list = [...hits.entries()].sort((a, b) => rank(a[1].kind) - rank(b[1].kind) || a[1].path.length - b[1].path.length || (b[1].claimed || 0) - (a[1].claimed || 0)).slice(0, 20);
    const need = [...new Set(list.flatMap(([, h]) => h.path.map((x) => x.id)))];
    const pmap = new Map();
    if (need.length) {
      const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${ph(need)})`, need);
      ps.forEach((p) => pmap.set(p.id, groupMemberOut(p)));
    }
    const data = list.filter(([id]) => pmap.has(id)).map(([id, h]) => ({
      kind: h.kind,
      group: h.group || null,
      owner: h.owner ? (h.owner === home.id ? null : (pmap.get(h.owner) || {}).display_name || null) : null,
      person: pmap.get(id),
      path: h.path.filter((x) => pmap.has(x.id)).map((x) => ({ p: pmap.get(x.id), rel: x.rel })),
    }));
    res.json({ success: true, data });
  } catch (e) { console.error('search error:', e); res.status(500).json({ success: false, error: e.message }); }
});

// ---------------------------------------------------------------------------------------------
// VIEW another member's profile (read-only, safe fields only: no email, phone or password).
// A private profile is shown only to people in that person's family.
// ---------------------------------------------------------------------------------------------
app.get('/api/profiles/public/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [req.params.id]);
    const P = rows[0];
    if (!P) return res.status(404).json({ success: false, error: 'Profile not found' });
    if (String(P.visibility || 'public').toLowerCase() === 'private') {
      const viewer = await groupHome(String(req.query.home_id || '')).catch(() => null);
      const fam = viewer ? await collectFamily(pool, [viewer.id]) : new Set();
      if (!viewer || (viewer.id !== P.id && !fam.has(P.id))) return res.status(403).json({ success: false, error: 'This profile is private' });
    }
    let uname = '';
    if (P.is_claimed) { try { const [u] = await pool.query(`SELECT uname FROM users WHERE id = ? OR id = ? LIMIT 1`, [P.id, P.owner_user_id]); uname = (u[0] && u[0].uname) || ''; } catch { /* no users row */ } }
    res.json({ success: true, data: {
      id: P.id, display_name: P.display_name, nickname: P.nickname || '', gender: P.gender || '', uname,
      dob: P.dob || null, location: P.location || '', bio: P.bio || '', is_alive: P.is_alive === 0 || P.is_alive === '0' ? 0 : 1, dod: P.dod || null,
      photo_url: cleanPhoto(P), photo_x: P.photo_x ?? 50, photo_y: P.photo_y ?? 50, photo_zoom: P.photo_zoom ?? 100, is_claimed: P.is_claimed ? 1 : 0,
    } });
  } catch (e) { console.error('public profile error:', e); res.status(500).json({ success: false, error: e.message }); }
});
};