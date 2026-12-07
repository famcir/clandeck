import React, { useState, useEffect, useCallback } from 'react';
import { API_URL, Avatar } from './shared.jsx';

// SCRAP WALL: short messages from family and friends on a profile. Text and emoji only (280 letters).
const ago = (iso) => {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  if (m < 10080) return `${Math.round(m / 1440)}d`;
  return new Date(t).toLocaleDateString();
};

export function ScrapWall({ T, profileId }) {
  const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
  const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const [wall, setWall] = useState(null);       // { can_write, mine, data: [] } or false when the wall is private
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [askDel, setAskDel] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API_URL}/api/scraps?profile_id=${encodeURIComponent(profileId)}`, { headers: hdr });
      const j = await r.json();
      setWall(j.success ? j : false);
    } catch { setWall(false); }
  }, [profileId]); // eslint-disable-line
  useEffect(() => { setWall(null); setText(''); setErr(''); setAskDel(''); load(); }, [load]);
  const post = async (e) => {
    if (e) e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setErr('');
    try {
      const j = await fetch(`${API_URL}/api/scraps`, { method: 'POST', headers: hdr, body: JSON.stringify({ profile_id: profileId, body: text }) }).then((r) => r.json());
      if (!j.success) { setErr(j.error || T.sFail); } else { setText(''); setWall((w) => ({ ...w, data: [j.data, ...(w.data || [])] })); }
    } catch { setErr(T.sFail); }
    setBusy(false);
  };
  const del = async (id) => {
    try {
      const j = await fetch(`${API_URL}/api/scraps/${encodeURIComponent(id)}`, { method: 'DELETE', headers: hdr }).then((r) => r.json());
      if (j.success) { setWall((w) => ({ ...w, data: w.data.filter((x) => x.id !== id) })); setAskDel(''); } else setErr(j.error || T.sFail);
    } catch { setErr(T.sFail); }
  };
  if (wall === null || wall === false) return null;       // loading, or somebody else's private wall
  const b = { padding: '6px 14px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' };
  const left = 280 - [...text].length;
  return (
    <div id="scrap-wall" className="card" style={{ padding: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#888', letterSpacing: '1px', marginBottom: 8 }}>{T.scrap}</div>
      {wall.can_write ? (
        <form onSubmit={post} style={{ marginBottom: 12 }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={T.sPlace} aria-label={T.scrap} rows={2}
            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #d8c5a3', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <span style={{ fontSize: 11, color: left < 0 ? '#b3261e' : '#aaa' }}>{left}</span>
            <button type="submit" disabled={busy || !text.trim() || left < 0} style={{ ...b, opacity: busy || !text.trim() || left < 0 ? 0.5 : 1 }}>{T.sPost}</button>
          </div>
        </form>
      ) : <p style={{ margin: '0 0 10px', fontSize: 12, color: '#8a7a5c' }}>{T.sOnly}</p>}
      {err && <p role="alert" style={{ margin: '0 0 8px', fontSize: 12, color: '#b3261e' }}>{err}</p>}
      {!wall.data.length && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{T.sNone}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {wall.data.map((s) => (
          <div key={s.id} style={{ display: 'flex', gap: 10, padding: '10px 12px', background: '#fbf7ee', border: '1px solid #eadcc0', borderRadius: 12 }}>
            <Avatar p={s.author} size={34} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ fontSize: 13 }}>{s.author.display_name}</b>
                <span style={{ fontSize: 11, color: '#999' }}>{ago(s.created_at)}</span>
                {s.can_delete && askDel !== s.id && <button type="button" onClick={() => setAskDel(s.id)} aria-label={T.mDelQ} title={T.mDelQ} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: '#999', cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>}
              </div>
              <div style={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 2 }}>{s.body}</div>
              {askDel === s.id && (
                <div style={{ marginTop: 6, fontSize: 12 }}>{T.mDelQ} <button type="button" onClick={() => del(s.id)} style={{ ...b, background: '#b3261e', padding: '3px 10px', fontSize: 11 }}>{T.mYes}</button> <button type="button" onClick={() => setAskDel('')} style={{ ...b, background: '#fff', color: '#111', border: '1px solid #d8c5a3', padding: '3px 10px', fontSize: 11 }}>{T.mNo}</button></div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}