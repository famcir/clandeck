import React, { useState, useEffect } from 'react';
import { API_URL } from './shared.jsx';

// the "Waiting for you" card: people who want to chat, join a group or be added as family
export function WaitingCard({ notes, busyId, onAnswer, onOpen, T, groups = [], err = '' }) {
  const [pick, setPick] = useState({});
  const text = (n) => {
    const who = n.from ? n.from.display_name : 'Someone';
    if (n.kind === 'chat_request') return <><b>{who}</b> wants to chat with you</>;
    if (n.kind === 'group_add') return <><b>{who}</b> added you to the group <b>{n.group_name}</b></>;
    if (n.kind === 'join_family') return <><b>{who}</b> {T.wantsFam} <b>{n.relation_type === 'Child' ? T.relChild : n.relation_type === 'Spouse' ? T.relSpouse : n.relation_type === 'Sibling' ? T.relSibling : n.relation_type === 'Father' ? T.relFather : T.relMother}</b></>;
    if (n.kind === 'join_friend') return <><b>{who}</b> {T.wantsFriend}</>;
    if (n.kind === 'family_add') return <><b>{who}</b> added you as {n.message ? <>{n.message}'s </> : 'their '}<b>{n.relation_type || 'relative'}</b></>;
    return <>{n.message}</>;
  };
  const btn = (bg, fg) => ({ flex: 1, minHeight: 36, padding: '7px 12px', borderRadius: 20, border: bg === '#fff' ? '1px solid #d8c5a3' : 'none', background: bg, color: fg, fontWeight: 600, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' });
  return (
    <div id="waiting-card" className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{T.waiting}</span>
        {notes.length > 0 && <span style={{ background: '#b3261e', color: '#fff', borderRadius: 999, minWidth: 20, height: 20, fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{notes.length}</span>}
      </div>
      {!notes.length && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{T.nothing}</p>}
      {err && <p style={{ margin: '0 0 8px', fontSize: 12, color: '#b3261e' }}>{err}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {notes.map((n) => (
          <div key={n.id} style={{ padding: '10px 12px', background: n.kind === 'info' ? '#f3f7f1' : '#fff8e1', border: `1px solid ${n.kind === 'info' ? '#cfe3c8' : '#f1dc9a'}`, borderRadius: 12, fontSize: 12, minWidth: 0 }}>
            <div style={{ wordBreak: 'break-word', marginBottom: 8 }}>{n.kind === 'info' ? 'ℹ️ ' : '🔔 '}{text(n)}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {n.from && n.kind !== 'info' && <button type="button" onClick={() => onOpen(n.from)} style={btn('#fff', '#1a1a1a')}>View profile</button>}
              {n.kind === 'info'
                ? <button type="button" disabled={busyId === n.id} onClick={() => onAnswer(n, 'dismiss')} style={btn('#111', '#fff')}>OK</button>
                : <>
                    {n.kind === 'join_friend' && groups.length > 0 && (
                      <select aria-label={T.addTo} value={pick[n.id] || (groups.find((g) => g.is_default) || groups[0]).id} onChange={(e) => setPick((p0) => ({ ...p0, [n.id]: e.target.value }))} style={{ flexBasis: '100%', padding: '7px 8px', border: '1px solid #d8c5a3', borderRadius: 8, fontSize: 12, fontFamily: 'inherit', background: '#fff' }}>
                        {groups.map((g) => <option key={g.id} value={g.id}>{T.addTo}: {g.name}</option>)}
                      </select>
                    )}
                    <button type="button" disabled={busyId === n.id} onClick={() => onAnswer(n, 'accept', n.kind === 'join_friend' ? (pick[n.id] || (groups.find((g) => g.is_default) || groups[0] || {}).id) : undefined)} style={btn('#111', '#fff')}>Accept</button>
                    <button type="button" disabled={busyId === n.id} onClick={() => onAnswer(n, 'reject')} style={btn('#fff', '#b3261e')}>Reject</button>
                  </>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ================= NEWS CORNER: headlines from official feeds, read on the publisher's own site =================
export function NewsCorner({ T }) {
  const [sources, setSources] = useState([]);
  const [sel, setSel] = useState(() => { try { return localStorage.getItem('clandeck_news_source') || ''; } catch { return ''; } });
  const [state, setState] = useState({ loading: true, items: [], error: '', stale: false, name: '' });
  useEffect(() => {
    let dead = false;
    fetch(`${API_URL}/api/news/sources`).then((r) => r.json()).then((j) => { if (!dead && j.success) setSources(j.data); }).catch(() => {});
    return () => { dead = true; };
  }, []);
  useEffect(() => {
    let dead = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    fetch(`${API_URL}/api/news?source=${encodeURIComponent(sel)}&limit=5`).then((r) => r.json()).then((j) => {
      if (dead) return;
      if (j.success) setState({ loading: false, items: j.data || [], error: '', stale: !!j.stale, name: j.source ? j.source.name : '' });
      else setState({ loading: false, items: [], error: j.error || T.newsDown, stale: false, name: j.source ? j.source.name : '' });
    }).catch(() => { if (!dead) setState({ loading: false, items: [], error: T.newsDown, stale: false, name: '' }); });
    return () => { dead = true; };
  }, [sel]); // eslint-disable-line
  const pick = (v) => { setSel(v); try { localStorage.setItem('clandeck_news_source', v); } catch { /* ignore */ } };
  const ago = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!Number.isFinite(m) || m < 0) return ''; if (m < 60) return `${Math.max(m, 1)}m`; if (m < 1440) return `${Math.round(m / 60)}h`; return `${Math.round(m / 1440)}d`; };
  const current = sel || (sources[0] && sources[0].id) || '';
  return (
    <div className="card" style={{ padding: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>{T.newsT}</div>
      {sources.length > 1 && (
        <select value={current} onChange={(e) => pick(e.target.value)} aria-label={T.newsT} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #d8c5a3', borderRadius: 8, fontSize: 12, fontFamily: 'inherit', background: '#fff', marginBottom: 8 }}>
          {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      )}
      {state.loading && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{T.newsLoading}</p>}
      {!state.loading && state.error && <p style={{ margin: 0, fontSize: 12, color: '#b3261e' }}>{state.error}</p>}
      {!state.loading && !state.error && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {state.items.map((n, i) => (
            <a key={n.link + i} href={n.link} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: '9px 0', borderTop: i ? '1px solid #f0e9dc' : 'none', color: '#1a1a1a', textDecoration: 'none' }}>
              <div style={{ fontWeight: 600, fontSize: 12, lineHeight: '17px', wordBreak: 'break-word' }}>{n.title}</div>
              {n.snippet && <div style={{ fontSize: 11, color: '#777', lineHeight: '16px', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.snippet}</div>}
              {ago(n.published) && <div style={{ fontSize: 10, color: '#aaa', marginTop: 2 }}>{ago(n.published)}</div>}
            </a>
          ))}
          <p style={{ margin: '8px 0 0', fontSize: 10, color: '#aaa', lineHeight: '14px' }}>{T.newsCredit} {state.name}. {T.newsOpen}{state.stale ? ` ${T.newsOld}` : ''}</p>
        </div>
      )}
    </div>
  );
}

// ================= AD SLOTS =================
// Shows a labelled empty box until real ads are switched on. To go live, put these in the frontend .env.production
// (Google AdSense) and rebuild:  VITE_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX
//                                VITE_ADSENSE_SLOT_BANNER=<slot id of the thin banner>
//                                VITE_ADSENSE_SLOT_SQUARE=<slot id of the square ad>
// To hide the empty boxes until then, add  VITE_HIDE_AD_PLACEHOLDERS=1
// only real-looking AdSense values switch ads on (so example text like ca-pub-XXXX or ... is ignored)
const adClient = String(import.meta.env.VITE_ADSENSE_CLIENT || '').trim();
const adSlot = (v) => (/^\d{6,}$/.test(String(v || '').trim()) ? String(v).trim() : '');
const ADS = {
  client: /^ca-pub-\d{10,}$/.test(adClient) ? adClient : '',
  banner: adSlot(import.meta.env.VITE_ADSENSE_SLOT_BANNER),
  square: adSlot(import.meta.env.VITE_ADSENSE_SLOT_SQUARE),
  hidePlaceholder: import.meta.env.VITE_HIDE_AD_PLACEHOLDERS === '1',
};

export function AdSlot({ kind, style }) {
  const slotId = ADS[kind];
  const live = !!(ADS.client && slotId);
  const isBanner = kind === 'banner';
  useEffect(() => {
    if (!live) return;
    try {
      if (!document.querySelector('script[data-clandeck-ads]')) {
        const sc = document.createElement('script');
        sc.async = true; sc.crossOrigin = 'anonymous'; sc.setAttribute('data-clandeck-ads', '1');
        sc.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADS.client}`;
        document.head.appendChild(sc);
      }
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch { /* ads must never break the page */ }
  }, [live]);
  if (!live && ADS.hidePlaceholder) return null;
  const box = isBanner ? { width: '100%', height: 'clamp(50px, 6vw, 80px)' } : { width: '100%', maxWidth: 300, aspectRatio: '1 / 1' };
  return (
    <div aria-label="Advertisement" style={{ ...box, boxSizing: 'border-box', overflow: 'hidden', borderRadius: 14, border: live ? 'none' : '1px dashed #d8c5a3', background: live ? 'transparent' : '#fffefb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', ...style }}>
      {live ? (
        <ins className="adsbygoogle" style={{ display: 'block', width: '100%', height: '100%' }} data-ad-client={ADS.client} data-ad-slot={slotId} data-ad-format={isBanner ? 'horizontal' : 'rectangle'} data-full-width-responsive={isBanner ? 'true' : 'false'} />
      ) : (
        <>
          <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: 2, color: '#b8a98a' }}>ADVERTISEMENT</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#c9bb9d', marginTop: 2 }}>{isBanner ? 'Banner ad space' : 'Square ad space'}</span>
        </>
      )}
    </div>
  );
}