// SIGN-UP: anyone can create their own account and start with an empty tree.
// The person is logged in straight away; finding relatives and friends comes next ("Find your people").
module.exports = function signup(app, { pool, hashPassword, signToken, crypto }) {
  // simple protection against bots: at most 5 new accounts per device per hour (kept in memory)
  const attempts = new Map();
  const WINDOW_MS = 60 * 60 * 1000, MAX_PER_WINDOW = 5;
  const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim() || 'unknown';
  const tooMany = (ip) => {
    const now = Date.now();
    const list = (attempts.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    attempts.set(ip, list);
    return list.length >= MAX_PER_WINDOW;
  };
  const noteAttempt = (ip) => { const l = attempts.get(ip) || []; l.push(Date.now()); attempts.set(ip, l); };
  setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) { const f = v.filter((t) => now - t < WINDOW_MS); if (f.length) attempts.set(k, f); else attempts.delete(k); } }, 10 * 60 * 1000).unref();

  const GENDERS = ['Male', 'Female', 'Other'];

  app.post('/api/auth/signup', async (req, res) => {
    const ip = clientIp(req);
    try {
      if (tooMany(ip)) return res.status(429).json({ success: false, msg: 'Too many new accounts from this device. Please try again later.' });
      const b = req.body || {};
      const name = String(b.name || '').trim().replace(/\s+/g, ' ');
      const uname = String(b.uname || '').trim();
      const password = String(b.password || '');
      const gender = GENDERS.find((g) => g.toLowerCase() === String(b.gender || '').trim().toLowerCase()) || '';
      const mobile = String(b.mobile || '').replace(/[\s\-()]/g, '');
      const email = String(b.email || '').trim().toLowerCase();

      if (name.length < 2 || name.length > 60) return res.status(400).json({ success: false, msg: 'Please enter your full name' });
      if (!gender) return res.status(400).json({ success: false, msg: 'Please choose Male, Female or Other' });
      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(uname)) return res.status(400).json({ success: false, msg: 'Username: 3-30 letters, numbers, . _ -' });
      if (password.length < 6) return res.status(400).json({ success: false, msg: 'Password must be at least 6 characters' });
      if (password.length > 100) return res.status(400).json({ success: false, msg: 'Password is too long' });
      if (!mobile && !email) return res.status(400).json({ success: false, msg: 'Please enter a mobile number or an email' });
      if (mobile && !/^\+?\d{7,15}$/.test(mobile)) return res.status(400).json({ success: false, msg: 'Mobile number looks wrong' });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ success: false, msg: 'Email looks wrong' });

      const [u1] = await pool.query('SELECT id FROM users WHERE LOWER(uname) = LOWER(?) OR id = ? LIMIT 1', [uname, uname]);
      if (u1.length) return res.status(409).json({ success: false, msg: 'That username is taken, try another' });
      if (mobile) { const [m] = await pool.query('SELECT id FROM users WHERE mobile = ? LIMIT 1', [mobile]); if (m.length) return res.status(409).json({ success: false, msg: 'This mobile number already has an account. Try logging in.' }); }
      if (email) { const [m] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [email]); if (m.length) return res.status(409).json({ success: false, msg: 'This email already has an account. Try logging in.' }); }

      noteAttempt(ip);
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO users (id, name, mobile, email, password, status, created_at, uname, is_temp) VALUES (?, ?, ?, ?, ?, 'active', NOW(), ?, 0)`,
        [id, name, mobile || null, email || null, hashPassword(password), uname]
      );
      // their own profile, with an empty tree
      await pool.query(
        `INSERT INTO profiles (id, owner_user_id, display_name, gender, show_in_deck, is_claimed, created_at) VALUES (?, ?, ?, ?, 1, 1, NOW())`,
        [id, id, name, gender]
      );
      // the country they live in (optional; used only for the "used in N countries" number on the home page)
      const country = String(b.country || '').replace(/\s+/g, ' ').trim();
      if (/^[A-Za-z][A-Za-z .'()-]{1,58}$/.test(country)) { try { await pool.query('UPDATE profiles SET country = ? WHERE id = ?', [country, id]); } catch { /* the column is added when the server starts */ } }
      const user = { id, name, uname, username: uname, mobile: mobile || null, email: email || null, photo_url: null, status: 'active', is_temp: 0 };
      res.json({ success: true, msg: `Welcome, ${name}!`, token: signToken(id), user, id, name, uname, photo_url: null, is_temp: 0 });
    } catch (e) {
      console.error('signup error:', e.message);
      // two people signing up with the same username / mobile / email at the same moment
      if (/duplicate|unique/i.test(String(e.message))) return res.status(409).json({ success: false, msg: 'That username, mobile or email is already used' });
      res.status(500).json({ success: false, msg: 'Could not create the account, please try again' });
    }
  });
};
