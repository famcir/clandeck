// ADMIN: tables, stats, users, password reset, file structure (all need the admin key)
// Moved out of server.js; behaviour unchanged.
const fs = require('fs');
const path = require('path');
const { TEMP_LOGIN_DAYS, hashPassword, makeTempPassword } = require('../lib/security');

const SERVER_DIR = path.join(__dirname, '..');      // the folder server.js lives in (this file is one level down)

module.exports = function admin(app, { pool }) {
// ===== ADMIN AUTH: key is REQUIRED, comes only from the environment, header only =====
const ADMIN_KEY = process.env.ADMIN_KEY;
const adminAuth = (req, res, next) => {
  const key = req.headers['x-admin-key'];
  if (!ADMIN_KEY || !key || key !== ADMIN_KEY) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  next();
};

app.get('/api/admin/all-tables', adminAuth, async (req, res) => {
  try {
    const [tablesRaw] = await pool.query('SHOW TABLES');
    const tableNames = tablesRaw.map(t => Object.values(t)[0]);
    const result = {};
    for (const tName of tableNames) {
      try {
        const [countRes] = await pool.query(`SELECT COUNT(*) as count FROM \`${tName}\``);
        const [colsDetail] = await pool.query(`SHOW COLUMNS FROM \`${tName}\``);
        const [rows] = await pool.query(`SELECT * FROM \`${tName}\` ORDER BY id DESC LIMIT 50`);
        result[tName] = { totalCount: countRes[0].count, columns: colsDetail.map(c => c.Field), columnsDetail: colsDetail, rows: rows };
      } catch (e) {
        result[tName] = { totalCount: 0, columns: [], columnsDetail: [], rows: [] };
      }
    }
    res.json(result);
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.get('/api/admin/stats', adminAuth, async (req, res) => {
  try {
    const [usersCount] = await pool.query('SELECT COUNT(*) as count FROM users');
    const [latestUsers] = await pool.query('SELECT id, uname, name, email, mobile, status, created_at FROM users ORDER BY id DESC LIMIT 20');
    const [tables] = await pool.query('SHOW TABLES');
    res.json({ success: true, counts: { users: usersCount[0].count }, latestUsers, tables: tables.map(t => Object.values(t)[0]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// Users list for the Admin page ("User details"): who they are and how they log in.
// Passwords saved hashed (scrypt) can NOT be turned back into text, so they are reported as hashed.
// Only old plain-text passwords are shown, and only to someone who holds the admin key.
app.get('/api/admin/users', adminAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, uname, name, email, mobile, status, is_temp, password, created_at FROM users ORDER BY created_at DESC, id DESC LIMIT 2000');
    const data = rows.map((u) => {
      const pw = u.password == null ? '' : String(u.password);
      const kind = !pw ? 'none' : pw.startsWith('scrypt$') ? 'hashed' : 'plain';
      return { id: u.id, uname: u.uname || '', name: u.name || '', email: u.email || '', mobile: u.mobile || '', status: u.status || '', is_temp: u.is_temp ? 1 : 0, created_at: u.created_at, password_kind: kind, password: kind === 'plain' ? pw : '' };
    });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// Admin: give a user a NEW temporary password (the old one cannot be read, only replaced).
// The new password is shown once to the admin, stored hashed, and the person is asked to choose their own at next login.
app.post('/api/admin/users/:id/reset-password', adminAuth, async (req, res) => {
  try {
    const [u] = await pool.query('SELECT id, uname, name FROM users WHERE id = ? LIMIT 1', [String(req.params.id)]);
    if (!u.length) return res.status(404).json({ success: false, message: 'User not found' });
    const password = makeTempPassword();
    await pool.query(`UPDATE users SET password = ?, is_temp = 1, created_at = NOW(), status = 'active' WHERE id = ?`, [hashPassword(password), u[0].id]);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, username: u[0].uname || '', name: u[0].name || '', password, valid_days: TEMP_LOGIN_DAYS });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

function getTree(dir, depth = 0, maxDepth = 4) {
  if (depth > maxDepth) return [];
  try {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    return items.filter(f => {
      if (['node_modules', '.git', 'dist', 'build', '.next', 'uploads', '.vercel', '.railway'].includes(f.name)) return false;
      if (f.name.startsWith('.')) return false;
      if (['bin', 'boot', 'dev', 'etc', 'lib', 'lib64', 'proc', 'sbin', 'sys', 'usr', 'var', 'tmp', 'run'].includes(f.name) && depth === 0 && dir === '/') return false;
      return true;
    }).map(f => {
      const full = path.join(dir, f.name);
      try {
        if (f.isDirectory()) {
          return { name: f.name, type: 'folder', path: full, children: getTree(full, depth + 1, maxDepth) };
        } else {
          const stat = fs.statSync(full);
          return { name: f.name, type: 'file', path: full, size: `${(stat.size / 1024).toFixed(1)} KB` };
        }
      } catch { return null; }
    }).filter(Boolean);
  } catch { return []; }
}

app.get('/api/admin/file-structure', adminAuth, (req, res) => {
  try {
    const deployedRoot = SERVER_DIR;
    const tree = { name: 'clandeck-project (Deployed)', type: 'folder', source: 'deployed', rootPath: deployedRoot, path: deployedRoot, children: getTree(deployedRoot, 0, 4) };
    res.json(tree);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/local-file-structure', adminAuth, (req, res) => {
  try {
    const possibleRoot = path.join(SERVER_DIR, '..');
    const hasPkg = fs.existsSync(path.join(possibleRoot, 'package.json')) || fs.existsSync(path.join(possibleRoot, 'frontend', 'package.json')) || fs.existsSync(path.join(SERVER_DIR, 'package.json'));
    const localRoot = hasPkg ? possibleRoot : SERVER_DIR;
    const tree = { name: 'clandeck-project (Local)', type: 'folder', source: 'local', rootPath: localRoot, path: localRoot, children: getTree(localRoot, 0, 6) };
    res.json(tree);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
};