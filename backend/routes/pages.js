// PAGES: a home on ClanDeck for any group (residents association, school batch, temple committee, family group ...).
//   * a page has a name, logo, cover, about text, office-bearers and a member directory
//   * admins add members by NAME + PHONE NUMBER and share the page link in a WhatsApp group;
//     a person who opens the link and logs in with a listed number joins in one tap
//   * the directory is seen by: everyone / any logged-in person / active members only (the admin chooses per page)
//   * each member can hide their own phone number and choose which relatives from their family tree appear beside them
//   * the page layout (blocks the admin places: text, image, ad slot ...) is stored as JSON and checked here
//   * /p/<slug> is the short link people share: it answers with a preview card (name + logo) for WhatsApp, then opens the page
const crypto = require('crypto');
const { TEMPLATES, byKey, layoutFor } = require('./pageTemplates');

module.exports = function pages(app, { pool, requireAuth, groupsReady, collectFamily, notifyPerson, groupMemberOut }) {
  const API = () => String(process.env.PUBLIC_API_URL || 'https://api.clandeck.com').replace(/\/+$/, '');
  const SITE = () => String(process.env.FRONTEND_URL || 'https://clandeck.com').replace(/\/+$/, '');
  const TYPES = ['residents', 'family', 'community', 'religious', 'school', 'class', 'alumni', 'office', 'club', 'music', 'youth', 'women', 'cooperative', 'professional', 'village', 'other'];
  const VISIBILITY = ['public', 'signed_in', 'members'];
  const JOIN_MODES = ['link', 'approval', 'invite'];
  const BLOCK_TYPES = ['header', 'officebearers', 'members', 'text', 'image', 'ad', 'events', 'contacts', 'notices'];
  const MAX_IMAGE_BYTES = 250 * 1024;
  const MAX_BULK = 300;
  const MAX_MEMBERS = 5000;
  const MAX_BLOCKS = 60;
  const MAX_LAYOUT_BYTES = 1500 * 1024;
  const KEEP_DAYS = 30;                                    // a deleted page can be brought back for this long
  // what a helper may do. The owner can always do everything.
  const PERMS = ['design', 'members', 'requests', 'notices', 'link', 'visibility'];
  const PRESETS = { full: PERMS, secretary: ['members', 'requests', 'notices'], editor: ['notices'], designer: ['design'] };

  const ready = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS pages (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        slug VARCHAR(80) NOT NULL,
        name VARCHAR(120) NOT NULL,
        type VARCHAR(20) NOT NULL,
        about TEXT NULL,
        city VARCHAR(80) NULL,
        logo MEDIUMTEXT NULL,
        cover MEDIUMTEXT NULL,
        directory_visibility VARCHAR(12) NOT NULL,
        join_mode VARCHAR(12) NOT NULL,
        invite_token VARCHAR(40) NOT NULL,
        link_on TINYINT NOT NULL,
        layout MEDIUMTEXT NULL,
        verified TINYINT NOT NULL,
        deleted_at DATETIME(3) NULL,
        created_by VARCHAR(64) NOT NULL,
        created_at DATETIME(3) NULL
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS page_members (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        page_id VARCHAR(36) NOT NULL,
        profile_id VARCHAR(64) NULL,
        name VARCHAR(120) NOT NULL,
        phone_key VARCHAR(20) NULL,
        phone_show VARCHAR(25) NULL,
        role VARCHAR(10) NOT NULL,
        title VARCHAR(60) NULL,
        unit VARCHAR(60) NULL,
        sort_no INT NOT NULL,
        perms VARCHAR(120) NULL,
        status VARCHAR(10) NOT NULL,
        hide_phone TINYINT NOT NULL,
        hide_family TINYINT NOT NULL,
        added_by VARCHAR(64) NULL,
        created_at DATETIME(3) NULL,
        joined_at DATETIME(3) NULL
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS page_member_family (
        member_id VARCHAR(36) NOT NULL,
        relative_profile_id VARCHAR(64) NOT NULL,
        PRIMARY KEY (member_id, relative_profile_id)
      )`);
      for (const col of [`ALTER TABLE pages ADD COLUMN deleted_at DATETIME(3) NULL`, `ALTER TABLE page_members ADD COLUMN perms VARCHAR(120) NULL`]) { try { await pool.query(col); } catch { /* already there */ } }
      for (const ix of [
        `CREATE UNIQUE INDEX idx_pages_slug ON pages (slug)`,
        `CREATE INDEX idx_pm_page ON page_members (page_id)`,
        `CREATE INDEX idx_pm_profile ON page_members (profile_id)`,
        `CREATE INDEX idx_pm_phone ON page_members (phone_key)`,
      ]) { try { await pool.query(ix); } catch { /* already there */ } }
    } catch (e) { console.error('pages tables:', e.message); }
  })();

  // ---------- small helpers ----------
  const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
  const iso = (v) => (v instanceof Date ? v.toISOString() : v ? String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z') : null);
  const txt = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
  const longTxt = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
  const newToken = () => crypto.randomBytes(12).toString('base64url');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // phone numbers: keep digits only; the KEY is the last 10 digits (so +91 98xxx, 0 98xxx and 98xxx all match)
  const phoneKey = (raw) => { const d = String(raw || '').replace(/\D/g, ''); if (d.length < 7 || d.length > 15) return null; return d.length >= 10 ? d.slice(-10) : d; };
  const phoneShow = (raw) => { const d = String(raw || '').replace(/\D/g, '').replace(/^0+/, ''); if (d.length === 10) return '+91' + d; return d ? '+' + d : ''; };
  const phoneVariants = (key) => [key, '+' + key, '+91' + key, '91' + key, '0' + key];

  // a picture sent as a small data URL (png / jpeg / webp only, never svg)
  const cleanImage = (v) => {
    const s = String(v || '');
    if (!s) return '';
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(s);
    if (!m) return null;
    if (Math.floor(m[2].length * 3 / 4) > MAX_IMAGE_BYTES) return null;
    return s;
  };
  const cleanUrlOrImage = (v) => {
    const s = String(v || '').trim();
    if (!s) return '';
    if (/^https:\/\/[^\s"'<>]{1,400}$/.test(s)) return s;
    return cleanImage(s);
  };

  const makeSlug = async (name) => {
    const base = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'page';
    for (let i = 0; i < 8; i++) {
      const slug = i === 0 && base !== 'page' ? base : `${base}-${crypto.randomBytes(2).toString('hex')}`;
      const [r] = await pool.query(`SELECT id FROM pages WHERE slug = ? LIMIT 1`, [slug]);
      if (!r.length) return slug;
    }
    return `${base}-${crypto.randomBytes(5).toString('hex')}`;
  };

  const getPage = async (key) => { const [r] = await pool.query(`SELECT * FROM pages WHERE (id = ? OR slug = ?) AND deleted_at IS NULL LIMIT 1`, [String(key || ''), String(key || '')]); return r[0] || null; };
  const myRow = async (pageId, profileId) => { if (!profileId) return null; const [r] = await pool.query(`SELECT * FROM page_members WHERE page_id = ? AND profile_id = ? LIMIT 1`, [pageId, profileId]); return r[0] || null; };
  const isAdminRow = (m) => !!(m && m.status === 'active' && (m.role === 'owner' || m.role === 'admin'));
  const permsOf = (m) => (!m || m.status !== 'active' ? [] : m.role === 'owner' ? PERMS : m.role === 'admin' ? (m.perms ? String(m.perms).split(',').filter((x) => PERMS.includes(x)) : PERMS) : []);
  const can = (m, perm) => permsOf(m).includes(perm);
  const youOut = (m) => (m ? { status: m.status, role: m.role, perms: permsOf(m), can: Object.fromEntries(PERMS.map((k) => [k, can(m, k)])) } : null);

  // every phone key this logged-in person can be matched by
  const myKeys = async (req) => {
    const keys = new Set();
    try { const [u] = await pool.query(`SELECT mobile FROM users WHERE id = ? LIMIT 1`, [req.uid || req.home.id]); if (u[0] && phoneKey(u[0].mobile)) keys.add(phoneKey(u[0].mobile)); } catch { /* ignore */ }
    if (phoneKey(req.home.mobile_number)) keys.add(phoneKey(req.home.mobile_number));
    return keys;
  };

  // which phone keys already belong to a ClanDeck account? -> Map(key -> profile id)
  const accountsByKeys = async (keys) => {
    const out = new Map();
    if (!keys.length) return out;
    const all = [...new Set(keys.flatMap(phoneVariants))];
    const [u] = await pool.query(`SELECT id, mobile FROM users WHERE mobile IN (${all.map(() => '?').join(',')})`, all);
    u.forEach((x) => { const k = phoneKey(x.mobile); if (k && keys.includes(k) && !out.has(k)) out.set(k, x.id); });
    return out;
  };

  const optionalAuth = (req, res, next) => {
    const h = String(req.headers.authorization || '');
    if (!h.startsWith('Bearer ') && !req.query.token) return next();
    return requireAuth(req, res, next);
  };

  const imgUrl = (p, field) => (p[field] ? `${API()}/api/pages/${encodeURIComponent(p.slug)}/${field}?v=${crypto.createHash('md5').update(String(p[field]).slice(-64) + String(p[field]).length).digest('hex').slice(0, 8)}` : '');

  const defaultLayout = () => ({ bg: { color: '', image: '' }, blocks: [
    { id: 'b1', type: 'header', w: 6, props: {} }, { id: 'b2', type: 'officebearers', w: 6, props: {} },
    { id: 'b3', type: 'text', w: 6, props: { text: '' } }, { id: 'b4', type: 'members', w: 6, props: {} } ] });
  const readLayout = (p) => { try { const l = JSON.parse(p.layout || ''); if (l && Array.isArray(l.blocks)) return l; } catch { /* default */ } return defaultLayout(); };

  const cleanLayout = (raw) => {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) return { error: 'Layout is not valid' };
    if (raw.blocks.length > MAX_BLOCKS) return { error: `A page can have up to ${MAX_BLOCKS} blocks` };
    const bg = raw.bg && typeof raw.bg === 'object' ? raw.bg : {};
    const color = /^#[0-9a-fA-F]{6}$/.test(String(bg.color || '')) ? String(bg.color) : '';
    const image = cleanUrlOrImage(bg.image);
    if (image === null) return { error: 'Background picture is too big or not a png, jpeg or webp' };
    const seen = new Set(); const blocks = [];
    for (const b of raw.blocks) {
      if (!b || typeof b !== 'object' || !BLOCK_TYPES.includes(b.type)) return { error: 'Unknown block type' };
      const id = /^[A-Za-z0-9_-]{1,40}$/.test(String(b.id || '')) ? String(b.id) : null;
      if (!id || seen.has(id)) return { error: 'Block ids must be unique' };
      seen.add(id);
      const w = Math.min(6, Math.max(1, parseInt(b.w, 10) || 6));
      const pr = b.props && typeof b.props === 'object' ? b.props : {};
      const props = {};
      if (pr.title) props.title = txt(pr.title, 80);
      if (b.type === 'text') { props.text = longTxt(pr.text, 2000); props.align = ['left', 'center', 'right'].includes(pr.align) ? pr.align : 'left'; }
      if (b.type === 'image') { const src = cleanUrlOrImage(pr.src); if (src === null) return { error: 'An image is too big or not a png, jpeg or webp' }; props.src = src; props.alt = txt(pr.alt, 120); }
      if (b.type === 'ad') props.slot = txt(pr.slot, 40);
      blocks.push({ id, type: b.type, w, props });
    }
    const out = { bg: { color, image }, blocks };
    if (Buffer.byteLength(JSON.stringify(out)) > MAX_LAYOUT_BYTES) return { error: 'The page is too big. Use smaller pictures' };
    return { layout: out };
  };

  // ---------- turning rows into answers ----------
  const counts = async (pageId) => {
    const [c] = await pool.query(`SELECT status, COUNT(*) AS n FROM page_members WHERE page_id = ? GROUP BY status`, [pageId]);
    const o = { active: 0, invited: 0, pending: 0 }; c.forEach((r) => { if (o[r.status] != null) o[r.status] = Number(r.n); });
    return o;
  };
  const pageOut = (p, extra = {}) => ({ id: p.id, slug: p.slug, name: p.name, type: p.type, about: p.about || '', city: p.city || '', logo_url: imgUrl(p, 'logo'), cover_url: imgUrl(p, 'cover'), directory_visibility: p.directory_visibility, join_mode: p.join_mode, verified: p.verified ? 1 : 0, created_at: iso(p.created_at), ...extra });

  const profilesById = async (ids) => {
    const map = new Map();
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return map;
    const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${list.map(() => '?').join(',')})`, list);
    ps.forEach((p) => map.set(p.id, groupMemberOut(p)));
    return map;
  };

  // who may read the directory of this page?
  const canSeeDirectory = (p, viewer, row) => {
    if (isAdminRow(row)) return true;
    if (p.directory_visibility === 'public') return true;
    if (p.directory_visibility === 'signed_in') return !!viewer;
    return !!(row && row.status === 'active');
  };

  const memberOut = async (rows, p, viewer, viewerRow) => {
    const admin = can(viewerRow, 'members'), isMember = !!(viewerRow && viewerRow.status === 'active'), ownerView = !!(viewerRow && viewerRow.status === 'active' && viewerRow.role === 'owner');
    const prof = await profilesById(rows.map((r) => r.profile_id));
    const ids = rows.map((r) => r.id);
    const fam = new Map();
    if (viewer && ids.length) {
      const [f] = await pool.query(`SELECT mf.member_id, mf.relative_profile_id FROM page_member_family mf WHERE mf.member_id IN (${ids.map(() => '?').join(',')})`, ids);
      const relProf = await profilesById(f.map((x) => x.relative_profile_id));
      const owners = rows.filter((r) => r.profile_id).map((r) => r.profile_id);
      const relType = new Map();
      if (owners.length && f.length) {
        const [rt] = await pool.query(`SELECT owner_profile_id, related_profile_id, relation_type FROM profile_relations WHERE owner_profile_id IN (${owners.map(() => '?').join(',')})`, owners);
        rt.forEach((x) => relType.set(x.owner_profile_id + '>' + x.related_profile_id, x.relation_type));
      }
      const byId = new Map(rows.map((r) => [r.id, r]));
      f.forEach((x) => {
        const m = byId.get(x.member_id); const rp = relProf.get(x.relative_profile_id);
        if (!m || !rp || m.hide_family) return;
        if (!fam.has(x.member_id)) fam.set(x.member_id, []);
        fam.get(x.member_id).push({ id: rp.id, name: rp.display_name, relation: relType.get(m.profile_id + '>' + rp.id) || '' });
      });
    }
    return rows.map((r) => {
      const pr = r.profile_id ? prof.get(r.profile_id) : null;
      const showPhone = admin || (isMember && !r.hide_phone && r.status === 'active');
      return {
        id: r.id, profile_id: r.profile_id || null, name: (pr && pr.display_name) || r.name, photo_url: pr ? pr.photo_url : '',
        role: r.role, perms: ownerView || (viewer && r.profile_id === viewer.id) ? permsOf(r) : undefined, title: r.title || '', unit: r.unit || '', status: r.status,
        phone: showPhone ? r.phone_show || '' : '', phone_hidden: r.hide_phone ? 1 : 0,
        family: fam.get(r.id) || [], is_you: !!(viewer && r.profile_id === viewer.id),
      };
    });
  };

  const adminsOf = async (pageId, perm) => { const [r] = await pool.query(`SELECT * FROM page_members WHERE page_id = ? AND status = 'active' AND role IN ('owner','admin') AND profile_id IS NOT NULL`, [pageId]); return r.filter((x) => !perm || can(x, perm)).map((x) => x.profile_id); };
  const tell = async (to, from, message) => { try { if (to && from) await notifyPerson(to, from, 'info', { message }); } catch (e) { console.error('page notice:', e.message); } };

  // ====================================================================================
  // CREATE / LIST
  // ====================================================================================
  app.post('/api/pages', requireAuth, async (req, res) => {
    try {
      await ready; await groupsReady;
      const b = req.body || {};
      const name = txt(b.name, 120);
      if (name.length < 2) return res.status(400).json({ success: false, error: 'Give your page a name' });
      const tpl = b.template ? byKey(String(b.template)) : null;
      if (b.template && !tpl) return res.status(400).json({ success: false, error: 'That template was not found' });
      const type = TYPES.includes(b.type) ? b.type : tpl ? tpl.type : 'other';
      const vis = VISIBILITY.includes(b.directory_visibility) ? b.directory_visibility : tpl ? tpl.vis : 'members';
      const joinMode = JOIN_MODES.includes(b.join_mode) ? b.join_mode : tpl ? tpl.join : 'approval';
      const about = b.about !== undefined && b.about !== null && String(b.about) !== '' ? longTxt(b.about, 1000) : tpl ? (tpl.about[b.lang === 'ml' ? 'ml' : 'en'] || tpl.about.en || '') : '';
      const startLayout = tpl ? JSON.stringify(layoutFor(tpl, b.lang === 'ml' ? 'ml' : 'en')) : null;
      const logo = cleanImage(b.logo), cover = cleanImage(b.cover);
      if (logo === null || cover === null) return res.status(400).json({ success: false, error: 'Pictures must be png, jpeg or webp and under 250 KB' });
      const [mine] = await pool.query(`SELECT created_at FROM pages WHERE created_by = ? ORDER BY created_at DESC`, [req.home.id]);
      if (mine.length >= 20) return res.status(429).json({ success: false, error: 'You have reached the limit of 20 pages' });
      if (mine.filter((x) => new Date(iso(x.created_at)).getTime() > Date.now() - 3600 * 1000).length >= 5) return res.status(429).json({ success: false, error: 'You are creating pages very fast. Please wait a little' });
      const id = crypto.randomUUID(), slug = await makeSlug(name), t = now();
      await pool.query(`INSERT INTO pages (id, slug, name, type, about, city, logo, cover, directory_visibility, join_mode, invite_token, link_on, layout, verified, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?)`, [id, slug, name, type, about, txt(b.city, 80), logo || null, cover || null, vis, joinMode, newToken(), startLayout, req.home.id, t]);
      await pool.query(`INSERT INTO page_members (id, page_id, profile_id, name, phone_key, phone_show, role, title, unit, sort_no, status, hide_phone, hide_family, added_by, created_at, joined_at)
        VALUES (?, ?, ?, ?, NULL, NULL, 'owner', '', '', 0, 'active', 0, 0, ?, ?, ?)`, [crypto.randomUUID(), id, req.home.id, req.home.display_name || 'Owner', req.home.id, t, t]);
      const p = await getPage(id);
      res.json({ success: true, data: pageOut(p, { you: youOut({ status: 'active', role: 'owner' }), suggested_titles: tpl ? tpl.titles : ['President', 'Secretary', 'Treasurer'], invite_token: p.invite_token, link_on: 1, share_url: `${API()}/p/${p.slug}?t=${p.invite_token}` }) });
    } catch (e) { console.error('pages create:', e.message); res.status(500).json({ success: false, error: 'Could not create the page' }); }
  });

  app.get('/api/pages/templates', (req, res) => {
    res.json({ success: true, data: TEMPLATES.map((t) => ({ key: t.key, name: t.name, type: t.type, suggested_titles: t.titles, directory_visibility: t.vis, join_mode: t.join, color: t.color, about: t.about })), presets: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v])), permissions: PERMS });
  });

  app.get('/api/pages/mine', requireAuth, async (req, res) => {
    try {
      await ready;
      const [rows] = await pool.query(`SELECT p.*, m.role AS my_role, m.status AS my_status, m.perms AS my_perms FROM page_members m JOIN pages p ON p.id = m.page_id WHERE m.profile_id = ? AND (p.deleted_at IS NULL OR m.role = 'owner') ORDER BY p.created_at DESC`, [req.home.id]);
      const out = [];
      for (const p of rows) {
        const me = { status: p.my_status, role: p.my_role, perms: p.my_perms };
        const c = await counts(p.id);
        const gone = p.deleted_at ? { deleted_at: iso(p.deleted_at), restore_until: new Date(new Date(iso(p.deleted_at)).getTime() + KEEP_DAYS * 86400000).toISOString() } : {};
        out.push(pageOut(p, { you: youOut(me), member_count: c.active, pending_count: can(me, 'requests') ? c.pending : 0, ...gone }));
      }
      res.json({ success: true, data: out });
    } catch (e) { console.error('pages mine:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ====================================================================================
  // JOIN with the shared link  (before the /:key routes)
  // ====================================================================================
  app.post('/api/pages/join', requireAuth, async (req, res) => {
    try {
      await ready; await groupsReady;
      const b = req.body || {};
      const p = await getPage(b.slug);
      if (!p) return res.status(404).json({ success: false, error: 'Page not found' });
      const tokenOk = !!p.link_on && same(p.invite_token, b.token);
      const row = await myRow(p.id, req.home.id);
      if (row && row.status === 'active') return res.json({ success: true, status: 'active', already: true, page: pageOut(p) });
      if (row && row.status === 'pending') return res.json({ success: true, status: 'pending', already: true, page: pageOut(p) });
      if (row && row.status === 'declined') return res.status(403).json({ success: false, error: 'The admins did not accept your request for this page' });
      const keys = await myKeys(req);
      let invited = row && row.status === 'invited' ? row : null;        // admin added a number that already had an account: bound to this profile
      let listed = null;                                                  // a listed number that had no account yet
      if (!invited && keys.size) {
        const [m] = await pool.query(`SELECT * FROM page_members WHERE page_id = ? AND status = 'invited' AND profile_id IS NULL AND phone_key IN (${[...keys].map(() => '?').join(',')}) LIMIT 1`, [p.id, ...keys]);
        listed = m[0] || null;
        if (listed && tokenOk) invited = listed;                          // a number match with no account needs the page link as well
      }
      const t = now();
      if (!invited && listed) {                                           // listed number but no valid link: becomes a request on the same row, so the admin sees one entry
        await pool.query(`UPDATE page_members SET profile_id = ?, status = 'pending' WHERE id = ?`, [req.home.id, listed.id]);
        for (const a of await adminsOf(p.id, 'requests')) await tell(a, req.home.id, `${req.home.display_name} asked to join ${p.name}`);
        return res.json({ success: true, status: 'pending', page: pageOut(p) });
      }
      if (invited) {
        await pool.query(`UPDATE page_members SET profile_id = ?, status = 'active', joined_at = ? WHERE id = ?`, [req.home.id, t, invited.id]);
        for (const a of await adminsOf(p.id, 'members')) if (a !== req.home.id) await tell(a, req.home.id, `${req.home.display_name} joined ${p.name}`);
        return res.json({ success: true, status: 'active', page: pageOut(p) });
      }
      if (p.join_mode === 'invite') return res.status(403).json({ success: false, error: 'This page is by invitation only. Ask an admin to add your phone number' });
      const [cnt] = await pool.query(`SELECT COUNT(*) AS n FROM page_members WHERE page_id = ?`, [p.id]);
      if (Number(cnt[0].n) >= MAX_MEMBERS) return res.status(409).json({ success: false, error: 'This page is full' });
      const status = p.join_mode === 'link' && tokenOk ? 'active' : 'pending';
      await pool.query(`INSERT INTO page_members (id, page_id, profile_id, name, phone_key, phone_show, role, title, unit, sort_no, status, hide_phone, hide_family, added_by, created_at, joined_at)
        VALUES (?, ?, ?, ?, ?, ?, 'member', '', '', 0, ?, 0, 0, ?, ?, ?)`, [crypto.randomUUID(), p.id, req.home.id, req.home.display_name || 'Member', keys.size ? [...keys][0] : null, null, status, req.home.id, t, status === 'active' ? t : null]);
      if (status === 'pending') for (const a of await adminsOf(p.id, 'requests')) await tell(a, req.home.id, `${req.home.display_name} asked to join ${p.name}`);
      res.json({ success: true, status, page: pageOut(p) });
    } catch (e) { console.error('pages join:', e.message); res.status(500).json({ success: false, error: 'Could not join' }); }
  });

  // ====================================================================================
  // ONE PAGE (anyone may see the name, logo, about; the directory follows the page's visibility)
  // ====================================================================================
  app.get('/api/pages/:key', optionalAuth, async (req, res) => {
    try {
      await ready;
      const p = await getPage(req.params.key);
      if (!p) return res.status(404).json({ success: false, error: 'Page not found' });
      const viewer = req.home || null;
      const row = viewer ? await myRow(p.id, viewer.id) : null;
      const c = await counts(p.id);
      const extra = { member_count: c.active, you: youOut(row), layout: readLayout(p), can_see_directory: canSeeDirectory(p, viewer, row) };
      if (can(row, 'requests')) extra.pending_count = c.pending;
      if (can(row, 'members')) extra.invited_count = c.invited;
      if (can(row, 'link')) Object.assign(extra, { invite_token: p.invite_token, link_on: p.link_on ? 1 : 0, share_url: `${API()}/p/${p.slug}?t=${p.invite_token}` });
      // does the link in this request open a door for this person?
      if (viewer && !row && req.query.t) {
        const tokenOk = !!p.link_on && same(p.invite_token, req.query.t);
        const keys = await myKeys(req);
        let listed = false;
        if (tokenOk && keys.size) { const [m] = await pool.query(`SELECT id FROM page_members WHERE page_id = ? AND status = 'invited' AND profile_id IS NULL AND phone_key IN (${[...keys].map(() => '?').join(',')}) LIMIT 1`, [p.id, ...keys]); listed = m.length > 0; }
        extra.invite = { link_ok: tokenOk, listed };
      }
      if (extra.can_see_directory) {
        const [ob] = await pool.query(`SELECT * FROM page_members WHERE page_id = ? AND status = 'active' AND title IS NOT NULL AND title <> '' ORDER BY sort_no ASC, created_at ASC LIMIT 50`, [p.id]);
        extra.office_bearers = await memberOut(ob, p, viewer, row);
      }
      res.json({ success: true, data: pageOut(p, extra) });
    } catch (e) { console.error('pages get:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.get('/api/pages/:key/members', optionalAuth, async (req, res) => {
    try {
      await ready;
      const p = await getPage(req.params.key);
      if (!p) return res.status(404).json({ success: false, error: 'Page not found' });
      const viewer = req.home || null;
      const row = viewer ? await myRow(p.id, viewer.id) : null;
      if (!canSeeDirectory(p, viewer, row)) return res.status(403).json({ success: false, error: 'Only members can see the directory of this page' });
      const want = String(req.query.status || 'active');
      const status = (want === 'invited' && can(row, 'members')) || (want === 'pending' && (can(row, 'requests') || can(row, 'members'))) ? want : 'active';
      const q = txt(req.query.q, 60).replace(/[%_\\]/g, '');
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50)), offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
      const where = [`page_id = ?`, `status = ?`]; const args = [p.id, status];
      if (q) { where.push(`(name LIKE ? OR unit LIKE ? OR title LIKE ?)`); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
      const [tot] = await pool.query(`SELECT COUNT(*) AS n FROM page_members WHERE ${where.join(' AND ')}`, args);
      const [rows] = await pool.query(`SELECT * FROM page_members WHERE ${where.join(' AND ')} ORDER BY name ASC, id ASC LIMIT ${limit} OFFSET ${offset}`, args);
      res.json({ success: true, total: Number(tot[0].n), data: await memberOut(rows, p, viewer, row) });
    } catch (e) { console.error('pages members:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ====================================================================================
  // ADMIN: edit page, link, members, requests, layout
  // ====================================================================================
  const adminOnly = async (req, res, ...need) => {
    await ready;
    const p = await getPage(req.params.id);
    if (!p) { res.status(404).json({ success: false, error: 'Page not found' }); return null; }
    const row = await myRow(p.id, req.home.id);
    if (!isAdminRow(row)) { res.status(403).json({ success: false, error: 'Only people who look after this page can do this' }); return null; }
    if (need.some((k) => !can(row, k))) { res.status(403).json({ success: false, error: 'You do not have permission for this. Ask the page owner' }); return null; }
    return { p, row };
  };
  const ownerOnly = async (req, res) => { const a = await adminOnly(req, res); if (!a) return null; if (a.row.role !== 'owner') { res.status(403).json({ success: false, error: 'Only the page owner can do this' }); return null; } return a; };

  app.put('/api/pages/:id', requireAuth, async (req, res) => {
    try {
      const b = req.body || {}; const sets = [], args = [];
      const needs = ['design']; if (b.directory_visibility !== undefined || b.join_mode !== undefined) needs.push('visibility');
      if (['name', 'type', 'about', 'city', 'logo', 'cover'].every((k) => b[k] === undefined)) needs.shift();
      const a = await adminOnly(req, res, ...needs); if (!a) return;
      if (b.name !== undefined) { const n = txt(b.name, 120); if (n.length < 2) return res.status(400).json({ success: false, error: 'Give your page a name' }); sets.push('name = ?'); args.push(n); }
      if (b.type !== undefined && TYPES.includes(b.type)) { sets.push('type = ?'); args.push(b.type); }
      if (b.about !== undefined) { sets.push('about = ?'); args.push(longTxt(b.about, 1000)); }
      if (b.city !== undefined) { sets.push('city = ?'); args.push(txt(b.city, 80)); }
      if (b.directory_visibility !== undefined && VISIBILITY.includes(b.directory_visibility)) { sets.push('directory_visibility = ?'); args.push(b.directory_visibility); }
      if (b.join_mode !== undefined && JOIN_MODES.includes(b.join_mode)) { sets.push('join_mode = ?'); args.push(b.join_mode); }
      for (const f of ['logo', 'cover']) if (b[f] !== undefined) { const v = cleanImage(b[f]); if (v === null) return res.status(400).json({ success: false, error: 'Pictures must be png, jpeg or webp and under 250 KB' }); sets.push(`${f} = ?`); args.push(v || null); }
      if (sets.length) await pool.query(`UPDATE pages SET ${sets.join(', ')} WHERE id = ?`, [...args, a.p.id]);
      res.json({ success: true, data: pageOut(await getPage(a.p.id)) });
    } catch (e) { console.error('pages edit:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // DELETE: the page disappears at once but is kept for KEEP_DAYS, so the owner can bring it back
  app.delete('/api/pages/:id', requireAuth, async (req, res) => {
    try {
      const a = await ownerOnly(req, res); if (!a) return;
      if (txt((req.body || {}).confirm, 120).toLowerCase() !== String(a.p.name).toLowerCase()) return res.status(400).json({ success: false, error: 'Type the page name to confirm' });
      await pool.query(`UPDATE pages SET deleted_at = ? WHERE id = ?`, [now(), a.p.id]);
      const [mem] = await pool.query(`SELECT profile_id FROM page_members WHERE page_id = ? AND status = 'active' AND profile_id IS NOT NULL AND profile_id <> ?`, [a.p.id, req.home.id]);
      for (const m of mem) await tell(m.profile_id, req.home.id, `${a.p.name} page was closed by its owner`);
      res.json({ success: true, restore_days: KEEP_DAYS });
    } catch (e) { console.error('pages delete:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  const purgePage = async (id) => {
    await pool.query(`DELETE FROM page_member_family WHERE member_id IN (SELECT id FROM page_members WHERE page_id = ?)`, [id]);
    await pool.query(`DELETE FROM page_members WHERE page_id = ?`, [id]);
    await pool.query(`DELETE FROM pages WHERE id = ?`, [id]);
  };
  const purgeOld = async () => {
    try {
      await ready;
      const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 23).replace('T', ' ');
      const [old] = await pool.query(`SELECT id FROM pages WHERE deleted_at IS NOT NULL AND deleted_at < ?`, [cutoff]);
      for (const o of old) await purgePage(o.id);
    } catch (e) { console.error('pages purge:', e.message); }
  };
  purgeOld(); setInterval(purgeOld, 6 * 3600 * 1000).unref();

  app.post('/api/pages/:id/restore', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM pages WHERE (id = ? OR slug = ?) AND deleted_at IS NOT NULL LIMIT 1`, [String(req.params.id), String(req.params.id)]);
      const p = r[0];
      const row = p ? await myRow(p.id, req.home.id) : null;
      if (!p || !row || row.role !== 'owner') return res.status(404).json({ success: false, error: 'Page not found' });
      if (new Date(iso(p.deleted_at)).getTime() < Date.now() - KEEP_DAYS * 86400000) { await purgePage(p.id); return res.status(410).json({ success: false, error: 'It has been more than 30 days, so the page was removed for good' }); }
      await pool.query(`UPDATE pages SET deleted_at = NULL WHERE id = ?`, [p.id]);
      res.json({ success: true, data: pageOut(await getPage(p.id)) });
    } catch (e) { console.error('pages restore:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // the share link: switch on / off, or make a new secret code (the old link stops working)
  app.post('/api/pages/:id/link', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'link'); if (!a) return;
      const action = String((req.body || {}).action || '');
      if (action === 'off') await pool.query(`UPDATE pages SET link_on = 0 WHERE id = ?`, [a.p.id]);
      else if (action === 'on') await pool.query(`UPDATE pages SET link_on = 1 WHERE id = ?`, [a.p.id]);
      else if (action === 'new') await pool.query(`UPDATE pages SET invite_token = ?, link_on = 1 WHERE id = ?`, [newToken(), a.p.id]);
      else return res.status(400).json({ success: false, error: 'Choose on, off or new' });
      const p = await getPage(a.p.id);
      res.json({ success: true, link_on: p.link_on ? 1 : 0, share_url: `${API()}/p/${p.slug}?t=${p.invite_token}` });
    } catch (e) { console.error('pages link:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // add people by name + phone number (one or many)
  app.post('/api/pages/:id/members', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'members'); if (!a) return;
      const list = Array.isArray((req.body || {}).members) ? req.body.members : [];
      if (!list.length) return res.status(400).json({ success: false, error: 'Add at least one name and phone number' });
      if (list.length > MAX_BULK) return res.status(400).json({ success: false, error: `Add up to ${MAX_BULK} people at a time` });
      const [cnt] = await pool.query(`SELECT COUNT(*) AS n FROM page_members WHERE page_id = ?`, [a.p.id]);
      if (Number(cnt[0].n) + list.length > MAX_MEMBERS) return res.status(409).json({ success: false, error: 'This page is full' });
      const items = list.map((m, i) => ({ i, name: txt(m && m.name, 120), key: phoneKey(m && m.phone), show: phoneShow(m && m.phone), unit: txt(m && m.unit, 60), title: txt(m && m.title, 60) }));
      const skipped = []; const good = []; const seenKeys = new Set();
      for (const m of items) {
        if (!m.name) { skipped.push({ row: m.i + 1, reason: 'Name is missing' }); continue; }
        if (!m.key) { skipped.push({ row: m.i + 1, name: m.name, reason: 'Phone number looks wrong' }); continue; }
        if (seenKeys.has(m.key)) { skipped.push({ row: m.i + 1, name: m.name, reason: 'Number is repeated in your list' }); continue; }
        seenKeys.add(m.key); good.push(m);
      }
      const [have] = good.length ? await pool.query(`SELECT phone_key FROM page_members WHERE page_id = ? AND phone_key IN (${good.map(() => '?').join(',')})`, [a.p.id, ...good.map((g) => g.key)]) : [[]];
      const haveSet = new Set(have.map((h) => h.phone_key));
      const accounts = await accountsByKeys(good.map((g) => g.key));
      const t = now(); let added = 0; let notified = 0;
      for (const m of good) {
        if (haveSet.has(m.key)) { skipped.push({ row: m.i + 1, name: m.name, reason: 'Already on this page' }); continue; }
        const acc = accounts.get(m.key) || null;
        const [dup] = acc ? await pool.query(`SELECT id FROM page_members WHERE page_id = ? AND profile_id = ? LIMIT 1`, [a.p.id, acc]) : [[]];
        if (dup.length) { skipped.push({ row: m.i + 1, name: m.name, reason: 'Already on this page' }); continue; }
        await pool.query(`INSERT INTO page_members (id, page_id, profile_id, name, phone_key, phone_show, role, title, unit, sort_no, status, hide_phone, hide_family, added_by, created_at, joined_at)
          VALUES (?, ?, ?, ?, ?, ?, 'member', ?, ?, 0, 'invited', 0, 0, ?, ?, NULL)`, [crypto.randomUUID(), a.p.id, acc, m.name, m.key, m.show, m.title, m.unit, req.home.id, t]);
        added++;
        if (acc && acc !== req.home.id) { notified++; await tell(acc, req.home.id, `${req.home.display_name} invited you to ${a.p.name}. Open the page to join`); }
      }
      res.json({ success: true, added, notified, skipped });
    } catch (e) { console.error('pages add members:', e.message); res.status(500).json({ success: false, error: 'Could not add members' }); }
  });

  app.put('/api/pages/:id/members/:mid', requireAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const touchesRole = b.role !== undefined || b.preset !== undefined || b.perms !== undefined;
      const a = touchesRole ? await ownerOnly(req, res) : await adminOnly(req, res, 'members'); if (!a) return;
      const [r] = await pool.query(`SELECT * FROM page_members WHERE id = ? AND page_id = ? LIMIT 1`, [String(req.params.mid), a.p.id]);
      const m = r[0]; if (!m) return res.status(404).json({ success: false, error: 'Member not found' });
      const sets = [], args = [];
      if (b.name !== undefined) { const n = txt(b.name, 120); if (!n) return res.status(400).json({ success: false, error: 'Name is missing' }); sets.push('name = ?'); args.push(n); }
      if (b.title !== undefined) { sets.push('title = ?'); args.push(txt(b.title, 60)); }
      if (b.unit !== undefined) { sets.push('unit = ?'); args.push(txt(b.unit, 60)); }
      if (b.sort_no !== undefined) { sets.push('sort_no = ?'); args.push(Math.min(9999, Math.max(0, parseInt(b.sort_no, 10) || 0))); }
      if (touchesRole) {
        if (m.role === 'owner') return res.status(403).json({ success: false, error: 'The owner role can only be handed to someone else' });
        const role = b.role !== undefined ? b.role : 'admin';
        if (!['admin', 'member', 'owner'].includes(role)) return res.status(400).json({ success: false, error: 'Role must be admin, member or owner' });
        if (role === 'owner') {
          if (m.status !== 'active' || !m.profile_id) return res.status(409).json({ success: false, error: 'Ownership can go only to a joined member' });
          await pool.query(`UPDATE page_members SET role = 'admin', perms = ? WHERE id = ?`, [PERMS.join(','), a.row.id]);
          sets.push('role = ?', 'perms = ?'); args.push('owner', null);
        } else if (role === 'admin') {
          if (m.status !== 'active' || !m.profile_id) return res.status(409).json({ success: false, error: 'Only a person who has joined can look after the page' });
          let list;
          if (Array.isArray(b.perms)) list = [...new Set(b.perms.map(String))].filter((k) => PERMS.includes(k));
          else if (b.preset !== undefined) { if (!PRESETS[b.preset]) return res.status(400).json({ success: false, error: 'Unknown preset' }); list = PRESETS[b.preset]; }
          else list = m.role === 'admin' && m.perms ? String(m.perms).split(',') : PRESETS.full;
          if (!list.length) return res.status(400).json({ success: false, error: 'Choose at least one thing this person can do, or make them a normal member' });
          sets.push('role = ?', 'perms = ?'); args.push('admin', list.join(','));
          if (m.role !== 'admin') await tell(m.profile_id, req.home.id, `${req.home.display_name} asked you to help look after ${a.p.name}`);
        } else { sets.push('role = ?', 'perms = ?'); args.push('member', null); }
      }
      if (sets.length) await pool.query(`UPDATE page_members SET ${sets.join(', ')} WHERE id = ?`, [...args, m.id]);
      res.json({ success: true });
    } catch (e) { console.error('pages edit member:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.delete('/api/pages/:id/members/:mid', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'members'); if (!a) return;
      const [r] = await pool.query(`SELECT * FROM page_members WHERE id = ? AND page_id = ? LIMIT 1`, [String(req.params.mid), a.p.id]);
      const m = r[0]; if (!m) return res.status(404).json({ success: false, error: 'Member not found' });
      if (m.role === 'owner') return res.status(403).json({ success: false, error: 'The owner cannot be removed' });
      if (m.role === 'admin' && a.row.role !== 'owner') return res.status(403).json({ success: false, error: 'Only the owner can remove someone who helps with the page' });
      await pool.query(`DELETE FROM page_member_family WHERE member_id = ?`, [m.id]);
      await pool.query(`DELETE FROM page_members WHERE id = ?`, [m.id]);
      res.json({ success: true });
    } catch (e) { console.error('pages remove member:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.post('/api/pages/:id/requests/:mid', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'requests'); if (!a) return;
      const [r] = await pool.query(`SELECT * FROM page_members WHERE id = ? AND page_id = ? AND status = 'pending' LIMIT 1`, [String(req.params.mid), a.p.id]);
      const m = r[0]; if (!m) return res.status(404).json({ success: false, error: 'Request not found' });
      const action = String((req.body || {}).action || '');
      if (action === 'approve') {
        await pool.query(`UPDATE page_members SET status = 'active', joined_at = ? WHERE id = ?`, [now(), m.id]);
        await tell(m.profile_id, req.home.id, `You are now a member of ${a.p.name}`);
      } else if (action === 'decline') await pool.query(`UPDATE page_members SET status = 'declined' WHERE id = ?`, [m.id]);
      else return res.status(400).json({ success: false, error: 'Choose approve or decline' });
      res.json({ success: true });
    } catch (e) { console.error('pages request:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.put('/api/pages/:id/layout', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'design'); if (!a) return;
      const c = cleanLayout((req.body || {}).layout);
      if (c.error) return res.status(400).json({ success: false, error: c.error });
      await pool.query(`UPDATE pages SET layout = ? WHERE id = ?`, [JSON.stringify(c.layout), a.p.id]);
      res.json({ success: true, layout: c.layout });
    } catch (e) { console.error('pages layout:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // the directory as a spreadsheet (admins only). Cells that start with = + - @ are made safe for Excel.
  app.get('/api/pages/:id/export.csv', requireAuth, async (req, res) => {
    try {
      const a = await adminOnly(req, res, 'members'); if (!a) return;
      const [rows] = await pool.query(`SELECT * FROM page_members WHERE page_id = ? ORDER BY status ASC, name ASC`, [a.p.id]);
      const cell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
      const lines = [['Name', 'Phone', 'Unit', 'Role', 'Title', 'Status'].map(cell).join(',')];
      rows.forEach((m) => lines.push([m.name, m.phone_show, m.unit, m.role, m.title, m.status].map(cell).join(',')));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${a.p.slug}-directory.csv"` });
      res.send('\ufeff' + lines.join('\r\n'));
    } catch (e) { console.error('pages export:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ====================================================================================
  // ME on a page: privacy and the relatives shown beside my name; leave
  // ====================================================================================
  const meOnPage = async (req, res, statuses = ['active']) => {
    await ready;
    const p = await getPage(req.params.id);
    if (!p) { res.status(404).json({ success: false, error: 'Page not found' }); return null; }
    const row = await myRow(p.id, req.home.id);
    if (!row || !statuses.includes(row.status)) { res.status(404).json({ success: false, error: 'You are not on this page' }); return null; }
    return { p, row };
  };

  app.get('/api/pages/:id/me', requireAuth, async (req, res) => {
    try {
      const x = await meOnPage(req, res); if (!x) return;
      const fam = await collectFamily(pool, [req.home.id]); fam.delete(req.home.id);
      const prof = await profilesById([...fam]);
      const [rt] = await pool.query(`SELECT related_profile_id, relation_type FROM profile_relations WHERE owner_profile_id = ?`, [req.home.id]);
      const rel = new Map(rt.map((r) => [r.related_profile_id, r.relation_type]));
      const [chosen] = await pool.query(`SELECT relative_profile_id FROM page_member_family WHERE member_id = ?`, [x.row.id]);
      const set = new Set(chosen.map((c) => c.relative_profile_id));
      res.json({ success: true, data: { status: x.row.status, role: x.row.role, unit: x.row.unit || '', hide_phone: x.row.hide_phone ? 1 : 0, hide_family: x.row.hide_family ? 1 : 0,
        family_choices: [...prof.values()].map((f) => ({ id: f.id, name: f.display_name, relation: rel.get(f.id) || '', shown: set.has(f.id) })) } });
    } catch (e) { console.error('pages me:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.put('/api/pages/:id/me', requireAuth, async (req, res) => {
    try {
      const x = await meOnPage(req, res); if (!x) return;
      const b = req.body || {}; const sets = [], args = [];
      if (b.hide_phone !== undefined) { sets.push('hide_phone = ?'); args.push(b.hide_phone ? 1 : 0); }
      if (b.hide_family !== undefined) { sets.push('hide_family = ?'); args.push(b.hide_family ? 1 : 0); }
      if (b.unit !== undefined) { sets.push('unit = ?'); args.push(txt(b.unit, 60)); }
      if (sets.length) await pool.query(`UPDATE page_members SET ${sets.join(', ')} WHERE id = ?`, [...args, x.row.id]);
      if (Array.isArray(b.family_ids)) {
        const fam = await collectFamily(pool, [req.home.id]);
        const ids = [...new Set(b.family_ids.map(String))].filter((i) => i !== req.home.id && fam.has(i)).slice(0, 30);
        await pool.query(`DELETE FROM page_member_family WHERE member_id = ?`, [x.row.id]);
        for (const i of ids) await pool.query(`INSERT INTO page_member_family (member_id, relative_profile_id) VALUES (?, ?)`, [x.row.id, i]);
      }
      res.json({ success: true });
    } catch (e) { console.error('pages me save:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // leave a page, or say no to an invitation
  app.post('/api/pages/:id/leave', requireAuth, async (req, res) => {
    try {
      const x = await meOnPage(req, res, ['active', 'invited', 'pending']); if (!x) return;
      if (x.row.role === 'owner') return res.status(409).json({ success: false, error: 'You own this page. Hand it to another member, or delete the page' });
      await pool.query(`DELETE FROM page_member_family WHERE member_id = ?`, [x.row.id]);
      await pool.query(`DELETE FROM page_members WHERE id = ?`, [x.row.id]);
      res.json({ success: true });
    } catch (e) { console.error('pages leave:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ====================================================================================
  // PICTURES and the SHARE LINK (no login: WhatsApp's preview fetcher opens these)
  // ====================================================================================
  for (const field of ['logo', 'cover']) {
    app.get(`/api/pages/:key/${field}`, async (req, res) => {
      try {
        await ready;
        const p = await getPage(req.params.key);
        const m = p && /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(p[field] || '');
        if (!m) return res.status(404).end();
        res.set({ 'Content-Type': `image/${m[1]}`, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
        res.send(Buffer.from(m[2], 'base64'));
      } catch (e) { console.error('pages image:', e.message); res.status(500).end(); }
    });
  }

  app.get('/p/:slug', async (req, res) => {
    try {
      await ready;
      const p = await getPage(req.params.slug);
      if (!p) return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><title>Page not found</title><p>This ClanDeck page was not found.</p>');
      const c = await counts(p.id);
      const target = `${SITE()}/page/${encodeURIComponent(p.slug)}${req.query.t ? `?t=${encodeURIComponent(String(req.query.t).slice(0, 40))}` : ''}`;
      const desc = `${p.type === 'other' ? 'Page' : p.type.charAt(0).toUpperCase() + p.type.slice(1)}${p.city ? ' · ' + p.city : ''} · ${c.active} member${c.active === 1 ? '' : 's'} · ClanDeck`;
      const img = p.logo ? imgUrl(p, 'logo') : '';
      res.set({ 'Cache-Control': 'public, max-age=60' });
      res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.name)} | ClanDeck</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:type" content="website"><meta property="og:site_name" content="ClanDeck">
<meta property="og:title" content="${esc(p.name)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(`${API()}/p/${p.slug}`)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}<meta name="twitter:card" content="summary">
<meta http-equiv="refresh" content="0; url=${esc(target)}"></head>
<body style="font-family:sans-serif;padding:24px"><p>Opening <b>${esc(p.name)}</b> on ClanDeck…</p><p><a href="${esc(target)}">Tap here if it does not open</a></p>
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')});</script></body></html>`);
    } catch (e) { console.error('pages share:', e.message); res.status(500).type('text').send('Something went wrong'); }
  });
};