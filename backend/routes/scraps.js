// SCRAP WALL: short text messages (up to 280 letters, emoji welcome) that family and friends leave on someone's wall.
//   * who may WRITE: the owner, the owner's family, and friends (people in one of the owner's groups, or who have the owner in one of theirs)
//   * who may READ:  the same people, and also any logged-in member when the profile is Public
//   * delete: the writer can delete their own scrap, the wall's owner can delete any scrap on their wall
//   * APPROVAL: a scrap from someone else is 'waiting' (seen only by the writer and the wall's owner) until the owner picks
//     Post public / Post private / Remove. Family (if the owner's switch is on) and people the owner marked 'always post' skip the wait.
//   * ATTACHMENTS: one photo (resized on the phone, up to 512 KB), handwritten note (PNG, up to 300 KB), GIF (up to 256 KB) or voice note (up to 30 seconds) per scrap, kept in the same bucket;
//     the file is shown only to people who may see that scrap
//   * REPLIES: on a public scrap anyone who can read the wall may reply; on a private one only the writer and the owner
//   * the owner gets one bell message per writer ("X wrote on your scrap wall"), not one per scrap
const crypto = require('crypto');

module.exports = function scraps(app, { pool, requireAuth, groupsReady, collectFamily, notifyPerson, groupMemberOut, storage }) {
  const MAX_LEN = 280;
  const MAX_PER_HOUR = 20;       // per writer
  const SHOW = 100;              // newest scraps shown
  const MAX_PHOTO = 512 * 1024, MAX_INK = 300 * 1024, MAX_GIF = 256 * 1024, MAX_VOICE = 400 * 1024, MAX_VOICE_SECONDS = 30;
  const MAX_ATT_TOTAL = 50 * 1024 * 1024;   // per writer

  const ready = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_scraps (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        wall_profile_id VARCHAR(64) NOT NULL,
        author_profile_id VARCHAR(64) NOT NULL,
        body VARCHAR(400) NOT NULL,
        created_at DATETIME(3) NULL
      )`);
      try { await pool.query(`ALTER TABLE profile_scraps ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'public'`); } catch { /* already there */ }
      for (const c of ['att_kind VARCHAR(6) NULL', 'att_key VARCHAR(160) NULL', 'att_mime VARCHAR(40) NULL', 'att_bytes INT NOT NULL DEFAULT 0', 'att_seconds DECIMAL(5,1) NULL']) { try { await pool.query(`ALTER TABLE profile_scraps ADD COLUMN ${c}`); } catch { /* already there */ } }
      await pool.query(`CREATE TABLE IF NOT EXISTS scrap_replies (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        scrap_id VARCHAR(36) NOT NULL,
        author_profile_id VARCHAR(64) NOT NULL,
        body VARCHAR(400) NOT NULL,
        created_at DATETIME(3) NULL
      )`);
      try { await pool.query(`ALTER TABLE scrap_replies ADD COLUMN visibility VARCHAR(10) NOT NULL DEFAULT 'public'`); } catch { /* already there */ }
      await pool.query(`CREATE TABLE IF NOT EXISTS scrap_trust (
        owner_profile_id VARCHAR(64) NOT NULL,
        writer_profile_id VARCHAR(64) NOT NULL,
        created_at DATETIME(3) NULL,
        PRIMARY KEY (owner_profile_id, writer_profile_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS scrap_settings (
        profile_id VARCHAR(64) NOT NULL PRIMARY KEY,
        auto_family TINYINT NOT NULL DEFAULT 1
      )`);
      for (const ix of [`CREATE INDEX idx_sr_scrap ON scrap_replies (scrap_id)`, `CREATE INDEX idx_ps_wall ON profile_scraps (wall_profile_id)`, `CREATE INDEX idx_ps_author ON profile_scraps (author_profile_id)`]) { try { await pool.query(ix); } catch { /* already there */ } }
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

  const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8;
  const isPng = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isGif = (b) => b.slice(0, 4).toString('latin1') === 'GIF8';
  const isWebm = (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  const isMp4 = (b) => b.length > 12 && b.slice(4, 8).toString('latin1') === 'ftyp';
  const isOgg = (b) => b.slice(0, 4).toString('latin1') === 'OggS';
  // checks the attachment the phone sent: { kind: 'photo'|'gif'|'voice', data: 'data:...;base64,...', seconds }  -> { kind, buf, mime, ext, seconds } or { error }
  const readAttachment = (a) => {
    if (!a || typeof a !== 'object') return null;
    const m = /^data:([a-z]+\/[a-z0-9.+-]+)(?:;codecs=[^;,]+)?;base64,([A-Za-z0-9+/=]+)$/.exec(String(a.data || ''));
    if (!m) return { error: 'That file is not supported' };
    const mime = m[1];
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length) return { error: 'That file is empty' };
    if (a.kind === 'photo') {
      if (mime !== 'image/jpeg' || !isJpeg(buf)) return { error: 'The picture is not valid' };
      if (buf.length > MAX_PHOTO) return { error: 'The picture is too big. Pictures can be up to 512 KB' };
      return { kind: 'photo', buf, mime, ext: 'jpg' };
    }
    if (a.kind === 'ink') {
      if (mime !== 'image/png' || !isPng(buf)) return { error: 'The handwriting picture is not valid' };
      if (buf.length > MAX_INK) return { error: 'The handwriting is too big. Please write a little less' };
      return { kind: 'ink', buf, mime, ext: 'png' };
    }
    if (a.kind === 'gif') {
      if (mime !== 'image/gif' || !isGif(buf)) return { error: 'That is not a GIF' };
      if (buf.length > MAX_GIF) return { error: 'The GIF is too big. GIFs can be up to 256 KB' };
      return { kind: 'gif', buf, mime, ext: 'gif' };
    }
    if (a.kind === 'voice') {
      const ext = mime === 'audio/webm' && isWebm(buf) ? 'webm' : mime === 'audio/mp4' && isMp4(buf) ? 'm4a' : (mime === 'audio/ogg' || mime === 'application/ogg') && isOgg(buf) ? 'ogg' : '';
      if (!ext) return { error: 'That voice note type is not supported' };
      if (buf.length > MAX_VOICE) return { error: 'The voice note is too big. Voice notes can be up to 30 seconds' };
      let seconds = Number(a.seconds);
      if (!Number.isFinite(seconds) || seconds <= 0) seconds = null;
      if (seconds !== null && seconds > MAX_VOICE_SECONDS + 1) return { error: 'Voice notes can be up to 30 seconds' };
      return { kind: 'voice', buf, mime: ext === 'm4a' ? 'audio/mp4' : ext === 'ogg' ? 'audio/ogg' : 'audio/webm', ext, seconds };
    }
    return { error: 'That file is not supported' };
  };
  const attOut = (r) => (r.att_kind ? { kind: r.att_kind, url: `/api/scraps/file/${r.id}`, seconds: r.att_seconds === null || r.att_seconds === undefined ? null : Number(r.att_seconds) } : null);
  const describe = (kind) => (kind === 'photo' ? 'a photo' : kind === 'ink' ? 'a handwritten note' : kind === 'gif' ? 'a GIF' : 'a voice note');
  const MAX_REPLY_SHOW = 30;
  const autoFamily = async (ownerId) => { const [r] = await pool.query(`SELECT auto_family FROM scrap_settings WHERE profile_id = ? LIMIT 1`, [ownerId]); return r.length ? !!Number(r[0].auto_family) : true; };
  const peopleById = async (ids) => {
    const byId = new Map();
    ids = [...new Set(ids)];
    if (!ids.length) return byId;
    const [ps] = await pool.query(`SELECT id, display_name, nickname, gender, photo_compressed_url, photo_url, is_claimed, owner_user_id FROM profiles WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    ps.forEach((p) => byId.set(p.id, groupMemberOut(p)));
    return byId;
  };
  const who = (byId, id) => byId.get(id) || { id, display_name: 'Someone', photo_url: '' };
  const preview = (t) => [...t].slice(0, 60).join('') + ([...t].length > 60 ? '…' : '');

  app.get('/api/scraps', requireAuth, async (req, res) => {
    try {
      await ready;
      const wall = String(req.query.profile_id || req.home.id);
      const rel = await relationTo(req.home.id, wall);
      const canWrite = rel !== 'none';
      if (!canWrite && !(await isOpen(wall))) return res.status(403).json({ success: false, error: 'That wall is private' });
      const [rows] = rel === 'owner'
        ? await pool.query(`SELECT * FROM profile_scraps WHERE wall_profile_id = ? AND status <> 'removed' ORDER BY created_at DESC, id DESC LIMIT ${SHOW}`, [wall])
        : await pool.query(`SELECT * FROM profile_scraps WHERE wall_profile_id = ? AND (status = 'public' OR author_profile_id = ?) ORDER BY created_at DESC, id DESC LIMIT ${SHOW}`, [wall, req.home.id]);
      let reps = [];
      if (rows.length) {
        const [rr] = await pool.query(`SELECT * FROM scrap_replies WHERE scrap_id IN (${rows.map(() => '?').join(',')}) ORDER BY created_at ASC, id ASC`, rows.map((r) => r.id));
        reps = rr;
      }
      const byId = await peopleById([...rows.map((r) => r.author_profile_id), ...reps.map((r) => r.author_profile_id)]);
      const repliesOf = new Map();
      const scrapAuthor = new Map(rows.map((r) => [r.id, r.author_profile_id]));
      // a private reply is seen only by whoever wrote it, the scrap's writer and the wall's owner
      reps.forEach((r) => {
        if ((r.visibility || 'public') === 'private' && rel !== 'owner' && r.author_profile_id !== req.home.id && scrapAuthor.get(r.scrap_id) !== req.home.id) return;
        if (!repliesOf.has(r.scrap_id)) repliesOf.set(r.scrap_id, []); repliesOf.get(r.scrap_id).push(r);
      });
      const out = {
        success: true, can_write: canWrite, mine: rel === 'owner',
        data: rows.map((r) => {
          const list = (repliesOf.get(r.id) || []);
          const mineOrOwner = rel === 'owner' || r.author_profile_id === req.home.id;
          const canReply = canWrite && (r.status === 'public' || (r.status === 'private' && mineOrOwner));
          return {
            id: r.id, body: r.body, attachment: attOut(r), status: r.status || 'public', created_at: iso(r.created_at), author: who(byId, r.author_profile_id),
            can_delete: mineOrOwner, is_mine: r.author_profile_id === req.home.id, can_reply: canReply, reply_count: list.length,
            replies: list.slice(-MAX_REPLY_SHOW).map((x) => ({ id: x.id, body: x.body, visibility: x.visibility || 'public', created_at: iso(x.created_at), author: who(byId, x.author_profile_id), can_delete: rel === 'owner' || x.author_profile_id === req.home.id })),
          };
        }),
      };
      if (rel === 'owner') {
        out.settings = { auto_family: await autoFamily(wall) };
        const [tr] = await pool.query(`SELECT writer_profile_id FROM scrap_trust WHERE owner_profile_id = ? ORDER BY created_at DESC`, [wall]);
        const tb = await peopleById(tr.map((t) => t.writer_profile_id));
        out.trusted = tr.map((t) => who(tb, t.writer_profile_id));
      }
      res.json(out);
    } catch (e) { console.error('scraps list:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.post('/api/scraps', requireAuth, async (req, res) => {
    try {
      await ready;
      const b = req.body || {};
      const wall = String(b.profile_id || req.home.id);
      const body = cleanBody(b.body);
      const att = b.attachment ? readAttachment(b.attachment) : null;
      if (att && att.error) return res.status(400).json({ success: false, error: att.error });
      if (!body && !att) return res.status(400).json({ success: false, error: 'Write something first' });
      if ([...body].length > MAX_LEN) return res.status(400).json({ success: false, error: `Scraps can be up to ${MAX_LEN} letters` });
      const rel = await relationTo(req.home.id, wall);
      if (rel === 'none') return res.status(403).json({ success: false, error: 'Only family and friends can write on this wall' });
      if (att) {
        const [tot] = await pool.query(`SELECT COALESCE(SUM(att_bytes), 0) AS s FROM profile_scraps WHERE author_profile_id = ?`, [req.home.id]);
        if (Number(tot[0].s) + att.buf.length > MAX_ATT_TOTAL) return res.status(400).json({ success: false, error: 'Your scrap picture space is full. Delete some old scraps first' });
      }
      const [mine] = await pool.query(`SELECT created_at, wall_profile_id, body FROM profile_scraps WHERE author_profile_id = ? ORDER BY created_at DESC LIMIT ${MAX_PER_HOUR}`, [req.home.id]);
      const hourAgo = Date.now() - 3600 * 1000;
      if (mine.length >= MAX_PER_HOUR && new Date(iso(mine[mine.length - 1].created_at)).getTime() > hourAgo) return res.status(429).json({ success: false, error: 'You are writing very fast. Please wait a little.' });
      if (!att && mine[0] && mine[0].wall_profile_id === wall && mine[0].body === body && new Date(iso(mine[0].created_at)).getTime() > Date.now() - 60 * 1000) return res.status(409).json({ success: false, error: 'You just wrote that' });
      // does it need the owner's OK?
      let status = 'public';
      if (rel !== 'owner') {
        status = 'waiting';
        if (rel === 'family' && await autoFamily(wall)) status = 'public';
        else { const [t] = await pool.query(`SELECT 1 FROM scrap_trust WHERE owner_profile_id = ? AND writer_profile_id = ? LIMIT 1`, [wall, req.home.id]); if (t.length) status = 'public'; }
      }
      const id = crypto.randomUUID();
      const t = now();
      let key = null;
      if (att) { key = `${req.home.id}/scrap/${id}.${att.ext}`; await storage.put(key, att.buf, att.mime); }
      await pool.query(`INSERT INTO profile_scraps (id, wall_profile_id, author_profile_id, body, status, created_at, att_kind, att_key, att_mime, att_bytes, att_seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, wall, req.home.id, body, status, t, att ? att.kind : null, key, att ? att.mime : null, att ? att.buf.length : 0, att ? (att.seconds === undefined ? null : att.seconds) : null]);
      if (wall !== req.home.id) {
        try {
          if (status === 'public') {
            await pool.query(`DELETE FROM profile_notifications WHERE to_profile_id = ? AND from_profile_id = ? AND kind = 'info' AND message LIKE '%wrote on your scrap wall%'`, [wall, req.home.id]);
            await notifyPerson(wall, req.home.id, 'info', { message: body ? `${req.home.display_name} wrote on your scrap wall: “${preview(body)}”` : `${req.home.display_name} sent ${describe(att.kind)} to your scrap wall` });
          } else {
            await notifyPerson(wall, req.home.id, 'info', { message: body ? `${req.home.display_name} wrote on your scrap wall and it is waiting for your OK: “${preview(body)}”` : `${req.home.display_name} sent ${describe(att.kind)} to your scrap wall and it is waiting for your OK` });
          }
        } catch (e) { console.error('scrap notice:', e.message); }
      }
      res.json({ success: true, data: { id, body, attachment: att ? { kind: att.kind, url: `/api/scraps/file/${id}`, seconds: att.seconds === undefined ? null : att.seconds } : null, status, created_at: iso(t), author: groupMemberOut({ ...req.home, photo_compressed_url: req.home.photo_compressed_url, photo_url: req.home.photo_url }), can_delete: true, is_mine: true, can_reply: status === 'public' || rel === 'owner', reply_count: 0, replies: [] } });
    } catch (e) { console.error('scraps write:', e.message); res.status(500).json({ success: false, error: 'Could not post' }); }
  });

  // the wall's owner decides: { action: 'public' | 'private' | 'remove', always: true }  (always = from now on post this person's scraps without asking)
  app.post('/api/scraps/:id/decide', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_scraps WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const s = r[0];
      if (!s || s.wall_profile_id !== req.home.id) return res.status(404).json({ success: false, error: 'Not found' });
      const action = String((req.body || {}).action || '');
      if (!['public', 'private', 'remove'].includes(action)) return res.status(400).json({ success: false, error: 'Choose public, private or remove' });
      const was = s.status || 'public';
      if (was === 'removed') return res.status(404).json({ success: false, error: 'Not found' });
      if (action === 'remove' && was !== 'waiting') return res.status(400).json({ success: false, error: 'Use delete for a scrap that is already posted' });
      const next = action === 'remove' ? 'removed' : action;
      await pool.query(`UPDATE profile_scraps SET status = ? WHERE id = ?`, [next, s.id]);
      if (action === 'public' && (req.body || {}).always && s.author_profile_id !== req.home.id) {
        try { await pool.query(`INSERT INTO scrap_trust (owner_profile_id, writer_profile_id, created_at) VALUES (?, ?, ?)`, [req.home.id, s.author_profile_id, now()]); } catch { /* already trusted */ }
      }
      if (was === 'waiting' && s.author_profile_id !== req.home.id) {
        try {
          const msg = next === 'removed' ? `${req.home.display_name} did not post your scrap on their wall` : `${req.home.display_name} posted your scrap on their wall`;
          await notifyPerson(s.author_profile_id, req.home.id, 'info', { message: msg });
        } catch (e) { console.error('scrap notice:', e.message); }
      }
      res.json({ success: true, status: next });
    } catch (e) { console.error('scraps decide:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.delete('/api/scraps/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_scraps WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const s = r[0];
      if (!s || (s.author_profile_id !== req.home.id && s.wall_profile_id !== req.home.id)) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query(`DELETE FROM scrap_replies WHERE scrap_id = ?`, [s.id]);
      await pool.query(`DELETE FROM profile_scraps WHERE id = ?`, [s.id]);
      if (s.att_key) { try { await storage.del(s.att_key); } catch { /* already gone */ } }
      res.json({ success: true });
    } catch (e) { console.error('scraps delete:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ---- the attachment itself. <img> and <audio> cannot send a header, so the login token may come as ?token=
  app.get('/api/scraps/file/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_scraps WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const x = r[0];
      if (!x || !x.att_key) return res.status(404).end();
      const rel = await relationTo(req.home.id, x.wall_profile_id);
      const st = x.status || 'public';
      const mayRead = rel !== 'none' || await isOpen(x.wall_profile_id);
      const seen = rel === 'owner' ? true : (mayRead && st === 'public') || x.author_profile_id === req.home.id;
      if (!seen) return res.status(404).end();
      const range = x.att_kind === 'voice' && /^bytes=\d*-\d*$/.test(String(req.headers.range || '')) ? String(req.headers.range) : undefined;
      const out = await storage.get(x.att_key, range);
      const headers = { 'Content-Type': x.att_mime, 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' };
      if (out.length !== undefined && out.length !== null) headers['Content-Length'] = out.length;
      if (range && out.contentRange) { headers['Content-Range'] = out.contentRange; res.status(206); }
      res.set(headers);
      if (!res.get('Access-Control-Allow-Origin')) res.set('Access-Control-Allow-Origin', '*');
      if (Buffer.isBuffer(out.body)) res.end(out.body); else out.body.pipe(res);
    } catch (e) { res.status(404).end(); }
  });

  // ---- replies
  app.post('/api/scraps/:id/replies', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_scraps WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const s = r[0];
      if (!s) return res.status(404).json({ success: false, error: 'Not found' });
      const rel = await relationTo(req.home.id, s.wall_profile_id);
      const mineOrOwner = rel === 'owner' || s.author_profile_id === req.home.id;
      const st = s.status || 'public';
      if (rel === 'none' || !(st === 'public' || (st === 'private' && mineOrOwner))) return res.status(403).json({ success: false, error: 'You cannot reply here' });
      const body = cleanBody((req.body || {}).body);
      if (!body) return res.status(400).json({ success: false, error: 'Write something first' });
      if ([...body].length > MAX_LEN) return res.status(400).json({ success: false, error: `Replies can be up to ${MAX_LEN} letters` });
      const [recent] = await pool.query(`SELECT created_at, scrap_id, body FROM scrap_replies WHERE author_profile_id = ? ORDER BY created_at DESC LIMIT ${MAX_PER_HOUR}`, [req.home.id]);
      if (recent.length >= MAX_PER_HOUR && new Date(iso(recent[recent.length - 1].created_at)).getTime() > Date.now() - 3600 * 1000) return res.status(429).json({ success: false, error: 'You are writing very fast. Please wait a little.' });
      if (recent[0] && recent[0].scrap_id === s.id && recent[0].body === body && new Date(iso(recent[0].created_at)).getTime() > Date.now() - 60 * 1000) return res.status(409).json({ success: false, error: 'You just wrote that' });
      const id = crypto.randomUUID(); const t = now();
      const vis = (req.body || {}).private ? 'private' : 'public';
      await pool.query(`INSERT INTO scrap_replies (id, scrap_id, author_profile_id, body, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?)`, [id, s.id, req.home.id, body, vis, t]);
      // tell the scrap's writer and the wall's owner (not the replier)
      for (const to of new Set([s.author_profile_id, s.wall_profile_id])) {
        if (to === req.home.id) continue;
        try { await notifyPerson(to, req.home.id, 'info', { message: `${req.home.display_name} replied on ${to === s.wall_profile_id && to !== s.author_profile_id ? 'your scrap wall' : 'your scrap'}: “${preview(body)}”` }); } catch (e) { console.error('reply notice:', e.message); }
      }
      res.json({ success: true, data: { id, body, visibility: vis, created_at: iso(t), author: groupMemberOut({ ...req.home, photo_compressed_url: req.home.photo_compressed_url, photo_url: req.home.photo_url }), can_delete: true } });
    } catch (e) { console.error('scraps reply:', e.message); res.status(500).json({ success: false, error: 'Could not reply' }); }
  });

  // the reply's writer or the wall's owner can switch a reply between public and private
  app.put('/api/scraps/replies/:rid', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT r.*, s.wall_profile_id FROM scrap_replies r JOIN profile_scraps s ON s.id = r.scrap_id WHERE r.id = ? LIMIT 1`, [String(req.params.rid || '')]);
      const x = r[0];
      if (!x || (x.author_profile_id !== req.home.id && x.wall_profile_id !== req.home.id)) return res.status(404).json({ success: false, error: 'Not found' });
      const vis = (req.body || {}).visibility === 'private' ? 'private' : 'public';
      await pool.query(`UPDATE scrap_replies SET visibility = ? WHERE id = ?`, [vis, x.id]);
      res.json({ success: true, visibility: vis });
    } catch (e) { console.error('scraps reply vis:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.delete('/api/scraps/replies/:rid', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT r.*, s.wall_profile_id FROM scrap_replies r JOIN profile_scraps s ON s.id = r.scrap_id WHERE r.id = ? LIMIT 1`, [String(req.params.rid || '')]);
      const x = r[0];
      if (!x || (x.author_profile_id !== req.home.id && x.wall_profile_id !== req.home.id)) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query(`DELETE FROM scrap_replies WHERE id = ?`, [x.id]);
      res.json({ success: true });
    } catch (e) { console.error('scraps reply delete:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ---- the owner's wall settings: family auto-post switch, and the list of people whose scraps post without asking
  app.put('/api/scraps/settings', requireAuth, async (req, res) => {
    try {
      await ready;
      const v = (req.body || {}).auto_family ? 1 : 0;
      const [r] = await pool.query(`SELECT 1 FROM scrap_settings WHERE profile_id = ? LIMIT 1`, [req.home.id]);
      if (r.length) await pool.query(`UPDATE scrap_settings SET auto_family = ? WHERE profile_id = ?`, [v, req.home.id]);
      else await pool.query(`INSERT INTO scrap_settings (profile_id, auto_family) VALUES (?, ?)`, [req.home.id, v]);
      res.json({ success: true, settings: { auto_family: !!v } });
    } catch (e) { console.error('scraps settings:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.delete('/api/scraps/trusted/:writerId', requireAuth, async (req, res) => {
    try {
      await ready;
      await pool.query(`DELETE FROM scrap_trust WHERE owner_profile_id = ? AND writer_profile_id = ?`, [req.home.id, String(req.params.writerId || '')]);
      res.json({ success: true });
    } catch (e) { console.error('scraps trust:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });
};