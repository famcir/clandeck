// LOGIN and ACCOUNT: log in, sign up, "is this a temporary login?", choose my own username / password.
// Moved out of server.js unchanged, plus the new sign-up route at the bottom.
module.exports = function auth(app, { pool, groupHome, awardCard, hashPassword, checkPassword, isExpiredTemp, signToken, crypto }) {
  const handleLogin = async (req, res) => {
    let { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ success: false, msg: 'Username and password required' });
    username = String(username).trim(); password = String(password).trim();
    try {
      const [rows] = await pool.query(
        `SELECT id, name, mobile, email, photo_url, status, uname, password, is_temp, shared_profile_id, invited_by_user_id, created_at
         FROM users
         WHERE (id = ? OR uname = ? OR LOWER(uname) = LOWER(?) OR CAST(id AS CHAR) = ?)
         AND status = 'active' LIMIT 10`,
        [username, username, username, username]
      );
      const matches = rows.filter((u) => checkPassword(password, u.password));
      if (matches.length === 0) return res.status(401).json({ success: false, msg: 'Invalid username or password' });
      const user = matches[0];
      if (isExpiredTemp(user)) return res.status(401).json({ success: false, msg: 'This temporary login has expired. Ask your family member to send a new one.' });
      try {
        const [pExist] = await pool.query(`SELECT id FROM profiles WHERE owner_user_id = ? OR id = ? LIMIT 1`, [user.id, user.id]);
        if (pExist.length === 0) {
          await pool.query(`INSERT INTO profiles (id, owner_user_id, display_name, gender, show_in_deck, is_claimed, created_at) VALUES (?, ?, ?, 'Male', 1, 1, NOW())`, [user.id, user.id, user.name]);
        } else {
          await pool.query(`UPDATE profiles SET display_name = ? WHERE (owner_user_id = ? OR id = ?) AND (display_name='Hidden' OR display_name='' OR display_name IS NULL)`, [user.name, user.id, user.id]);
        }
        // first login with an invitation: this family member now owns their profile
        if (user.is_temp && user.shared_profile_id) {
          const [wasOpen] = await pool.query(`SELECT id FROM profiles WHERE id = ? AND is_claimed = 0 LIMIT 1`, [user.shared_profile_id]);
          await pool.query(`UPDATE profiles SET is_claimed = 1, owner_user_id = ? WHERE id = ? AND is_claimed = 0`, [user.id, user.shared_profile_id]);
          // only the FIRST login counts: the person who invited them gets the points for the new card
          if (wasOpen.length) { try { const inviter = user.invited_by_user_id ? await groupHome(String(user.invited_by_user_id)) : null; if (inviter) await awardCard(pool, inviter.id, user.shared_profile_id, 'Invited'); } catch (e) { console.error('points award (invite):', e.message); } }
        }
      } catch (e) { console.log('auto-create profile skipped:', e.message); }
      const userData = { id: user.id, name: user.name, uname: user.uname, username: user.uname || user.id, mobile: user.mobile, email: user.email, photo_url: user.photo_url, status: user.status, is_temp: user.is_temp ? 1 : 0 };
      res.json({ success: true, msg: `Welcome, ${user.name}!`, token: signToken(user.id), user: userData, id: userData.id, name: userData.name, uname: userData.uname, photo_url: userData.photo_url, is_temp: userData.is_temp });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, msg: 'Database error' });
    }
  };

  app.post('/api/login', handleLogin);
  app.post('/api/auth/login', handleLogin);

  // does this login still use a temporary password? (the pages show a "set your own" reminder)
  app.get('/api/account/status/:id', async (req, res) => {
    try {
      const [r] = await pool.query(`SELECT is_temp FROM users WHERE id = ? LIMIT 1`, [req.params.id]);
      res.json({ success: true, is_temp: r.length && r[0].is_temp ? 1 : 0 });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // the invited person chooses their own username / password (needs the current one, like a login)
  app.post('/api/account/set-credentials', async (req, res) => {
    try {
      const { user_id, current_password } = req.body || {};
      const newU = String((req.body || {}).new_uname || '').trim();
      const newP = String((req.body || {}).new_password || '');
      if (!user_id || !current_password) return res.status(400).json({ success: false, error: 'Current password required' });
      if (!newU && !newP) return res.status(400).json({ success: false, error: 'Enter a new username or password' });
      const [rows] = await pool.query(`SELECT id, uname, password, is_temp, status FROM users WHERE id = ? LIMIT 1`, [user_id]);
      const u = rows[0];
      if (!u || u.status !== 'active' || !checkPassword(String(current_password).trim(), u.password)) return res.status(401).json({ success: false, error: 'Current password is wrong' });
      if (newU) {
        if (!/^[a-zA-Z0-9._-]{3,30}$/.test(newU)) return res.status(400).json({ success: false, error: 'Username: 3-30 letters, numbers, . _ -' });
        const [t] = await pool.query(`SELECT id FROM users WHERE (LOWER(uname) = LOWER(?) OR id = ?) AND id <> ? LIMIT 1`, [newU, newU, u.id]);
        if (t.length) return res.status(409).json({ success: false, error: 'That username is taken, try another' });
      }
      if (newP) {
        if (newP.length < 6) return res.status(400).json({ success: false, error: 'Password must be at least 6 characters' });
        if (newP === String(current_password).trim()) return res.status(400).json({ success: false, error: 'Choose a different password' });
      }
      await pool.query(`UPDATE users SET uname = ?, password = ?, is_temp = 0 WHERE id = ?`, [newU || u.uname, newP ? hashPassword(newP) : u.password, u.id]);
      res.json({ success: true, uname: newU || u.uname });
    } catch (e) {
      console.error('set-credentials error:', e.message);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  require('./signup')(app, { pool, hashPassword, signToken, crypto });
};