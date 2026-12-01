// FAMILY: tree, add / remove a relative, invite, repair
// Moved out of server.js; behaviour unchanged.
const crypto = require('crypto');
const { ancestorsOf, collectFamily, reconcileFamily } = require('../lib/familyCore');
const { BUCKET, DeleteObjectCommand, s3 } = require('../lib/bucket');
const { TEMP_LOGIN_DAYS, hashPassword, makeTempPassword } = require('../lib/security');

module.exports = function family(app, { groupHome, notifyPerson, pool, takeBackCard }) {
app.get('/api/profiles/family-tree', async (req, res) => {
  try {
    const { user_id } = req.query;
    if (!user_id) return res.status(400).json({ success: false, error: 'user_id required' });
    // exact=1: the id is a PROFILE id (viewing someone else), never fall back to "the profile claimed by this user id"
    const [myRows] = req.query.exact === '1'
      ? await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [user_id])
      : await pool.query(`SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [user_id, user_id, user_id]);
    if (myRows.length === 0) return res.status(404).json({ success: false, error: 'Profile not found' });
    const myProfile = myRows[0]; const myProfileId = myProfile.id;
    const [relations] = await pool.query(`SELECT * FROM profile_relations WHERE owner_profile_id = ? ORDER BY CAST(spouse_group AS UNSIGNED) ASC, birth_order ASC`, [myProfileId]);
    let father = null, mother = null, siblings = [], spouses = [], children = [];
    for (let rel of relations) {
      const [pRows] = await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [rel.related_profile_id]);
      if (pRows.length === 0) continue;
      const profile = pRows[0];
      if (rel.relation_type === 'Father') father = profile;
      else if (rel.relation_type === 'Mother') mother = profile;
      else if (rel.relation_type === 'Sibling') siblings.push(profile);
      else if (rel.relation_type === 'Spouse') { profile.spouse_group = rel.spouse_group; profile.spouse_number = rel.spouse_number; spouses.push(profile); }
      else if (rel.relation_type === 'Child') { profile.spouse_group = rel.spouse_group; profile.birth_order = rel.birth_order; children.push(profile); }
    }
    // Parents saved only in profiles.father_id / mother_id (no relation row) still show up
    if (!father && myProfile.father_id) { const [f] = await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [myProfile.father_id]); father = f[0] || null; }
    if (!mother && myProfile.mother_id) { const [m] = await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [myProfile.mother_id]); mother = m[0] || null; }
    res.json({ success: true, myProfile, family: { father, mother, siblings, spouses, children } });
  } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

app.post('/api/profiles/auto-create', async (req, res) => {
  try {
    const { user_id, display_name, gender } = req.body;
    if (!user_id) return res.status(400).json({ success: false, error: 'user_id required' });
    const [exists] = await pool.query(`SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [user_id, user_id, user_id]);
    if (exists.length > 0) return res.json({ success: true, data: exists[0] });
    let name = display_name;
    if (!name) { const [u] = await pool.query(`SELECT name FROM users WHERE id = ? LIMIT 1`, [user_id]); name = u[0]?.name || 'User'; }
    await pool.query(`INSERT INTO profiles (id, owner_user_id, display_name, gender, show_in_deck, is_claimed, created_at) VALUES (?, ?, ?, ?, 1, 1, NOW())`, [user_id, user_id, name, gender || 'Male']);
    const [rows] = await pool.query(`SELECT * FROM profiles WHERE id = ?`, [user_id]);
    res.json({ success: true, data: rows[0] });
  } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// Checks and repairs the links of a whole family (run when Profile Edit opens; harmless to repeat)
app.post('/api/profiles/family-repair', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { owner_profile_id } = req.body || {};
    if (!owner_profile_id) { conn.release(); return res.status(400).json({ success: false, error: 'owner_profile_id required' }); }
    const [rows] = await conn.query(`SELECT id FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [owner_profile_id, owner_profile_id, owner_profile_id]);
    if (!rows.length) { conn.release(); return res.status(404).json({ success: false, error: 'Profile not found' }); }
    await conn.beginTransaction();
    const out = await reconcileFamily(conn, [rows[0].id]);
    await conn.commit();
    res.json({ success: true, ...out });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error('family-repair error:', e);
    if (!res.headersSent) res.status(500).json({ success: false, error: e.message });
  } finally { try { conn.release(); } catch {} }
});

// ---------------------------------------------------------------------------------------------
// REMOVE a family member. Call with confirm:false for a preview (nothing changes), confirm:true to do it.
//   * only people YOU added (and who have not claimed their own account) are really deleted
//   * a person who claimed their own account is only UNLINKED from this family, never deleted
//   * people who would be cut off from your family (only reachable through the removed person) are
//     removed too, but only the ones you added, and only after you have seen the list
//   * a parent cannot be removed while that would leave their children (who have siblings) with no parent
// ---------------------------------------------------------------------------------------------
app.post('/api/profiles/family-remove', async (req, res) => {
  const conn = await pool.getConnection();
  const done = () => { try { conn.release(); } catch {} };
  try {
    const { owner_profile_id, profile_id, home_id, confirm } = req.body || {};
    if (!owner_profile_id || !profile_id || !home_id) { done(); return res.status(400).json({ success: false, error: 'owner_profile_id, profile_id and home_id are required' }); }
    await conn.beginTransaction();
    const bail = async (status, msg) => { await conn.rollback(); done(); return res.status(status).json({ success: false, error: msg }); };
    const resolveP = async (ref) => {
      const [r] = await conn.query(`SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [ref, ref, ref]);
      return r[0] || null;
    };
    const home = await resolveP(home_id);
    const owner = await resolveP(owner_profile_id);
    const [xr] = await conn.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [profile_id]);
    const X = xr[0];
    if (!home || !owner || !X) return bail(404, 'Person not found');
    if (X.id === home.id) return bail(400, 'You cannot remove yourself');
    if (X.id === owner.id) return bail(400, 'Choose a family member to remove');

    const famAll = await collectFamily(conn, [home.id]);
    if (!famAll.has(X.id)) return bail(403, 'That person is not part of your family');
    const reach = await collectFamily(conn, [home.id], X.id);            // who stays connected without X
    const orphans = [...famAll].filter((i) => i !== X.id && !reach.has(i));

    const profMap = new Map();
    const loadProfiles = async (list) => {
      if (!list.length) return;
      const ph = list.map(() => '?').join(',');
      const [rows] = await conn.query(`SELECT id, display_name, is_claimed, owner_user_id, father_id, mother_id FROM profiles WHERE id IN (${ph})`, list);
      rows.forEach((r) => profMap.set(r.id, r));
    };
    await loadProfiles([X.id, ...orphans]);
    const mineToDelete = (p) => p && !p.is_claimed && p.owner_user_id === home.owner_user_id;

    const unlinkOnly = !!X.is_claimed;
    if (!unlinkOnly && !mineToDelete(X)) return bail(403, 'You can only delete people you added yourself');
    if (unlinkOnly) {
      const [direct] = await conn.query(`SELECT id FROM profile_relations WHERE (owner_profile_id = ? AND related_profile_id = ?) OR (owner_profile_id = ? AND related_profile_id = ?) LIMIT 1`, [owner.id, X.id, X.id, owner.id]);
      if (!direct.length && owner.father_id !== X.id && owner.mother_id !== X.id && X.father_id !== owner.id && X.mother_id !== owner.id) return bail(400, 'That person is not directly linked here');
      // a claimed person is a real account with their own family, so shared children must be dealt with first
      const [shared] = await conn.query(`SELECT display_name FROM profiles WHERE (father_id = ? AND mother_id = ?) OR (father_id = ? AND mother_id = ?)`, [owner.id, X.id, X.id, owner.id]);
      if (shared.length) return bail(409, `${X.display_name} is the other parent of ${shared.map((k) => k.display_name).join(', ')}. Remove the children first.`);
    }

    // who really gets deleted
    const deleteIds = unlinkOnly ? [] : [X.id, ...orphans.filter((i) => mineToDelete(profMap.get(i)))];
    const gone = new Set(deleteIds);
    // who loses their links but stays (claimed accounts, or people somebody else added)
    const detached = unlinkOnly ? [X.id] : orphans.filter((i) => !gone.has(i));

    // rule: never leave brothers / sisters without any parent
    const staying = [...famAll].filter((i) => !gone.has(i));
    if (staying.length) {
      const ph = staying.map(() => '?').join(',');
      const [kids] = await conn.query(`SELECT id, display_name, father_id, mother_id FROM profiles WHERE id IN (${ph}) AND (father_id = ? OR mother_id = ?)`, [...staying, X.id, X.id]);
      const blockedNames = [];
      for (const k of kids) {
        const keepsFather = k.father_id && k.father_id !== X.id && !gone.has(k.father_id);
        const keepsMother = k.mother_id && k.mother_id !== X.id && !gone.has(k.mother_id);
        if (keepsFather || keepsMother) continue;
        const [sib] = await conn.query(`SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Sibling'`, [k.id]);
        if (sib.some((s) => !gone.has(s.id))) blockedNames.push(k.display_name);
      }
      if (blockedNames.length) return bail(409, `Remove the brothers and sisters first (${blockedNames.join(', ')}), because they would be left with no parent`);
    }

    const nameOf = (id) => (profMap.get(id) || {}).display_name || 'Unknown';
    const plan = {
      action: unlinkOnly ? 'unlink' : 'delete',
      person: { id: X.id, name: X.display_name },
      delete: deleteIds.map((i) => ({ id: i, name: nameOf(i) })),
      detach: detached.filter((i) => i !== X.id).map((i) => ({ id: i, name: nameOf(i) })),
    };
    if (!confirm) { await conn.rollback(); done(); return res.json({ success: true, preview: true, ...plan }); }

    if (unlinkOnly) {
      await conn.query(`DELETE FROM profile_relations WHERE (owner_profile_id = ? AND related_profile_id = ?) OR (owner_profile_id = ? AND related_profile_id = ?)`, [owner.id, X.id, X.id, owner.id]);
      await conn.query(`UPDATE profiles SET father_id = NULL WHERE id = ? AND father_id = ?`, [owner.id, X.id]);
      await conn.query(`UPDATE profiles SET mother_id = NULL WHERE id = ? AND mother_id = ?`, [owner.id, X.id]);
      await conn.query(`UPDATE profiles SET father_id = NULL WHERE id = ? AND father_id = ?`, [X.id, owner.id]);
      await conn.query(`UPDATE profiles SET mother_id = NULL WHERE id = ? AND mother_id = ?`, [X.id, owner.id]);
    } else {
      for (const id of deleteIds) {
        await conn.query(`DELETE FROM profile_relations WHERE owner_profile_id = ? OR related_profile_id = ?`, [id, id]);
        await conn.query(`UPDATE profiles SET father_id = NULL WHERE father_id = ?`, [id]);
        await conn.query(`UPDATE profiles SET mother_id = NULL WHERE mother_id = ?`, [id]);
        await conn.query(`DELETE FROM profiles WHERE id = ?`, [id]);
      }
    }
    await reconcileFamily(conn, [home.id, owner.id].filter((i) => !gone.has(i)));
    await conn.commit();
    done();
    try { await takeBackCard(pool, X.id); } catch (e) { console.error('points take-back:', e.message); }   // points drop automatically

    // photos of deleted people leave the bucket too (best effort, never blocks the answer)
    for (const id of deleteIds) {
      for (const f of ['compressed.jpg', 'original.jpg']) {
        try { await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${id}/profileimg/${f}` })); } catch { /* ignore */ }
      }
    }
    res.json({ success: true, removed: true, ...plan });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error('family-remove error:', e);
    done();
    if (!res.headersSent) res.status(500).json({ success: false, error: e.message });
  }
});

// ---------------------------------------------------------------------------------------------
// INVITE: give a family member you added a TEMPORARY login, to share by WhatsApp / SMS.
//   * the login id is the same as the profile id, so they land straight on their own family tree
//   * the password is shown once and stored hashed; it works for TEMP_LOGIN_DAYS days
//   * asking again for the same person makes a fresh password (until they set their own)
// ---------------------------------------------------------------------------------------------
app.post('/api/profiles/invite', async (req, res) => {
  try {
    const { profile_id, home_id } = req.body || {};
    const mobile = String((req.body || {}).mobile || '').replace(/\D/g, '');
    if (!profile_id || !home_id) return res.status(400).json({ success: false, error: 'profile_id and home_id are required' });

    const [hr] = await pool.query(`SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`, [home_id, home_id, home_id]);
    const [pr] = await pool.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [profile_id]);
    if (!hr.length || !pr.length) return res.status(404).json({ success: false, error: 'Person not found' });
    const home = hr[0], P = pr[0];
    if (P.id === home.id) return res.status(400).json({ success: false, error: 'That is you' });

    const fam = await collectFamily(pool, [home.id]);
    let allowed = fam.has(P.id);
    if (!allowed) {   // a friend from one of my groups (no family link) can be given a login too
      try {
        const [gs] = await pool.query(`SELECT id FROM profile_groups WHERE owner_profile_id = ?`, [home.id]);
        if (gs.length) {
          const [m] = await pool.query(`SELECT id FROM profile_group_members WHERE profile_id = ? AND group_id IN (${gs.map(() => '?').join(',')}) LIMIT 1`, [P.id, ...gs.map((g) => g.id)]);
          allowed = m.length > 0;
        }
      } catch { /* group tables not set up yet */ }
    }
    if (!allowed) return res.status(403).json({ success: false, error: 'That person is not in your family or your groups' });

    const [ur] = await pool.query(`SELECT id, uname, is_temp, invited_by_user_id FROM users WHERE id = ? LIMIT 1`, [P.id]);
    const u = ur[0] || null;
    const mine = P.owner_user_id === home.owner_user_id || (u && u.invited_by_user_id === home.owner_user_id);
    if (!mine) return res.status(403).json({ success: false, error: 'You can only invite people you added yourself' });
    if (u && !u.is_temp) return res.status(409).json({ success: false, error: `${P.display_name} already has their own login` });
    if (P.is_claimed && !u) return res.status(409).json({ success: false, error: `${P.display_name} already has an account` });

    const password = makeTempPassword();
    let uname;
    if (u) {
      uname = u.uname;
      await pool.query(`UPDATE users SET password = ?, created_at = NOW(), status = 'active' WHERE id = ?`, [hashPassword(password), P.id]);
    } else {
      const base = (String(P.display_name || 'user').toLowerCase().replace(/[^a-z0-9]/g, ' ').trim().split(/\s+/)[0] || 'user').slice(0, 14);
      for (let i = 0; i < 20; i++) {
        const cand = `${base}.${crypto.randomInt(1000, 10000)}`;
        const [t] = await pool.query(`SELECT id FROM users WHERE LOWER(uname) = ? OR id = ? LIMIT 1`, [cand, cand]);
        if (!t.length) { uname = cand; break; }
      }
      if (!uname) return res.status(500).json({ success: false, error: 'Could not make a username, please try again' });
      // mobile / email are unique in the users table: only use them when nobody else has them
      const free = async (col, val) => {
        if (!val) return null;
        const [t] = await pool.query(`SELECT id FROM users WHERE ${col} = ? LIMIT 1`, [val]);
        return t.length ? null : val;
      };
      const mob = await free('mobile', mobile || P.mobile_number || null);
      const mail = await free('email', P.email || null);
      await pool.query(
        `INSERT INTO users (id, name, mobile, email, password, status, invited_by_user_id, created_at, uname, shared_profile_id, is_temp)
         VALUES (?, ?, ?, ?, ?, 'active', ?, NOW(), ?, ?, 1)`,
        [P.id, P.display_name, mob, mail, hashPassword(password), home.owner_user_id, uname, P.id]
      );
    }
    if (mobile && !P.mobile_number) await pool.query(`UPDATE profiles SET mobile_number = ? WHERE id = ? AND (mobile_number IS NULL OR mobile_number = '')`, [mobile, P.id]);
    res.json({ success: true, username: uname, password, valid_days: TEMP_LOGIN_DAYS, name: P.display_name, renewed: !!u });
  } catch (e) {
    console.error('invite error:', e.message);
    res.status(500).json({ success: false, error: e.message });
  }
});

const familyAddHandler = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { owner_profile_id, display_name, gender, relation_type, spouse_id, existing_profile_id } = req.body;
    const TYPES = ['Father', 'Mother', 'Spouse', 'Sibling', 'Child'];
    const fail = async (status, msg) => { await conn.rollback(); return res.status(status).json({ success: false, error: msg }); };

    if (!owner_profile_id || !TYPES.includes(relation_type) || (!existing_profile_id && !(display_name && String(display_name).trim()))) {
      return fail(400, 'Name and a valid relation are required');
    }
    const name = String(display_name || '').trim();

    // The person we are adding family TO (can be you, or any family member you added before)
    const [ownerRows] = await conn.query(
      `SELECT * FROM profiles WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1) ORDER BY (id = ?) DESC LIMIT 1`,
      [owner_profile_id, owner_profile_id, owner_profile_id]
    );
    if (ownerRows.length === 0) throw new Error('Owner not found');
    const owner = ownerRows[0];
    const ownerId = owner.id;

    // linking a person who already exists (found by search) instead of creating a new one
    let existing = null;
    if (existing_profile_id) {
      const [er] = await conn.query(`SELECT * FROM profiles WHERE id = ? LIMIT 1`, [existing_profile_id]);
      if (!er.length) return fail(404, 'That person was not found');
      existing = er[0];
      if (existing.id === ownerId) return fail(400, 'A person cannot be linked to themselves');
      const [already] = await conn.query(`SELECT id FROM profile_relations WHERE (owner_profile_id = ? AND related_profile_id = ?) OR (owner_profile_id = ? AND related_profile_id = ?) LIMIT 1`, [ownerId, existing.id, existing.id, ownerId]);
      if (already.length || owner.father_id === existing.id || owner.mother_id === existing.id || existing.father_id === ownerId || existing.mother_id === ownerId) {
        return fail(409, `${existing.display_name} is already in this family`);
      }
    }
    const [[uuidRow]] = await conn.query('SELECT UUID() AS uuid');
    const newId = existing ? existing.id : uuidRow.uuid;

    const addProfile = (g, fatherId, motherId) => existing ? Promise.resolve() : conn.query(
      `INSERT INTO profiles (id, owner_user_id, display_name, gender, father_id, mother_id, show_in_deck, is_claimed, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, NOW())`,
      [newId, owner.owner_user_id, name, g, fatherId || null, motherId || null, owner.owner_user_id]
    );
    // profile_relations.id has no default value, so every row gets its own UUID()
    const addRel = async (a, b, type, o = {}) => {
      const [ex] = await conn.query(`SELECT id FROM profile_relations WHERE owner_profile_id = ? AND related_profile_id = ? AND relation_type = ? LIMIT 1`, [a, b, type]);
      if (ex.length) return;                                    // never create a duplicate link
      return conn.query(
        `INSERT INTO profile_relations (id, owner_profile_id, related_profile_id, relation_type, spouse_group, spouse_number, birth_order, created_at)
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
        [a, b, type, o.spouse_group ?? null, o.spouse_number ?? null, o.birth_order ?? null]
      );
    };

    // ----- helpers for linking parents as spouses of each other -----
    const nextSpouseNo = async (pid) => {
      const [[r]] = await conn.query(`SELECT COALESCE(MAX(spouse_number), 0) AS n FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Spouse'`, [pid]);
      return Number(r.n) + 1;
    };
    const spouseGroupOf = async (a, b) => {
      const [r] = await conn.query(`SELECT spouse_group FROM profile_relations WHERE owner_profile_id = ? AND related_profile_id = ? AND relation_type = 'Spouse' LIMIT 1`, [a, b]);
      return r.length ? r[0].spouse_group : null;
    };
    // Makes A and B spouses of each other (if they are not yet) and puts their shared children under that marriage
    const linkParents = async (aId, bId, childIds) => {
      let ga = await spouseGroupOf(aId, bId);
      let gb = await spouseGroupOf(bId, aId);
      if (ga === null || gb === null) {
        const nA = await nextSpouseNo(aId); const nB = await nextSpouseNo(bId);
        ga = String(nA); gb = String(nB);
        await addRel(aId, bId, 'Spouse', { spouse_group: ga, spouse_number: nA });
        await addRel(bId, aId, 'Spouse', { spouse_group: gb, spouse_number: nB });
      }
      for (const cid of childIds) {
        await conn.query(`UPDATE profile_relations SET spouse_group = ? WHERE owner_profile_id = ? AND related_profile_id = ? AND relation_type = 'Child' AND spouse_group IS NULL`, [ga, aId, cid]);
        await conn.query(`UPDATE profile_relations SET spouse_group = ? WHERE owner_profile_id = ? AND related_profile_id = ? AND relation_type = 'Child' AND spouse_group IS NULL`, [gb, bId, cid]);
      }
    };

    if (relation_type === 'Father' || relation_type === 'Mother') {
      const isFather = relation_type === 'Father';
      const col = isFather ? 'father_id' : 'mother_id';
      const otherParentId = isFather ? owner.mother_id : owner.father_id;
      if (owner[col]) return fail(409, `${relation_type} is already added`);
      if (existing) {
        const want = isFather ? 'Male' : 'Female';
        if (existing.gender && existing.gender !== want) return fail(400, `${existing.display_name} is ${existing.gender}, so cannot be added as ${relation_type}`);
        if ((await ancestorsOf(conn, existing.id)).has(ownerId)) return fail(400, `${existing.display_name} is your descendant, so cannot be your ${relation_type}`);
        if (!existing.gender) await conn.query(`UPDATE profiles SET gender = ? WHERE id = ?`, [want, existing.id]);
      }
      await addProfile(isFather ? 'Male' : 'Female', null, null); // gender is fixed by the relation
      await conn.query(`UPDATE profiles SET ${col} = ? WHERE id = ?`, [newId, ownerId]);
      await addRel(ownerId, newId, relation_type);
      await addRel(newId, ownerId, 'Child');
      // existing siblings share this new parent too
      const [sibs] = await conn.query(`SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Sibling'`, [ownerId]);
      for (const sb of sibs) {
        await conn.query(`UPDATE profiles SET ${col} = ? WHERE id = ? AND ${col} IS NULL`, [newId, sb.id]);
        await addRel(sb.id, newId, relation_type);
        await addRel(newId, sb.id, 'Child');
      }
      // when both parents exist they become spouses of each other, so each parent's own page shows the children under the spouse
      if (otherParentId) await linkParents(newId, otherParentId, [ownerId, ...sibs.map(sb => sb.id)]);

    } else if (relation_type === 'Spouse') {
      const n = await nextSpouseNo(ownerId);
      await addProfile(gender || (owner.gender === 'Female' ? 'Male' : 'Female'), null, null);
      await addRel(ownerId, newId, 'Spouse', { spouse_group: String(n), spouse_number: n });
      await addRel(newId, ownerId, 'Spouse', { spouse_group: '1', spouse_number: 1 }); // for the new spouse, the owner is the first

    } else if (relation_type === 'Child') {
      const [mySpouses] = await conn.query(
        `SELECT related_profile_id AS id, spouse_group FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Spouse' ORDER BY CAST(spouse_group AS UNSIGNED)`,
        [ownerId]
      );
      if (mySpouses.length === 0) return fail(400, 'Add a spouse first, then add children');
      // the spouse is chosen by the person; with only one spouse it is picked automatically
      const chosen = spouse_id ? mySpouses.find(sp => sp.id === spouse_id) : (mySpouses.length === 1 ? mySpouses[0] : null);
      if (!chosen) return fail(400, spouse_id ? 'Please choose one of the spouses' : 'Please select the spouse this child belongs to');
      const spouseId = chosen.id;
      const ownerIsFemale = owner.gender === 'Female';
      const fatherId = ownerIsFemale ? spouseId : ownerId;
      const motherId = ownerIsFemale ? ownerId : spouseId;
      const [olderKids] = await conn.query(
        `SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Child' AND spouse_group = ?`,
        [ownerId, chosen.spouse_group]
      );
      const order = olderKids.length + 1;
      if (existing) {
        if ((existing.father_id && existing.father_id !== fatherId) || (existing.mother_id && existing.mother_id !== motherId)) {
          return fail(409, `${existing.display_name} already has other parents`);
        }
        if ((await ancestorsOf(conn, ownerId)).has(existing.id)) return fail(400, `${existing.display_name} is your ancestor, so cannot be your child`);
        await conn.query(`UPDATE profiles SET father_id = ?, mother_id = ? WHERE id = ?`, [fatherId, motherId, existing.id]);
      }
      await addProfile(gender || 'Male', fatherId, motherId);
      await addRel(ownerId, newId, 'Child', { spouse_group: chosen.spouse_group, birth_order: order });
      const spouseSideGroup = await spouseGroupOf(spouseId, ownerId);
      await addRel(spouseId, newId, 'Child', { spouse_group: spouseSideGroup ?? '1', birth_order: order });
      await addRel(newId, fatherId, 'Father');
      await addRel(newId, motherId, 'Mother');
      // the new child and the earlier children of this couple are siblings
      for (const k of olderKids) {
        await addRel(newId, k.id, 'Sibling', { birth_order: order });
        await addRel(k.id, newId, 'Sibling');
      }

    } else if (relation_type === 'Sibling') {
      if (!owner.father_id && !owner.mother_id) return fail(400, 'Add a parent first, then add siblings');
      const [[cnt]] = await conn.query(`SELECT COUNT(*) AS c FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Sibling'`, [ownerId]);
      const order = Number(cnt.c) + 1;
      if (existing) {
        if ((existing.father_id && owner.father_id && existing.father_id !== owner.father_id) || (existing.mother_id && owner.mother_id && existing.mother_id !== owner.mother_id)) {
          return fail(409, `${existing.display_name} has different parents, so cannot be added as a sibling`);
        }
        const anc = await ancestorsOf(conn, ownerId);
        if (anc.has(existing.id)) return fail(400, `${existing.display_name} is your ancestor, so cannot be your sibling`);
        await conn.query(`UPDATE profiles SET father_id = COALESCE(father_id, ?), mother_id = COALESCE(mother_id, ?) WHERE id = ?`, [owner.father_id || null, owner.mother_id || null, existing.id]);
      }
      await addProfile(gender || 'Male', owner.father_id, owner.mother_id);
      await addRel(ownerId, newId, 'Sibling', { birth_order: order });
      await addRel(newId, ownerId, 'Sibling');
      let fatherGroup = null, motherGroup = null;
      if (owner.father_id && owner.mother_id) {
        fatherGroup = await spouseGroupOf(owner.father_id, owner.mother_id);
        motherGroup = await spouseGroupOf(owner.mother_id, owner.father_id);
      }
      if (owner.father_id) { await addRel(owner.father_id, newId, 'Child', { spouse_group: fatherGroup }); await addRel(newId, owner.father_id, 'Father'); }
      if (owner.mother_id) { await addRel(owner.mother_id, newId, 'Child', { spouse_group: motherGroup }); await addRel(newId, owner.mother_id, 'Mother'); }
      const [sibs] = await conn.query(`SELECT related_profile_id AS id FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Sibling' AND related_profile_id <> ?`, [ownerId, newId]);
      for (const sb of sibs) {
        await addRel(sb.id, newId, 'Sibling');
        await addRel(newId, sb.id, 'Sibling');
      }
    }

    // make sure every parent / sibling / spouse link is mirrored on the other people too
    await reconcileFamily(conn, [ownerId, newId]);

    await conn.commit();
    if (existing && existing.is_claimed && !req.body.silent) {
      try {
        const actor = req.body.home_id ? await groupHome(String(req.body.home_id)) : null;
        const fromId = (actor && actor.id) || ownerId;
        if (fromId !== existing.id) await notifyPerson(existing.id, fromId, 'family_add', { relation_type, message: ownerId !== fromId ? owner.display_name : null });
      } catch (e) { console.error('family notify:', e.message); }
    }
    const [newProfileRows] = await pool.query(`SELECT * FROM profiles WHERE id = ?`, [newId]);
    res.json({ success: true, data: newProfileRows[0] });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error('family-add error:', e);
    if (!res.headersSent) res.status(500).json({ success: false, error: e.message });
  } finally { conn.release(); }
};
app.post('/api/profiles/family-add', familyAddHandler);
// same code, called from inside the server (used when someone accepts a "join my family" request)
const familyAddInternal = (body) => new Promise((resolve) => {
  const res = { headersSent: false, statusCode: 200, status(c) { this.statusCode = c; return this; }, json(j) { this.headersSent = true; resolve({ status: this.statusCode, body: j }); return this; } };
  familyAddHandler({ body }, res).catch((e) => resolve({ status: 500, body: { success: false, error: e.message } }));
});


// (the old open DELETE /api/profiles/:id route was removed: it let anyone delete any profile. Use /api/profiles/family-remove)

app.get('/api/family', async (req, res) => {
  try {
    const { user_id } = req.query;
    const [rows] = await pool.query(`SELECT * FROM profiles WHERE owner_user_id = ? OR id = ?`, [user_id, user_id]);
    res.json({ success: true, data: rows });
  } catch (e) { res.json({ success: true, data: [] }); }
});
  return { familyAddInternal };
};