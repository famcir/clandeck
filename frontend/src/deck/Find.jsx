import React, { useState, useEffect } from 'react';
import { API_URL, Avatar } from './shared.jsx';

// ================= HEADER SEARCH RESULTS =================
export function SearchPanel({ q, homeId, onPick, onClose, T }) {
  const [rows, setRows] = useState(null);   // null = loading
  const [sent, setSent] = useSentRequests();
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) { setRows([]); return undefined; }
    let dead = false;
    setRows(null);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${API_URL}/api/search?q=${encodeURIComponent(term)}&home_id=${encodeURIComponent(homeId)}`);
        const j = await r.json();
        if (!dead) setRows(j.success ? j.data : []);
      } catch { if (!dead) setRows([]); }
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [term, homeId]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (term.length < 2) return null;

  const how = (r) => {
    const names = r.path.slice(0, -1).map((x) => x.p.display_name.split(' ')[0]);
    if (r.kind === 'member') return 'Member · view profile';
    if (r.kind === 'group' && r.path.length <= 1) return `${r.owner ? `${r.owner}'s` : 'Your'} group · ${r.group}`;
    return r.path.map((x) => x.rel).join(' › ') + (names.length ? ` (via ${names.join(' › ')})` : '');
  };
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 9000, background: 'transparent' }} />
      <div className="search-panel" role="listbox" style={{ position: 'fixed', zIndex: 9001, left: '50%', transform: 'translateX(-50%)', width: 'min(560px, 94vw)', maxHeight: '60vh', overflowY: 'auto', background: '#fff', border: '1px solid #e9e2d6', borderRadius: 14, boxShadow: '0 10px 30px rgba(0,0,0,.18)', padding: 6 }}>
        <style>{`.search-panel{ top: 58px; } @media(max-width: 900px){ .search-panel{ top: 128px; } }`}</style>
        {rows === null && <div style={{ padding: 12, fontSize: 12, color: '#8a7a65' }}>Searching...</div>}
        {rows && rows.length === 0 && <div style={{ padding: 12, fontSize: 12, color: '#8a7a65' }}>Nobody found.</div>}
        {rows && rows.map((r) => (
          <div key={r.person.id} style={{ borderRadius: 10 }}>
            <button type="button" onClick={() => onPick(r)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: 'none', background: 'none', borderRadius: 10, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
              <Avatar p={r.person} size={36} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.person.display_name}</span>
                <span style={{ display: 'block', fontSize: 11, color: '#8a7a5c', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{how(r)}</span>
              </span>
              <span style={{ fontSize: 10, color: '#8a7a65', flexShrink: 0 }}>{r.kind === 'group' ? '👥' : r.kind === 'member' ? '👤' : '🌳'}</span>
            </button>
            {r.kind === 'member' && r.person.is_claimed ? <div style={{ padding: '0 10px 10px 56px' }}><JoinActions T={T} p={r.person} sent={sent} setSent={setSent} /></div> : null}
          </div>
        ))}
      </div>
    </>
  );
}

// ================= ASK TO JOIN: relation chooser + "Ask to join family" / "Ask to be friends" (used by the top search and by contacts) =================
function useSentRequests() {
  const [sent, setSent] = useState({});        // id -> 'family' | 'friend'
  useEffect(() => {
    const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
    fetch(`${API_URL}/api/join/sent`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).then((j) => {
      if (j.success) { const m = {}; j.data.forEach((x) => { m[x.to_profile_id] = x.kind === 'join_family' ? 'family' : 'friend'; }); setSent(m); }
    }).catch(() => {});
  }, []);
  return [sent, setSent];
}
function JoinActions({ T, p, sent, setSent }) {
  const [rel, setRel] = useState('Sibling');
  const [msg, setMsg] = useState('');
  const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
  const send = async (mode) => {
    setMsg('');
    try {
      const j = await fetch(`${API_URL}/api/join/request`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ to_profile_id: p.id, mode, relation_type: mode === 'family' ? rel : undefined }) }).then((r) => r.json());
      if (j.success) setSent((s0) => ({ ...s0, [p.id]: mode })); else setMsg(j.error || T.reqFail);
    } catch { setMsg(T.reqFail); }
  };
  const btn = { padding: '7px 12px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' };
  if (sent[p.id]) return <div style={{ fontSize: 12, color: '#2e7d32', fontWeight: 600 }}>✓ {T.reqSent}</div>;
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={rel} onChange={(e) => setRel(e.target.value)} aria-label={T.iAm} style={{ padding: '7px 8px', border: '1px solid #d8c5a3', borderRadius: 8, fontSize: 12, fontFamily: 'inherit', background: '#fff' }}>
          <option value="Sibling">{T.iAm} {T.relSibling}</option><option value="Father">{T.iAm} {T.relFather}</option><option value="Mother">{T.iAm} {T.relMother}</option>
          <option value="Spouse">{T.iAm} {T.relSpouse}</option><option value="Child">{T.iAm} {T.relChild}</option>
        </select>
        <button type="button" onClick={() => send('family')} style={btn}>{T.sendFam}</button>
        <button type="button" onClick={() => send('friend')} style={{ ...btn, background: '#fff', color: '#111', border: '1px solid #d8c5a3' }}>{T.sendFriend}</button>
      </div>
      {msg && <div style={{ marginTop: 6, fontSize: 12, color: '#b3261e' }}>{msg}</div>}
    </div>
  );
}

// ================= FIND YOUR PEOPLE: a new person asks to join someone's family or friends =================
export function FindPeople({ T, selfId }) {
  const [sent, setSent] = useSentRequests();
  const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const btn = { padding: '7px 12px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' };
  // ---- contacts: only numbers and emails leave the phone, never names
  const [conRows, setConRows] = useState(null);
  const [conBusy, setConBusy] = useState(false);
  const [conMsg, setConMsg] = useState('');
  const pickerOk = typeof navigator !== 'undefined' && !!(navigator.contacts && navigator.contacts.select);
  const matchContacts = async (phones, emails) => {
    setConBusy(true); setConMsg(''); setConRows(null);
    try {
      const j = await fetch(`${API_URL}/api/join/contacts`, { method: 'POST', headers: auth, body: JSON.stringify({ phones: phones.slice(0, 1000), emails: emails.slice(0, 1000) }) }).then((r) => r.json());
      if (!j.success) { setConMsg(j.error || T.reqFail); setConRows([]); }
      else { setConRows(j.data); setConMsg(j.data.length ? `${j.data.length} ${T.conFound}` : T.conNone); }
    } catch { setConMsg(T.reqFail); setConRows([]); }
    setConBusy(false);
  };
  const pickContacts = async () => {
    try {
      const picked = await navigator.contacts.select(['tel', 'email'], { multiple: true });
      await matchContacts(picked.flatMap((c) => c.tel || []), picked.flatMap((c) => c.email || []));
    } catch { /* the person closed the picker */ }
  };
  const readContactFile = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const emails = [...new Set((text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map((e) => e.toLowerCase()))];
      const phones = [...new Set((text.match(/\+?\d[\d\s\-().]{6,17}\d/g) || []).map((x) => x.replace(/[^\d+]/g, '')).filter((x) => x.replace(/\D/g, '').length >= 7))];
      if (!emails.length && !phones.length) { setConMsg(T.conBad); setConRows([]); return; }
      await matchContacts(phones, emails);
    } catch { setConMsg(T.conBad); }
  };
  const row = (p) => (
    <div key={p.id} style={{ padding: '10px 12px', background: '#fbf7ee', border: '1px solid #eadcc0', borderRadius: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        {p.photo ? <img src={p.photo} alt="" style={{ width: 38, height: 38, borderRadius: 10, objectFit: 'cover' }} /> : <div style={{ width: 38, height: 38, borderRadius: 10, background: '#eadcc0' }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-word' }}>{p.display_name}{p.nickname ? <span style={{ fontWeight: 400, color: '#888' }}> ({p.nickname})</span> : null}</div>
          {p.location && <div style={{ fontSize: 11, color: '#888' }}>{p.location}</div>}
        </div>
      </div>
      <JoinActions T={T} p={p} sent={sent} setSent={setSent} />
    </div>
  );
  return (
    <div id="find-people" className="card" style={{ padding: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{T.findT}</div>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: '#777', lineHeight: '17px' }}>{T.findHint}</p>
      <div>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{T.conT}</div>
        <p style={{ margin: '0 0 8px', fontSize: 11, color: '#777', lineHeight: '16px' }}>{T.conHint}</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {pickerOk && <button type="button" onClick={pickContacts} disabled={conBusy} style={btn}>{T.conPick}</button>}
          <label style={{ ...btn, background: '#fff', color: '#111', border: '1px solid #d8c5a3', display: 'inline-block' }}>
            {T.conFile}
            <input type="file" accept=".vcf,.csv,text/vcard,text/csv,text/plain" onChange={(e) => { readContactFile(e.target.files && e.target.files[0]); e.target.value = ''; }} style={{ display: 'none' }} />
          </label>
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 10, color: '#aaa', lineHeight: '14px' }}>{T.conHelp}</p>
        {conBusy && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#aaa' }}>…</p>}
        {conMsg && <p style={{ margin: '8px 0 0', fontSize: 12, color: conRows && conRows.length ? '#2e7d32' : '#777' }}>{conMsg}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: conRows && conRows.length ? 10 : 0 }}>
          {(conRows || []).map(row)}
        </div>
      </div>
    </div>
  );
}