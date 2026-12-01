// PROFILE: photo uploads, a profile's details, and profile photos in the bucket
// Moved out of server.js; behaviour unchanged.
const { BUCKET, GetObjectCommand, PUBLIC_API_URL, PutObjectCommand, s3 } = require('../lib/bucket');

module.exports = function profile(app, { pool }) {
   // groupHome is created further down; it is only needed when a request arrives

// ===== UPLOAD (base64 echo - to be moved to the bucket later) =====
app.post('/api/upload', async (req, res) => {
  try {
    const { image, photo, photo_url, file, base64 } = req.body;
    let finalUrl = image || photo || photo_url || file || base64;
    if (!finalUrl) return res.status(400).json({ success: false, error: 'No image data received' });
    res.json({ success: true, url: finalUrl, photo_url: finalUrl, message: 'Upload OK (base64 stored)' });
  } catch (e) {
    console.error('Upload error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});
app.post('/api/profiles/upload', async (req, res) => {
  try {
    const { image, photo, photo_url, file } = req.body;
    const finalUrl = image || photo || photo_url || file;
    if (!finalUrl) return res.status(400).json({ success: false, error: 'No image' });
    res.json({ success: true, url: finalUrl, photo_url: finalUrl });
  } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});
app.post('/api/profiles/photo-upload', async (req, res) => {
  try {
    const { image, photo, photo_url } = req.body;
    const finalUrl = image || photo || photo_url;
    res.json({ success: true, url: finalUrl, photo_url: finalUrl });
  } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// (removed: public /api/test-users route - it exposed user data)

// ===== PROFILE APIS - SAME ID + EMAIL FIELD =====
app.get('/api/profile/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const [rows] = await pool.query(
      `SELECT p.*, u.email as user_email, u.mobile as user_mobile, u.name as user_name, u.photo_url as user_photo 
       FROM profiles p 
       LEFT JOIN users u ON u.id = p.id 
       WHERE p.id = ? OR (p.owner_user_id = ? AND p.is_claimed = 1)
       ORDER BY (p.id = ?) DESC
       LIMIT 1`,
      [id, id, id]
    );
    if (rows.length === 0) return res.status(404).json({ success: false, error: 'Profile not found' });
    res.json({ success: true, data: rows[0] });
  } catch (e) {
    console.error('GET profile error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

app.put('/api/profile/:id', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const id = req.params.id;
    const { display_name, name, nickname, gender, dob, email, mobile_number, mobile, visibility, show_in_deck, is_alive, dod, location, bio, photo_url,
      photo_original_url, photo_compressed_url, photo_bucket_key, photo_x, photo_y, photo_zoom } = req.body;
    const finalName = display_name || name;
    const finalMobile = mobile || mobile_number;
    const finalEmail = email;
    await conn.query(`UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), mobile = COALESCE(?, mobile), photo_url = COALESCE(?, photo_url) WHERE id = ?`, [finalName, finalEmail, finalMobile, photo_url, id]);
    await conn.query(
      `UPDATE profiles SET 
        display_name = COALESCE(?, display_name),
        nickname = COALESCE(?, nickname),
        gender = COALESCE(?, gender),
        dob = ?,
        mobile_number = COALESCE(?, mobile_number),
        email = COALESCE(?, email),
        visibility = COALESCE(?, visibility),
        show_in_deck = COALESCE(?, show_in_deck),
        is_alive = COALESCE(?, is_alive),
        dod = ?,
        location = COALESCE(?, location),
        bio = COALESCE(?, bio),
        photo_url = COALESCE(?, photo_url),
        updated_at = NOW()
       WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1)`,
      [finalName, nickname, gender, dob || null, finalMobile, finalEmail, visibility, show_in_deck, is_alive, dod || null, location, bio, photo_url, id, id]
    );
    // Photo position fields: saved only if these columns exist in the profiles table
    const photoExtras = { photo_original_url, photo_compressed_url, photo_bucket_key, photo_x, photo_y, photo_zoom };
    const [profileCols] = await conn.query('SHOW COLUMNS FROM profiles');
    const existingCols = new Set(profileCols.map(c => c.Field));
    for (const [col, val] of Object.entries(photoExtras)) {
      if (val === undefined || val === null || !existingCols.has(col)) continue;
      await conn.query(`UPDATE profiles SET \`${col}\` = ? WHERE id = ? OR (owner_user_id = ? AND is_claimed = 1)`, [val, id, id]);
    }
    await conn.commit();
    const [updated] = await pool.query(`SELECT p.*, u.email as user_email, u.mobile as user_mobile FROM profiles p LEFT JOIN users u ON u.id = p.id WHERE p.id = ? LIMIT 1`, [id]);
    res.json({ success: true, message: 'Saved to both tables + photo', data: updated[0] });
  } catch (e) {
    await conn.rollback();
    console.error('PUT profile error:', e);
    res.status(500).json({ success: false, error: e.message });
  } finally {
    conn.release();
  }
});
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const jpegDataUrlToBuffer = (dataUrl) => {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  return buf.length > 0 && buf.length <= MAX_IMAGE_BYTES ? buf : null;
};

app.post('/api/profile/:id/photo', async (req, res) => {
  try {
    const id = String(req.params.id);
    if (!SAFE_ID.test(id)) return res.status(400).json({ success: false, error: 'Invalid id' });

    // The id can be a user (your own profile) or a family member's profile
    const [u] = await pool.query('SELECT id FROM users WHERE id = ? UNION SELECT id FROM profiles WHERE id = ? LIMIT 1', [id, id]);
    if (u.length === 0) return res.status(404).json({ success: false, error: 'Profile not found' });

    const { compressed, original } = req.body;
    const compressedBuf = jpegDataUrlToBuffer(compressed);
    if (!compressedBuf) return res.status(400).json({ success: false, error: 'Invalid or too large compressed image' });
    let originalBuf = null;
    if (original) {
      originalBuf = jpegDataUrlToBuffer(original);
      if (!originalBuf) return res.status(400).json({ success: false, error: 'Invalid or too large original image' });
    }

    if (req.body.kind === 'cover') {                       // top banner picture: one file, replaced on every upload
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${id}/cover/cover.jpg`, Body: compressedBuf, ContentType: 'image/jpeg' }));
      return res.json({ success: true, cover_url: `${PUBLIC_API_URL}/api/photos/${id}/cover.jpg?v=${Date.now()}` });
    }
    const prefix = `${id}/profileimg`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${prefix}/compressed.jpg`, Body: compressedBuf, ContentType: 'image/jpeg' }));
    if (originalBuf) {
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${prefix}/original.jpg`, Body: originalBuf, ContentType: 'image/jpeg' }));
    }

    const v = Date.now(); // changes the URL so browsers show the new image right away
    res.json({
      success: true,
      compressed_url: `${PUBLIC_API_URL}/api/photos/${id}/compressed.jpg?v=${v}`,
      original_url: originalBuf ? `${PUBLIC_API_URL}/api/photos/${id}/original.jpg?v=${v}` : null,
      bucket_key: prefix
    });
  } catch (e) {
    console.error('Photo upload error:', e);
    res.status(500).json({ success: false, error: 'Photo upload failed' });
  }
});

app.get('/api/photos/:id/:file', async (req, res) => {
  const { id, file } = req.params;
  if (!SAFE_ID.test(id) || !['compressed.jpg', 'original.jpg', 'cover.jpg'].includes(file)) return res.status(404).end();
  try {
    const key = file === 'cover.jpg' ? `${id}/cover/cover.jpg` : `${id}/profileimg/${file}`;
    const out = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': file === 'cover.jpg' ? 'public, max-age=300' : 'public, max-age=31536000, immutable' });
    // Plain <img> requests carry no Origin header, so the cors middleware adds nothing; allow reading the picture
    // on a canvas later (re-cropping) without a stale cached copy blocking it.
    if (!res.get('Access-Control-Allow-Origin')) res.set('Access-Control-Allow-Origin', '*');
    out.Body.pipe(res);
  } catch (e) {
    res.status(404).end();
  }
});
};