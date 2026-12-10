import { useState } from 'react';
import logo from './assets/clandeck-logo.png';
import './Login.css';
import LandingInfo from './landing/LandingInfo.jsx';

const API_BASE = 
  import.meta.env.VITE_API_URL || 
  import.meta.env.VITE_API_BASE || 
  'https://clandeck-production.up.railway.app';

// things saved in the browser for one person: wiped on every new login so nobody sees the previous person's photo / name / family
const CACHED_KEYS = ['user', 'userId', 'uname', 'token', 'photo_url', 'clandeck_photo_pos', 'profile_nickname', 'profile_visibility', 'profile_name', 'clandeck_family', 'clandeck_groups', 'clandeck_privacy', 'admin_key'];

// the country is optional; it only feeds the "used in N countries" number on the home page
const COUNTRIES = ['India', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'United States', 'United Kingdom', 'Canada', 'Australia', 'New Zealand', 'Singapore', 'Malaysia', 'Germany', 'Ireland', 'France', 'Italy', 'Netherlands', 'Switzerland', 'Sweden', 'Japan', 'South Africa', 'Maldives', 'Sri Lanka', 'Nepal', 'Bangladesh', 'Pakistan', 'Other'];

export default function Login({ onLoginSuccess, onGoConstruction }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  // "Create new account" form (anyone can join and start with an empty tree)
  const [mode, setMode] = useState('login');
  const [su, setSu] = useState({ name: '', gender: '', uname: '', password: '', password2: '', mobile: '', email: '', country: '' });
  const setF = (k) => (e) => setSu((v) => ({ ...v, [k]: e.target.value }));

  const handleDeckLogin = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginErr("");
    try {
      const res = await fetch(`${API_BASE}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // spaces are often added by copy/paste from WhatsApp or SMS
        body: JSON.stringify({ username: username.trim(), password: password.trim() })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.msg || 'Login failed');

      CACHED_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
      localStorage.setItem('userId', data.user.id);
      localStorage.setItem('user', JSON.stringify(data.user));
      localStorage.setItem('token', data.token || '');   // secure chat needs it
      localStorage.setItem('uname', data.user.uname || '');
      
      // DIRECTLY LOAD DECK.jsx - NO POPUP
      onLoginSuccess(data.user);

    } catch (err) {
      setLoginErr(err.message);
      setLoginLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setLoginErr("");
    if (su.password !== su.password2) { setLoginErr('The two passwords are not the same'); return; }
    setLoginLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: su.name.trim(), gender: su.gender, uname: su.uname.trim(), password: su.password, mobile: su.mobile.trim(), email: su.email.trim(), country: su.country })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.msg || 'Could not create the account');
      CACHED_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
      localStorage.setItem('userId', data.user.id);
      localStorage.setItem('user', JSON.stringify(data.user));
      localStorage.setItem('token', data.token || '');
      localStorage.setItem('uname', data.user.uname || '');
      onLoginSuccess(data.user);
    } catch (err) {
      setLoginErr(err.message);
      setLoginLoading(false);
    }
  };

  const noAuto = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

  const showForm = (m) => { setLoginErr(''); setMode(m); };
  return (
    <div className="lp-page">
      <style>{`.lp-page { height: 100vh; overflow-y: auto; -webkit-overflow-scrolling: touch; } .lp-page .login-wrapper { position: relative !important; height: auto !important; min-height: 100vh !important; overflow: visible !important; }`}</style>
    <div className="login-wrapper">
      <style>{`.login-wrapper, .login-wrapper * { font-family: Arial, Helvetica, sans-serif; }`}</style>
      {/* FULL PAGE LOADER WHEN LOGGING IN */}
      {loginLoading && (
        <div className="welcome-overlay">
          <div className="welcome-card">
            <div className="loader"></div>
            <h2 style={{marginTop:'16px'}}>{mode === 'login' ? 'Loading your Deck...' : 'Creating your account...'}</h2>
            <p>Please wait</p>
          </div>
        </div>
      )}

      <div className="brand-section">
        <div className="brand-content">
          <img src={logo} alt="ClanDeck" className="main-logo" />
          <p className="brand-subtitle">Manage your entire family in one beautiful deck.</p>
        </div>
      </div>

      <div className="form-section">
        <div className="form-container">
          <h2 className="form-title">Your Clan, In One Deck</h2>
          <p className="form-desc">{mode === 'login' ? 'Welcome back — sign in to continue' : 'Create your free account — you start with an empty tree and add your family next'}</p>

          {loginErr && <div className="error-box">{loginErr}</div>}

          {mode === 'login' ? (
          <>

          <form onSubmit={handleDeckLogin}>
            <div className="form-group">
              <label>USERNAME</label>
              {/* autoCapitalize/autoCorrect off: phone keyboards otherwise change "raman.2917" into "Raman.2917" */}
              <input type="text" placeholder="e.g. UNTeju" value={username} onChange={(e)=>setUsername(e.target.value)}
                autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
            </div>
            <div className="form-group">
              <label>PASSWORD</label>
              <div className="password-wrapper">
                <input type={showPass?"text":"password"} placeholder="••••••••" value={password} onChange={(e)=>setPassword(e.target.value)}
                  autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
                <span className="toggle-eye" onClick={()=>setShowPass(!showPass)}>{showPass?"🙈":"👁️"}</span>
              </div>
            </div>
            <button type="submit" className="login-btn black-btn" disabled={loginLoading}>
              {loginLoading ? "Loading Deck..." : "Log in"}
            </button>
          </form>
          <p className="back-link" style={{ marginTop: 14 }} onClick={() => { setLoginErr(''); setMode('signup'); }}>New to ClanDeck? Create a new account</p>
          </>
          ) : (
          <form onSubmit={handleSignup}>
            <div className="form-group"><label>FULL NAME</label>
              <input type="text" placeholder="e.g. Anil Kumar" value={su.name} onChange={setF('name')} autoComplete="name" required /></div>
            <div className="form-group"><label>GENDER</label>
              <select value={su.gender} onChange={setF('gender')} required style={{ width: '100%', padding: '12px', borderRadius: 8, border: '1px solid #ddd', fontSize: 14, background: '#fff' }}>
                <option value="">Select…</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option>
              </select></div>
            <div className="form-group"><label>COUNTRY YOU LIVE IN (OPTIONAL)</label>
              <select value={su.country} onChange={setF('country')} style={{ width: '100%', padding: '12px', borderRadius: 8, border: '1px solid #ddd', fontSize: 16, background: '#fff' }}>
                <option value="">Select…</option>{COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select></div>
            <div className="form-group"><label>CHOOSE A USERNAME</label>
              <input type="text" placeholder="letters, numbers . _ -" value={su.uname} onChange={setF('uname')} autoComplete="username" {...noAuto} required /></div>
            <div className="form-group"><label>MOBILE NUMBER</label>
              <input type="tel" placeholder="e.g. 9876543210" value={su.mobile} onChange={setF('mobile')} autoComplete="tel" /></div>
            <div className="form-group"><label>EMAIL (OPTIONAL IF MOBILE GIVEN)</label>
              <input type="email" placeholder="name@example.com" value={su.email} onChange={setF('email')} autoComplete="email" {...noAuto} /></div>
            <div className="form-group"><label>PASSWORD (6+ CHARACTERS)</label>
              <input type={showPass ? 'text' : 'password'} value={su.password} onChange={setF('password')} autoComplete="new-password" {...noAuto} required minLength={6} /></div>
            <div className="form-group"><label>PASSWORD AGAIN</label>
              <input type={showPass ? 'text' : 'password'} value={su.password2} onChange={setF('password2')} autoComplete="new-password" {...noAuto} required minLength={6} />
              <p className="back-link" style={{ marginTop: 6 }} onClick={() => setShowPass(!showPass)}>{showPass ? 'Hide passwords' : 'Show passwords'}</p></div>
            <button type="submit" className="login-btn black-btn" disabled={loginLoading}>{loginLoading ? 'Creating…' : 'Create account'}</button>
            <p className="back-link" style={{ marginTop: 14 }} onClick={() => { setLoginErr(''); setMode('login'); }}>← I already have an account</p>
          </form>
          )}
          <p className="back-link" onClick={onGoConstruction}>← Back to Construction</p>
        </div>
      </div>
    </div>
    <LandingInfo api={API_BASE} onJoin={() => showForm('signup')} onLogin={() => showForm('login')} />
    </div>
  );
}
