// FAMILY HELPERS shared by several route files: who is in someone's family, their ancestors, and repairing links.
// Moved out of server.js; behaviour unchanged.


// ---------------------------------------------------------------------------------------------
// reconcileFamily: keeps every link in a family consistent, in BOTH directions, whatever order
// people were added in. Safe to run any number of times (it only adds what is missing).
//   * child  -> Father/Mother rows, and parent -> Child rows
//   * both parents of a child become spouses of each other, and the child sits under that marriage
//   * everyone who shares a parent is a Sibling of each other (both directions)
//   * every Spouse row has its mirror row
// ---------------------------------------------------------------------------------------------
// Every person connected to the seeds through relation rows or father/mother fields.
// skipId = a person we must NOT walk through (used to see who would be cut off if they were removed).
async function collectFamily(conn, seedIds, skipId = null) {
  const ids = new Set((seedIds || []).filter((i) => i && i !== skipId));
  let frontier = [...ids];
  while (frontier.length && ids.size < 1000) {
    const batch = frontier; frontier = [];
    const ph = batch.map(() => '?').join(',');
    const [rel] = await conn.query(`SELECT owner_profile_id AS a, related_profile_id AS b FROM profile_relations WHERE owner_profile_id IN (${ph}) OR related_profile_id IN (${ph})`, [...batch, ...batch]);
    const [prof] = await conn.query(`SELECT id, father_id, mother_id FROM profiles WHERE id IN (${ph}) OR father_id IN (${ph}) OR mother_id IN (${ph})`, [...batch, ...batch, ...batch]);
    const found = [];
    rel.forEach((r) => found.push(r.a, r.b));
    prof.forEach((p) => found.push(p.id, p.father_id, p.mother_id));
    found.filter((i) => i && i !== skipId).forEach((i) => { if (!ids.has(i)) { ids.add(i); frontier.push(i); } });
  }
  return ids;
}

// all ancestors (parents, grandparents ...) of a person, used to stop impossible links like "your child is your father"
async function ancestorsOf(conn, id) {
  const seen = new Set(); let frontier = [id];
  for (let depth = 0; depth < 40 && frontier.length; depth++) {
    const ph = frontier.map(() => '?').join(',');
    const [rows] = await conn.query(`SELECT father_id, mother_id FROM profiles WHERE id IN (${ph})`, frontier);
    frontier = [];
    rows.forEach((r) => [r.father_id, r.mother_id].forEach((p) => { if (p && !seen.has(p)) { seen.add(p); frontier.push(p); } }));
  }
  return seen;
}

async function reconcileFamily(conn, seedIds) {
  const ids = await collectFamily(conn, seedIds);
  const all = [...ids];
  if (!all.length) return { added: 0 };
  const ph = all.map(() => '?').join(',');
  const [profs] = await conn.query(`SELECT id, father_id, mother_id FROM profiles WHERE id IN (${ph})`, all);
  const known = new Set(profs.map((p) => p.id));
  let added = 0;

  const getRel = async (a, b, type) => {
    const [r] = await conn.query(`SELECT id, spouse_group FROM profile_relations WHERE owner_profile_id = ? AND related_profile_id = ? AND relation_type = ? LIMIT 1`, [a, b, type]);
    return r[0] || null;
  };
  const ensure = async (a, b, type, o = {}) => {
    const r = await getRel(a, b, type);
    if (!r) {
      await conn.query(
        `INSERT INTO profile_relations (id, owner_profile_id, related_profile_id, relation_type, spouse_group, spouse_number, birth_order, created_at) VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
        [a, b, type, o.spouse_group ?? null, o.spouse_number ?? null, o.birth_order ?? null]
      );
      added++;
    } else if (o.spouse_group != null && r.spouse_group == null) {
      await conn.query(`UPDATE profile_relations SET spouse_group = ? WHERE id = ?`, [o.spouse_group, r.id]);
    }
  };
  const nextNo = async (pid) => {
    const [[r]] = await conn.query(`SELECT COALESCE(MAX(spouse_number), 0) AS n FROM profile_relations WHERE owner_profile_id = ? AND relation_type = 'Spouse'`, [pid]);
    return Number(r.n) + 1;
  };
  // makes sure A->B and B->A Spouse rows both exist; returns the marriage number each side uses
  const ensureCouple = async (a, b) => {
    let ra = await getRel(a, b, 'Spouse');
    if (!ra) { const n = await nextNo(a); await ensure(a, b, 'Spouse', { spouse_group: String(n), spouse_number: n }); ra = await getRel(a, b, 'Spouse'); }
    let rb = await getRel(b, a, 'Spouse');
    if (!rb) { const n = await nextNo(b); await ensure(b, a, 'Spouse', { spouse_group: String(n), spouse_number: n }); rb = await getRel(b, a, 'Spouse'); }
    return { ga: ra.spouse_group, gb: rb.spouse_group };
  };

  // 1) parent <-> child rows, 2) parents become spouses and the child sits under that marriage
  const doneCouples = new Map();
  for (const p of profs) {
    if (p.father_id && known.has(p.father_id)) { await ensure(p.id, p.father_id, 'Father'); await ensure(p.father_id, p.id, 'Child'); }
    if (p.mother_id && known.has(p.mother_id)) { await ensure(p.id, p.mother_id, 'Mother'); await ensure(p.mother_id, p.id, 'Child'); }
    if (p.father_id && p.mother_id && known.has(p.father_id) && known.has(p.mother_id)) {
      const key = p.father_id + '|' + p.mother_id;
      if (!doneCouples.has(key)) doneCouples.set(key, await ensureCouple(p.father_id, p.mother_id));
      const { ga, gb } = doneCouples.get(key);
      await ensure(p.father_id, p.id, 'Child', { spouse_group: ga });
      await ensure(p.mother_id, p.id, 'Child', { spouse_group: gb });
    }
  }
  // 3) everyone who shares a parent is a sibling of each other
  const byParent = new Map();
  for (const p of profs) for (const par of [p.father_id, p.mother_id]) {
    if (par) { if (!byParent.has(par)) byParent.set(par, []); byParent.get(par).push(p.id); }
  }
  for (const kids of byParent.values()) {
    for (const x of kids) for (const y of kids) if (x !== y) await ensure(x, y, 'Sibling');
  }
  // 4) every Spouse row has its mirror
  const [spRows] = await conn.query(`SELECT owner_profile_id AS a, related_profile_id AS b FROM profile_relations WHERE relation_type = 'Spouse' AND owner_profile_id IN (${ph})`, all);
  for (const r of spRows) {
    if (!(await getRel(r.b, r.a, 'Spouse'))) { const n = await nextNo(r.b); await ensure(r.b, r.a, 'Spouse', { spouse_group: String(n), spouse_number: n }); }
  }
  return { added };
}
module.exports = { collectFamily, ancestorsOf, reconcileFamily };