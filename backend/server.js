require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const crypto = require('crypto');

const app = express();

// ===== STARTUP CHECK: warn if a required variable is missing =====
['MYSQLHOST', 'MYSQLUSER', 'MYSQLPASSWORD', 'MYSQL_DATABASE', 'MYSQLPORT', 'ADMIN_KEY', 'ENDPOINT', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY', 'RAILWAY_BUCKET_NAME'].forEach((name) => {
  if (!process.env[name]) console.error(`WARNING: environment variable ${name} is not set`);
});

app.use(cors({
  origin: [
    'http://localhost:5173',
    'http://localhost:3000',
    'https://clandeck.com',
    'https://www.clandeck.com',
    'https://famcir.github.io',
    'https://api.clandeck.com'
  ],
  credentials: true,
  allowedHeaders: ['Content-Type', 'x-admin-key', 'Authorization']
}));
app.use(express.json({ limit: '10mb' }));

// ===== DATABASE: all values come from environment variables only =====
const pool = mysql.createPool({
  host: process.env.MYSQLHOST,
  user: process.env.MYSQLUSER,
  password: process.env.MYSQLPASSWORD,
  database: process.env.MYSQL_DATABASE,
  port: Number(process.env.MYSQLPORT),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

app.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT NOW() as time');
    res.json({ status: 'Clandeck API v3 - Upload Fixed + Same ID + Email', db: 'connected', time: rows[0].time });
  } catch (e) {
    // Do not leak internal error details to the public
    console.error('Health check DB error:', e.message);
    res.json({ status: 'API Running', db: 'disconnected' });
  }
});

// ---- passwords and login tokens live in lib/security.js (moved out of this file; behaviour unchanged) ----
const { hashPassword, checkPassword, TEMP_LOGIN_DAYS, isExpiredTemp, signToken, readToken, makeRequireAuth } = require('./lib/security');
const { collectFamily } = require('./lib/familyCore');          // who is in someone's family (shared by several route files)
const { mediaStorage } = require('./lib/bucket');                // the Railway bucket connection
const requireAuth = makeRequireAuth(() => groupHome);   // groupHome is created further down; it is only needed when a request arrives

// ----- GROUPS live in routes/groups.js (moved out of this file; behaviour unchanged) -----
const { groupsReady, groupHome, cleanPhoto, notifyPerson, groupMemberOut } = require('./routes/groups')(app, { pool });

// ----- CHAT lives in routes/chat.js (moved out of this file; behaviour unchanged) -----
const { chatOpenDirect } = require('./routes/chat')(app, { pool, requireAuth, crypto, collectFamily, notifyPerson, groupMemberOut });

// ----- POINTS and NEWS live in routes/ (moved out of this file; behaviour unchanged) -----
const { awardCard, takeBackCard } = require('./routes/points')(app, { pool, groupHome, requireAuth });
require('./routes/news')(app);
require('./routes/landing')(app, { pool });

// ----- FAMILY (tree, add / remove, invite, repair) lives in routes/family.js -----
const { familyAddInternal } = require('./routes/family')(app, { pool, groupHome, notifyPerson, takeBackCard });

// ----- NOTIFICATIONS live in routes/notifications.js (moved out of this file; behaviour unchanged) -----
require('./routes/notifications')(app, { pool, groupsReady, groupHome, groupMemberOut, notifyPerson, awardCard, chatOpenDirect, familyAdd: (b) => familyAddInternal(b) });
require('./routes/join')(app, { pool, requireAuth, groupsReady, notifyPerson });

// ----- LOGIN, ACCOUNT and SIGN-UP live in routes/auth.js -----
require('./routes/auth')(app, { pool, groupHome, awardCard: (...a) => awardCard(...a), hashPassword, checkPassword, isExpiredTemp, signToken, crypto });

// ----- SCRAP WALL lives in routes/scraps.js -----
require('./routes/scraps')(app, { pool, requireAuth, groupsReady, collectFamily, notifyPerson, groupMemberOut, storage: mediaStorage });

// ----- PAGES (groups, directory, invites by phone number, share link) live in routes/pages.js -----
require('./routes/pages')(app, { pool, requireAuth, groupsReady, collectFamily, notifyPerson, groupMemberOut });

// ----- SEARCH, PROFILE and ADMIN live in routes/ -----
require('./routes/search')(app, { pool, groupsReady, groupHome, groupMemberOut, cleanPhoto });
require('./routes/profile')(app, { pool });
require('./routes/admin')(app, { pool });

// ----- PHOTOS AND VIDEOS (named folders) live in routes/media.js; the files go to the same Railway bucket -----
require('./routes/media')(app, { pool, requireAuth, collectFamily, storage: mediaStorage });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Clandeck API v3 - Running on ${PORT}`));
