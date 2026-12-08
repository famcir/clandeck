import React, { useState, useEffect } from 'react';
import { pg } from './api.js';
import { PT } from './strings.js';
import { Logo, roleText } from './common.jsx';

// the "Your pages" card on the Deck: my pages (newest first), waiting-to-join badges, and a Create button
export function PagesCard({ lang, go }) {
  const P = PT[lang] || PT.en;
  const [rows, setRows] = useState(null);
  useEffect(() => { let dead = false; pg('/api/pages/mine').then((r) => { if (!dead) setRows(r.ok ? r.data.filter((p) => !p.deleted_at) : []); }); return () => { dead = true; }; }, []);
  const waiting = (rows || []).reduce((n, p) => n + (p.pending_count || 0), 0);
  const show = (rows || []).slice(0, 3);
  const btn = (dark) => ({ minHeight: 40, padding: '8px 14px', borderRadius: 10, border: dark ? 'none' : '1px solid #d8c5a3', background: dark ? '#1a1a1a' : '#fff', color: dark ? '#fff' : '#1a1a1a', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' });
  return (
    <div id="pages-card" className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{P.myPages}</span>
        {waiting > 0 && <span title={P.newReq} style={{ background: '#b3261e', color: '#fff', borderRadius: 999, minWidth: 20, height: 20, fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{waiting}</span>}
      </div>
      {rows === null && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{P.loading}</p>}
      {rows && !rows.length && <p style={{ margin: '0 0 10px', fontSize: 12, color: '#777', lineHeight: '17px' }}>{P.hubSub}</p>}
      <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
        {show.map((p) => (
          <button key={p.id} type="button" onClick={() => go(`/page/${p.slug}`)} style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', width: '100%', padding: '8px 10px', borderRadius: 10, border: '1px solid #f0e9dc', background: '#faf7f2', cursor: 'pointer', fontFamily: 'inherit', minHeight: 48 }}>
            <Logo page={p} size={34} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <span style={{ display: 'block', fontSize: 11, color: '#777' }}>{roleText(P, p.you)} · {p.member_count} {p.member_count === 1 ? P.member : P.members}</span>
            </span>
            {p.pending_count > 0 && <span style={{ background: '#b3261e', color: '#fff', borderRadius: 999, minWidth: 18, height: 18, fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>{p.pending_count}</span>}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => go('/pages/new')} style={{ ...btn(true), flex: 1 }}>{P.create}</button>
        {rows && rows.length > 0 && <button type="button" onClick={() => go('/pages')} style={btn(false)}>{P.seeAll}</button>}
      </div>
    </div>
  );
}
