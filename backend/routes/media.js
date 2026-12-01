// PHOTOS AND VIDEOS: named folders (albums) of pictures and short clips, each folder with its own visibility.
//   visibility: 'me' (only the owner) | 'family' (the owner's family) | 'everyone' (any logged-in member)
// Files live in the Railway bucket under  <profileId>/media/<itemId>.jpg | .webm | .mp4  and  <itemId>_t.jpg (small thumbnail).
// The phone shrinks pictures and clips BEFORE sending them, and the server refuses anything bigger than the limits below.
const crypto = require('crypto');

module.exports = function media(app, { pool, requireAuth, collectFamily, storage }) {
  const MAX_ALBUMS = 30;
  const MAX_ITEMS_PER_ALBUM = 200;
  const MAX_TOTAL_BYTES = 150 * 1024 * 1024;        // per person
  const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
  const MAX_THUMB_BYTES = 300 * 1024;
  const MAX_VIDEO_BYTES = 2 * 1024 * 1024;          // clips are shrunk to about 1 MB on the phone; this is the hard stop
  const MAX_VIDEO_SECONDS = 30;
  const VIS = ['me', 'family', 'everyone'];

  const ready = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_albums (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        owner_profile_id VARCHAR(64) NOT NULL,
        name VARCHAR(80) NOT NULL,
        visibility VARCHAR(10) NOT NULL DEFAULT 'family',
        created_at DATETIME(3) NULL
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS profile_media (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        album_id VARCHAR(36) NOT NULL,
        owner_profile_id VARCHAR(64) NOT NULL,
        kind VARCHAR(6) NOT NULL,
        mime VARCHAR(40) NOT NULL,
        file_key VARCHAR(160) NOT NULL,
        thumb_key VARCHAR(160) NOT NULL,
        bytes INT NOT NULL DEFAULT 0,
        seconds DECIMAL(6,1) NULL,
        created_at DATETIME(3) NULL
      )`);
      for (const ix of [`CREATE INDEX idx_pa_owner ON profile_albums (owner_profile_id)`, `CREATE INDEX idx_pm_album ON profile_media (album_id)`, `CREATE INDEX idx_pm_owner ON profile_media (owner_profile_id)`]) { try { await pool.query(ix); } catch { /* already there */ } }
    } catch (e) { console.error('media tables:', e.message); }
  })();

  const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
  const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const dataBuf = (dataUrl, re, max, magic) => {
    const m = re.exec(String(dataUrl || ''));
    if (!m) return null;
    const buf = Buffer.from(m[m.length - 1], 'base64');
    if (!buf.length || buf.length > max || !magic(buf)) return null;
    return buf;
  };
  const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8;
  const isWebm = (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  const isMp4 = (b) => b.length > 12 && b.slice(4, 8).toString('latin1') === 'ftyp';

  // may this viewer open things of this owner at this visibility?
  const canSee = async (viewerId, ownerId, vis) => {
    if (viewerId === ownerId) return true;
    if (vis === 'everyone') return true;
    if (vis === 'family') { try { const fam = await collectFamily(pool, [ownerId]); return fam.has(viewerId); } catch { return false; } }
    return false;
  };
  const albumOf = async (id) => { const [r] = await pool.query(`SELECT * FROM profile_albums WHERE id = ? LIMIT 1`, [String(id || '')]); return r[0] || null; };
  const itemOut = (m) => ({ id: m.id, album_id: m.album_id, kind: m.kind, mime: m.mime, bytes: Number(m.bytes) || 0, seconds: m.seconds === null || m.seconds === undefined ? null : Number(m.seconds), created_at: m.created_at });

  // ---- folders I may see on a profile (mine: all of them)
  app.get('/api/media/albums', requireAuth, async (req, res) => {
    try {
      await ready;
      const owner = String(req.query.profile_id || req.home.id);
      const [albums] = await pool.query(`SELECT * FROM profile_albums WHERE owner_profile_id = ? ORDER BY created_at, name`, [owner]);
      const out = [];
      for (const a of albums) {
        if (!(await canSee(req.home.id, owner, a.visibility))) continue;
        const [items] = await pool.query(`SELECT id, kind FROM profile_media WHERE album_id = ? ORDER BY created_at DESC, id DESC`, [a.id]);
        out.push({ id: a.id, name: a.name, visibility: a.visibility, count: items.length, cover_item_id: items[0] ? items[0].id : null, cover_kind: items[0] ? items[0].kind : null, mine: owner === req.home.id });
      }
      res.json({ success: true, data: out, mine: owner === req.home.id });
    } catch (e) { console.error('media albums:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.post('/api/media/albums', requireAuth, async (req, res) => {
    try {
      await ready;
      const name = cleanName(req.body && req.body.name);
      const vis = VIS.includes(req.body && req.body.visibility) ? req.body.visibility : 'family';
      if (!name) return res.status(400).json({ success: false, error: 'Give the folder a name' });
      const [have] = await pool.query(`SELECT id, name FROM profile_albums WHERE owner_profile_id = ?`, [req.home.id]);
      if (have.length >= MAX_ALBUMS) return res.status(400).json({ success: false, error: `You can have up to ${MAX_ALBUMS} folders` });
      if (have.some((a) => a.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ success: false, error: 'You already have a folder with that name' });
      const id = crypto.randomUUID();
      await pool.query(`INSERT INTO profile_albums (id, owner_profile_id, name, visibility, created_at) VALUES (?, ?, ?, ?, ?)`, [id, req.home.id, name, vis, now()]);
      res.json({ success: true, data: { id, name, visibility: vis, count: 0, cover_item_id: null, cover_kind: null, mine: true } });
    } catch (e) { console.error('media new album:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  app.put('/api/media/albums/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const a = await albumOf(req.params.id);
      if (!a || a.owner_profile_id !== req.home.id) return res.status(404).json({ success: false, error: 'Folder not found' });
      const b = req.body || {};
      const name = b.name === undefined ? a.name : cleanName(b.name);
      const vis = b.visibility === undefined ? a.visibility : b.visibility;
      if (!name) return res.status(400).json({ success: false, error: 'Give the folder a name' });
      if (!VIS.includes(vis)) return res.status(400).json({ success: false, error: 'Choose who can see this folder' });
      const [have] = await pool.query(`SELECT id, name FROM profile_albums WHERE owner_profile_id = ? AND id <> ?`, [req.home.id, a.id]);
      if (have.some((x) => x.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ success: false, error: 'You already have a folder with that name' });
      await pool.query(`UPDATE profile_albums SET name = ?, visibility = ? WHERE id = ?`, [name, vis, a.id]);
      res.json({ success: true, data: { id: a.id, name, visibility: vis } });
    } catch (e) { console.error('media edit album:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  const removeFiles = async (items) => { for (const m of items) { try { await storage.del(m.file_key); } catch { /* already gone */ } try { await storage.del(m.thumb_key); } catch { /* already gone */ } } };

  app.delete('/api/media/albums/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const a = await albumOf(req.params.id);
      if (!a || a.owner_profile_id !== req.home.id) return res.status(404).json({ success: false, error: 'Folder not found' });
      const [items] = await pool.query(`SELECT * FROM profile_media WHERE album_id = ?`, [a.id]);
      await removeFiles(items);
      await pool.query(`DELETE FROM profile_media WHERE album_id = ?`, [a.id]);
      await pool.query(`DELETE FROM profile_albums WHERE id = ?`, [a.id]);
      res.json({ success: true, removed: items.length });
    } catch (e) { console.error('media delete album:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ---- the pictures and clips in one folder
  app.get('/api/media/albums/:id/items', requireAuth, async (req, res) => {
    try {
      await ready;
      const a = await albumOf(req.params.id);
      if (!a || !(await canSee(req.home.id, a.owner_profile_id, a.visibility))) return res.status(404).json({ success: false, error: 'Folder not found' });
      const [items] = await pool.query(`SELECT * FROM profile_media WHERE album_id = ? ORDER BY created_at DESC, id DESC`, [a.id]);
      res.json({ success: true, album: { id: a.id, name: a.name, visibility: a.visibility, mine: a.owner_profile_id === req.home.id }, data: items.map(itemOut) });
    } catch (e) { console.error('media items:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // body: { kind:'photo', image:'data:image/jpeg;base64,..', thumb:'data:image/jpeg;base64,..' }
  //    or { kind:'video', video:'data:video/webm;base64,..',  thumb:'data:image/jpeg;base64,..', seconds: 12.3 }
  app.post('/api/media/albums/:id/items', requireAuth, async (req, res) => {
    try {
      await ready;
      const a = await albumOf(req.params.id);
      if (!a || a.owner_profile_id !== req.home.id) return res.status(404).json({ success: false, error: 'Folder not found' });
      const b = req.body || {};
      const thumb = dataBuf(b.thumb, /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/, MAX_THUMB_BYTES, isJpeg);
      if (!thumb) return res.status(400).json({ success: false, error: 'The preview picture is not valid or is too big' });
      let kind, mime, ext, buf, seconds = null;
      if (b.kind === 'video') {
        const m = /^data:video\/(webm|mp4)(?:;codecs=[^;]+)?;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.video || ''));
        if (!m) return res.status(400).json({ success: false, error: 'That video type is not supported' });
        buf = dataBuf(b.video, /^data:video\/(?:webm|mp4)(?:;codecs=[^;]+)?;base64,([A-Za-z0-9+/=]+)$/, MAX_VIDEO_BYTES, m[1] === 'webm' ? isWebm : isMp4);
        if (!buf) return res.status(400).json({ success: false, error: `The video is too big. Short clips only (about 1 MB, up to ${MAX_VIDEO_SECONDS} seconds)` });
        seconds = Number(b.seconds);
        if (!Number.isFinite(seconds) || seconds <= 0) seconds = null;
        if (seconds !== null && seconds > MAX_VIDEO_SECONDS + 1) return res.status(400).json({ success: false, error: `Clips can be up to ${MAX_VIDEO_SECONDS} seconds` });
        kind = 'video'; ext = m[1]; mime = `video/${m[1]}`;
      } else {
        buf = dataBuf(b.image, /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/, MAX_PHOTO_BYTES, isJpeg);
        if (!buf) return res.status(400).json({ success: false, error: 'The picture is not valid or is too big' });
        kind = 'photo'; ext = 'jpg'; mime = 'image/jpeg';
      }
      const [cnt] = await pool.query(`SELECT COUNT(*) AS c FROM profile_media WHERE album_id = ?`, [a.id]);
      if (Number(cnt[0].c) >= MAX_ITEMS_PER_ALBUM) return res.status(400).json({ success: false, error: `A folder can hold up to ${MAX_ITEMS_PER_ALBUM} items` });
      const [tot] = await pool.query(`SELECT COALESCE(SUM(bytes), 0) AS s FROM profile_media WHERE owner_profile_id = ?`, [req.home.id]);
      if (Number(tot[0].s) + buf.length + thumb.length > MAX_TOTAL_BYTES) return res.status(400).json({ success: false, error: 'Your photo and video space is full. Delete something first' });
      const id = crypto.randomUUID();
      const fileKey = `${req.home.id}/media/${id}.${ext}`, thumbKey = `${req.home.id}/media/${id}_t.jpg`;
      await storage.put(fileKey, buf, mime);
      await storage.put(thumbKey, thumb, 'image/jpeg');
      await pool.query(`INSERT INTO profile_media (id, album_id, owner_profile_id, kind, mime, file_key, thumb_key, bytes, seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, a.id, req.home.id, kind, mime, fileKey, thumbKey, buf.length + thumb.length, seconds, now()]);
      res.json({ success: true, data: itemOut({ id, album_id: a.id, kind, mime, bytes: buf.length + thumb.length, seconds, created_at: now() }) });
    } catch (e) { console.error('media upload:', e.message); res.status(500).json({ success: false, error: 'Upload failed' }); }
  });

  app.delete('/api/media/items/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_media WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const m = r[0];
      if (!m || m.owner_profile_id !== req.home.id) return res.status(404).json({ success: false, error: 'Not found' });
      await removeFiles([m]);
      await pool.query(`DELETE FROM profile_media WHERE id = ?`, [m.id]);
      res.json({ success: true });
    } catch (e) { console.error('media delete item:', e.message); res.status(500).json({ success: false, error: e.message }); }
  });

  // ---- the file itself. <img> and <video> cannot send a header, so the login token may come as ?token=
  app.get('/api/media/file/:id', requireAuth, async (req, res) => {
    try {
      await ready;
      const [r] = await pool.query(`SELECT * FROM profile_media WHERE id = ? LIMIT 1`, [String(req.params.id || '')]);
      const m = r[0];
      const a = m && await albumOf(m.album_id);
      if (!m || !a || !(await canSee(req.home.id, a.owner_profile_id, a.visibility))) return res.status(404).end();
      const thumb = req.query.v === 'thumb';
      const range = !thumb && m.kind === 'video' && /^bytes=\d*-\d*$/.test(String(req.headers.range || '')) ? String(req.headers.range) : undefined;
      const out = await storage.get(thumb ? m.thumb_key : m.file_key, range);
      const headers = { 'Content-Type': thumb ? 'image/jpeg' : m.mime, 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' };
      if (out.length !== undefined && out.length !== null) headers['Content-Length'] = out.length;
      if (range && out.contentRange) { headers['Content-Range'] = out.contentRange; res.status(206); }
      res.set(headers);
      if (!res.get('Access-Control-Allow-Origin')) res.set('Access-Control-Allow-Origin', '*');
      if (Buffer.isBuffer(out.body)) res.end(out.body); else out.body.pipe(res);
    } catch (e) { res.status(404).end(); }
  });
};