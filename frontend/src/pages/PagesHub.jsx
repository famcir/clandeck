import React, { useState, useEffect, useCallback } from 'react';
import { pg } from './api.js';
import { PageFrame, Logo, Card, H, btn, C, usePT, roleText } from './common.jsx';

// "Pages": my pages (and ones I deleted in the last 30 days), a big Create button, and how it works
export default function PagesHub({ go }) {
  const [P, lang, setLang] = usePT();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const r = await pg('/api/pages/mine');
    if (r.ok) { setRows(r.data); setErr(''); } else { setRows([]); setErr(r.http === 401 ? P.loginAgain : P.fail); }
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  const restore = async (p) => { const r = await pg(`/api/pages/${encodeURIComponent(p.id)}/restore`, { method: 'POST' }); if (r.ok) load(); else setErr(r.error || P.fail); };
  const day = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };

  return (
    <PageFrame go={go} lang={lang} setLang={setLang}>
      <Card style={{ textAlign: 'center', padding: '26px 18px' }}>
        <h1 style={{ margin: '0 0 8px', fontSize: 24, lineHeight: '30px' }}>{P.hubLead}</h1>
        <p style={{ margin: '0 auto 16px', maxWidth: 560, color: '#555', fontSize: 15, lineHeight: '22px' }}>{P.hubSub}</p>
        <button type="button" onClick={() => go('/pages/new')} style={btn('dark', { fontSize: 16, minHeight: 50, padding: '12px 28px' })}>{P.create}</button>
      </Card>

      <div style={{ marginTop: 16 }}>
        <H>{P.yourPages}</H>
        {err && <p role="alert" style={{ color: C.red, fontSize: 14 }}>{err}</p>}
        {rows === null && <p style={{ color: C.soft }}>{P.loading}</p>}
        {rows && !rows.length && !err && <Card><p style={{ margin: 0, color: '#555' }}>{P.none}</p></Card>}
        <div style={{ display: 'grid', gap: 10 }}>
          {(rows || []).map((p) => (
            <Card key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', opacity: p.deleted_at ? 0.75 : 1 }}>
              <Logo page={p} size={52} />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{p.name}</div>
                <div style={{ fontSize: 13, color: '#666', marginTop: 2 }}>{roleText(P, p.you)} · {p.member_count} {p.member_count === 1 ? P.member : P.members}</div>
                {p.deleted_at
                  ? <div style={{ fontSize: 12, color: C.red, marginTop: 4 }}>{P.closed}. {P.backUntil} {day(p.restore_until)}</div>
                  : p.pending_count > 0 && <div style={{ fontSize: 12, marginTop: 4 }}><span style={{ background: C.red, color: '#fff', borderRadius: 999, padding: '2px 8px', fontWeight: 700 }}>{p.pending_count}</span> {P.newReq}</div>}
              </div>
              {p.deleted_at
                ? <button type="button" onClick={() => restore(p)} style={btn('dark')}>{P.bringBack}</button>
                : <button type="button" onClick={() => go(`/page/${p.slug}`)} style={btn('dark')}>{P.open}</button>}
            </Card>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 22 }}>
        <H>{P.how}</H>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {[[1, P.how1t, P.how1], [2, P.how2t, P.how2], [3, P.how3t, P.how3]].map(([n, t, d]) => (
            <Card key={n}>
              <div style={{ width: 30, height: 30, borderRadius: '50%', background: C.ink, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, marginBottom: 8 }}>{n}</div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{t}</div>
              <div style={{ fontSize: 13, color: '#555', lineHeight: '19px' }}>{d}</div>
            </Card>
          ))}
        </div>
      </div>
    </PageFrame>
  );
}
