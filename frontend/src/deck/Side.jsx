import React, { useState, useEffect, useCallback } from 'react';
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
// NEWS CORNER: the reader first picks a language, then ticks the newspapers; the latest headlines of those papers are shown together.
// The choice is remembered on this device. The list refreshes by itself every 10 minutes.
const NW = {
  en: { pickLang: 'Which language do you read?', pickPapers: 'Which newspapers?', pickHelp: 'Tick the ones you like. You can change this any time.', show: 'Show news', change: 'Change language or newspapers', back: 'Back', next: 'Next', fresh: 'Refresh', updated: 'Updated', from: 'Headlines from', tap: 'Tap a headline to read it on the newspaper’s own site.', none: 'Choose at least one newspaper.', down: 'The news sources are not answering right now. Please try again later.', cant: 'Could not load:', old: 'These headlines may be a little old.', loading: 'Loading headlines…', wait: 'Getting the latest news…' },
  ml: { pickLang: 'ഏത് ഭാഷയിലാണ് വായിക്കുന്നത്?', pickPapers: 'ഏതെല്ലാം പത്രങ്ങൾ?', pickHelp: 'ഇഷ്ടമുള്ളവ ടിക് ചെയ്യൂ. എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.', show: 'വാർത്ത കാണിക്കുക', change: 'ഭാഷയോ പത്രങ്ങളോ മാറ്റുക', back: 'പിന്നോട്ട്', next: 'അടുത്തത്', fresh: 'പുതുക്കുക', updated: 'പുതുക്കിയത്', from: 'തലക്കെട്ടുകൾ', tap: 'തലക്കെട്ടിൽ തൊട്ടാൽ പത്രത്തിന്റെ സൈറ്റിൽ വായിക്കാം.', none: 'ഒരു പത്രമെങ്കിലും തിരഞ്ഞെടുക്കൂ.', down: 'വാർത്താ ഉറവിടങ്ങൾ ഇപ്പോൾ പ്രതികരിക്കുന്നില്ല. പിന്നീട് ശ്രമിക്കൂ.', cant: 'ലഭിച്ചില്ല:', old: 'ഈ തലക്കെട്ടുകൾ അല്പം പഴയതായിരിക്കാം.', loading: 'തലക്കെട്ടുകൾ വരുന്നു…', wait: 'പുതിയ വാർത്തകൾ എടുക്കുന്നു…' },
  hi: { pickLang: 'आप किस भाषा में पढ़ते हैं?', pickPapers: 'कौन-से अख़बार?', pickHelp: 'जो पसंद हों उन पर टिक करें। कभी भी बदल सकते हैं।', show: 'ख़बरें दिखाएँ', change: 'भाषा या अख़बार बदलें', back: 'पीछे', next: 'आगे', fresh: 'ताज़ा करें', updated: 'अपडेट', from: 'सुर्खियाँ', tap: 'सुर्ख़ी पर टैप करके अख़बार की साइट पर पढ़ें।', none: 'कम से कम एक अख़बार चुनें।', down: 'ख़बरों के स्रोत अभी जवाब नहीं दे रहे। बाद में कोशिश करें।', cant: 'नहीं मिले:', old: 'ये सुर्खियाँ थोड़ी पुरानी हो सकती हैं।', loading: 'सुर्खियाँ आ रही हैं…', wait: 'ताज़ा ख़बरें लाई जा रही हैं…' },
};
const NEWS_KEY = 'clandeck_news_v2';
export function NewsCorner({ T }) {
  const siteLang = (() => { try { const l = localStorage.getItem('clandeck_lang'); return NW[l] ? l : 'en'; } catch { return 'en'; } })();
  const L = NW[siteLang];
  const saved = (() => { try { const j = JSON.parse(localStorage.getItem(NEWS_KEY) || 'null'); return j && j.lang && Array.isArray(j.ids) && j.ids.length ? j : null; } catch { return null; } })();
  const [pref, setPref] = useState(saved);
  const [cat, setCat] = useState(null);                      // { languages, sources }
  const [step, setStep] = useState(saved ? 0 : 1);           // 0 news, 1 pick language, 2 pick newspapers
  const [lang, setLang] = useState(saved ? saved.lang : siteLang);
  const [ticks, setTicks] = useState(saved ? saved.ids : []);
  const [st, setSt] = useState({ loading: false, items: [], error: '', stale: false, failed: [], updated: '' });
  useEffect(() => {
    let dead = false;
    fetch(`${API_URL}/api/news/catalog`).then((r) => r.json()).then((j) => { if (!dead && j.success) setCat(j); }).catch(() => {});
    return () => { dead = true; };
  }, []);
  const load = useCallback(async (fresh) => {
    if (!pref) return;
    setSt((x) => ({ ...x, loading: true, error: '' }));
    try {
      const j = await fetch(`${API_URL}/api/news?sources=${encodeURIComponent(pref.ids.join(','))}&limit=12${fresh ? '&fresh=1' : ''}`).then((r) => r.json());
      if (j.success) setSt({ loading: false, items: j.data || [], error: '', stale: !!j.stale, failed: j.failed || [], updated: j.updated || '' });
      else setSt({ loading: false, items: [], error: j.error || L.down, stale: false, failed: j.failed || [], updated: '' });
    } catch { setSt({ loading: false, items: [], error: L.down, stale: false, failed: [], updated: '' }); }
  }, [pref]); // eslint-disable-line
  useEffect(() => { load(false); }, [load]);
  // keep it fresh: every 10 minutes, and when the person comes back to this tab after a while
  useEffect(() => {
    if (!pref) return undefined;
    const t = setInterval(() => load(false), 10 * 60 * 1000);
    const vis = () => { if (document.visibilityState === 'visible' && st.updated && Date.now() - Date.parse(st.updated) > 10 * 60 * 1000) load(false); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [pref, load, st.updated]);
  const papers = cat ? cat.sources.filter((x) => x.lang === lang) : [];
  const chooseLang = (code) => {
    setLang(code);
    const list = cat ? cat.sources.filter((x) => x.lang === code) : [];
    setTicks(saved && saved.lang === code ? saved.ids : list.slice(0, 3).map((x) => x.id));
    setStep(2);
  };
  const flip = (id) => setTicks((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= 8 ? t : [...t, id]));
  const show = () => {
    if (!ticks.length) return;
    const p = { lang, ids: ticks };
    try { localStorage.setItem(NEWS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
    setPref(p); setStep(0);
  };
  const ago = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!Number.isFinite(m) || m < 0) return ''; if (m < 60) return `${Math.max(m, 1)}m`; if (m < 1440) return `${Math.round(m / 60)}h`; return `${Math.round(m / 1440)}d`; };
  const chip = (on) => ({ minHeight: 40, padding: '8px 14px', borderRadius: 999, border: on ? '2px solid #1a1a1a' : '1px solid #d8c5a3', background: on ? '#1a1a1a' : '#fff', color: on ? '#fff' : '#1a1a1a', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' });
  const dark = { minHeight: 40, padding: '8px 16px', borderRadius: 20, border: 'none', background: '#1a1a1a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };
  const light = { ...dark, background: '#fff', color: '#1a1a1a', border: '1px solid #d8c5a3' };
  const names = (ids) => ids.map((id) => (cat && cat.sources.find((x) => x.id === id) || {}).name).filter(Boolean);
  return (
    <div id="news-corner" className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8, gap: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{T.newsT}</span>
        {step === 0 && pref && <button type="button" onClick={() => load(true)} aria-label={L.fresh} title={L.fresh} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, minHeight: 32 }}>↻</button>}
      </div>

      {step === 1 && (
        <div id="news-lang">
          <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600 }}>{L.pickLang}</p>
          {!cat && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{L.loading}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {cat && cat.languages.map((l) => <button key={l.code} type="button" onClick={() => chooseLang(l.code)} style={chip(l.code === lang)}>{l.native}</button>)}
          </div>
          {pref && <div style={{ marginTop: 12 }}><button type="button" onClick={() => setStep(0)} style={light}>{L.back}</button></div>}
        </div>
      )}

      {step === 2 && (
        <div id="news-papers">
          <p style={{ margin: '0 0 2px', fontSize: 13, fontWeight: 600 }}>{L.pickPapers}</p>
          <p style={{ margin: '0 0 8px', fontSize: 11, color: '#888' }}>{L.pickHelp}</p>
          <div style={{ display: 'grid', gap: 4 }}>
            {papers.map((x) => (
              <label key={x.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', border: '1px solid #f0e9dc', background: ticks.includes(x.id) ? '#faf7f2' : '#fff', borderRadius: 10, cursor: 'pointer', fontSize: 13, minHeight: 40 }}>
                <input type="checkbox" checked={ticks.includes(x.id)} onChange={() => flip(x.id)} style={{ width: 20, height: 20 }} />{x.name}
              </label>
            ))}
          </div>
          {!ticks.length && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12, color: '#b3261e' }}>{L.none}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" onClick={() => setStep(1)} style={{ ...light, flex: 1 }}>{L.back}</button>
            <button type="button" disabled={!ticks.length} onClick={show} style={{ ...dark, flex: 2, opacity: ticks.length ? 1 : 0.45 }}>{L.show}</button>
          </div>
        </div>
      )}

      {step === 0 && pref && (
        <>
          {st.loading && !st.items.length && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{L.wait}</p>}
          {!st.loading && st.error && <p style={{ margin: 0, fontSize: 12, color: '#b3261e' }}>{st.error}</p>}
          {st.items.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {st.items.map((n, i) => (
                <a key={n.link + i} href={n.link} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: '9px 0', borderTop: i ? '1px solid #f0e9dc' : 'none', color: '#1a1a1a', textDecoration: 'none' }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5, lineHeight: '18px', wordBreak: 'break-word' }}>{n.title}</div>
                  {n.snippet && <div style={{ fontSize: 11, color: '#777', lineHeight: '16px', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.snippet}</div>}
                  <div style={{ fontSize: 10, color: '#aaa', marginTop: 2 }}>{n.source}{ago(n.published) ? ` · ${ago(n.published)}` : ''}</div>
                </a>
              ))}
            </div>
          )}
          {st.failed.length > 0 && st.items.length > 0 && <p style={{ margin: '6px 0 0', fontSize: 11, color: '#8a6d00' }}>{L.cant} {st.failed.map((f) => f.name).join(', ')}</p>}
          <p style={{ margin: '8px 0 0', fontSize: 10, color: '#aaa', lineHeight: '14px' }}>{L.from} {names(pref.ids).join(', ')}. {L.tap}{st.stale ? ` ${L.old}` : ''}{st.updated ? ` ${L.updated} ${new Date(st.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
          <button type="button" onClick={() => { setLang(pref.lang); setTicks(pref.ids); setStep(1); }} style={{ ...light, width: '100%', marginTop: 8, fontSize: 12 }}>{L.change}</button>
        </>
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