import React, { useState, useEffect, useCallback } from 'react';
import { API_URL, Avatar } from './shared.jsx';

// SCRAP WALL: short messages from family and friends on a profile (280 letters, emoji welcome).
//  * a scrap from a friend waits for the wall's owner: Post as Public / Post as Private / Remove
//  * posted scraps can be replied to (anyone who can read the wall on a public scrap; only the writer and the owner on a private one)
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

// words for the new parts (the older wall words still come from T). Malayalam and Hindi are a first draft for a native check.
const W = {
  en: { privMe: 'Private – only you can see this', privReply: 'Private reply', privReplyHelp: 'Only the scrap’s writer and the wall owner see it', okTitle: 'Waiting for your OK', pubBtn: 'Post – everyone can see', privBtn: 'Post – only I can see', rmBtn: 'Remove', always: 'Always post {name} without asking', waiting: 'Waiting for approval', priv: 'Private – only you and {name} can see this', privMine: 'Private – only you and the wall owner can see this', removed: 'Not posted', reply: 'Reply', replies: '{n} replies', replyOne: '1 reply', writeReply: 'Write a reply…', send: 'Send', makePriv: 'Make private', makePub: 'Make public', settings: 'Wall settings', autoFam: 'Post my family’s scraps without asking', trusted: 'People I always post', noTrusted: 'No one yet. Tick “Always post” when you accept a scrap.', stop: 'Stop', hide: 'Hide', ownerNote: 'Only you can see this until you post it.', fail: 'Could not do that. Please try again.' },
  ml: { privMe: 'സ്വകാര്യം – നിങ്ങൾക്കു മാത്രം കാണാം', privReply: 'സ്വകാര്യ മറുപടി', privReplyHelp: 'സ്ക്രാപ്പ് എഴുതിയ ആളും വാളിന്റെ ഉടമയും മാത്രം കാണും', okTitle: 'നിങ്ങളുടെ സമ്മതത്തിനായി കാത്തിരിക്കുന്നു', pubBtn: 'പോസ്റ്റ് – എല്ലാവർക്കും കാണാം', privBtn: 'പോസ്റ്റ് – എനിക്കു മാത്രം കാണാം', rmBtn: 'നീക്കം ചെയ്യുക', always: '{name} എഴുതുന്നത് ചോദിക്കാതെ പോസ്റ്റ് ചെയ്യുക', waiting: 'അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു', priv: 'സ്വകാര്യം – നിങ്ങൾക്കും {name} നും മാത്രം കാണാം', privMine: 'സ്വകാര്യം – നിങ്ങൾക്കും വാളിന്റെ ഉടമയ്ക്കും മാത്രം കാണാം', removed: 'പോസ്റ്റ് ചെയ്തില്ല', reply: 'മറുപടി', replies: '{n} മറുപടികൾ', replyOne: '1 മറുപടി', writeReply: 'മറുപടി എഴുതുക…', send: 'അയയ്ക്കുക', makePriv: 'സ്വകാര്യമാക്കുക', makePub: 'പരസ്യമാക്കുക', settings: 'വാൾ ക്രമീകരണം', autoFam: 'എന്റെ കുടുംബത്തിന്റെ സ്ക്രാപ്പുകൾ ചോദിക്കാതെ പോസ്റ്റ് ചെയ്യുക', trusted: 'ഞാൻ എപ്പോഴും പോസ്റ്റ് ചെയ്യുന്നവർ', noTrusted: 'ആരുമില്ല. സ്ക്രാപ്പ് സ്വീകരിക്കുമ്പോൾ “എപ്പോഴും പോസ്റ്റ് ചെയ്യുക” ടിക് ചെയ്യുക.', stop: 'നിർത്തുക', hide: 'മറയ്ക്കുക', ownerNote: 'നിങ്ങൾ പോസ്റ്റ് ചെയ്യുന്നതുവരെ ഇത് നിങ്ങൾക്കു മാത്രമേ കാണൂ.', fail: 'ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.' },
  hi: { privMe: 'निजी – सिर्फ़ आप देख सकते हैं', privReply: 'निजी जवाब', privReplyHelp: 'सिर्फ़ स्क्रैप लिखने वाला और दीवार का मालिक देखेंगे', okTitle: 'आपकी मंज़ूरी का इंतज़ार', pubBtn: 'पोस्ट – सबको दिखे', privBtn: 'पोस्ट – सिर्फ़ मुझे दिखे', rmBtn: 'हटाएँ', always: '{name} को बिना पूछे पोस्ट करें', waiting: 'मंज़ूरी का इंतज़ार', priv: 'निजी – सिर्फ़ आप और {name} देख सकते हैं', privMine: 'निजी – सिर्फ़ आप और दीवार के मालिक देख सकते हैं', removed: 'पोस्ट नहीं हुआ', reply: 'जवाब', replies: '{n} जवाब', replyOne: '1 जवाब', writeReply: 'जवाब लिखें…', send: 'भेजें', makePriv: 'निजी करें', makePub: 'सबके लिए करें', settings: 'दीवार की सेटिंग', autoFam: 'मेरे परिवार के स्क्रैप बिना पूछे पोस्ट करें', trusted: 'जिन्हें मैं हमेशा पोस्ट करता/करती हूँ', noTrusted: 'अभी कोई नहीं। स्क्रैप स्वीकार करते समय “हमेशा पोस्ट करें” चुनें।', stop: 'बंद करें', hide: 'छिपाएँ', ownerNote: 'पोस्ट करने तक यह सिर्फ़ आपको दिखेगा।', fail: 'यह नहीं हो सका। फिर कोशिश करें।' },
};
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] == null ? '' : o[k]));

export function ScrapWall({ T, profileId }) {
  const lang = (() => { try { const l = localStorage.getItem('clandeck_lang'); return W[l] ? l : 'en'; } catch { return 'en'; } })();
  const L = W[lang];
  const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
  const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const call = async (path, method, body) => { try { const r = await fetch(`${API_URL}${path}`, { method, headers: hdr, body: body ? JSON.stringify(body) : undefined }); return await r.json(); } catch { return { success: false, error: L.fail }; } };
  const [wall, setWall] = useState(null);       // { can_write, mine, data: [], settings, trusted } or false when the wall is private
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [askDel, setAskDel] = useState('');
  const [open, setOpen] = useState('');         // scrap whose replies are open
  const [rtext, setRtext] = useState('');
  const [rpriv, setRpriv] = useState(false);
  const [always, setAlways] = useState({});
  const [showSet, setShowSet] = useState(false);
  const load = useCallback(async () => {
    const j = await call(`/api/scraps?profile_id=${encodeURIComponent(profileId)}`, 'GET');
    setWall(j.success ? j : false);
  }, [profileId]); // eslint-disable-line
  useEffect(() => { setWall(null); setText(''); setErr(''); setAskDel(''); setOpen(''); setShowSet(false); load(); }, [load]);

  const post = async (e) => {
    if (e) e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setErr('');
    const j = await call('/api/scraps', 'POST', { profile_id: profileId, body: text });
    if (!j.success) setErr(j.error || T.sFail); else { setText(''); setWall((w) => ({ ...w, data: [j.data, ...(w.data || [])] })); }
    setBusy(false);
  };
  const del = async (id) => {
    const j = await call(`/api/scraps/${encodeURIComponent(id)}`, 'DELETE');
    if (j.success) { setWall((w) => ({ ...w, data: w.data.filter((x) => x.id !== id) })); setAskDel(''); } else setErr(j.error || T.sFail);
  };
  const decide = async (s, action) => {
    setErr('');
    const j = await call(`/api/scraps/${encodeURIComponent(s.id)}/decide`, 'POST', { action, always: action === 'public' && !!always[s.id] });
    if (!j.success) return setErr(j.error || T.sFail);
    if (action === 'remove') setWall((w) => ({ ...w, data: w.data.filter((x) => x.id !== s.id) }));
    else { setWall((w) => ({ ...w, data: w.data.map((x) => (x.id === s.id ? { ...x, status: j.status, can_reply: true } : x)) })); if (action === 'public' && always[s.id]) load(); }
  };
  const sendReply = async (s) => {
    if (!rtext.trim()) return;
    setErr('');
    const j = await call(`/api/scraps/${encodeURIComponent(s.id)}/replies`, 'POST', { body: rtext, private: rpriv });
    if (!j.success) return setErr(j.error || T.sFail);
    setRtext(''); setRpriv(false);
    setWall((w) => ({ ...w, data: w.data.map((x) => (x.id === s.id ? { ...x, replies: [...x.replies, j.data], reply_count: x.reply_count + 1 } : x)) }));
  };
  const delReply = async (s, r) => {
    const j = await call(`/api/scraps/replies/${encodeURIComponent(r.id)}`, 'DELETE');
    if (j.success) setWall((w) => ({ ...w, data: w.data.map((x) => (x.id === s.id ? { ...x, replies: x.replies.filter((y) => y.id !== r.id), reply_count: Math.max(0, x.reply_count - 1) } : x)) })); else setErr(j.error || T.sFail);
  };
  const flipReply = async (s, r) => {
    const v = r.visibility === 'private' ? 'public' : 'private';
    const j = await call(`/api/scraps/replies/${encodeURIComponent(r.id)}`, 'PUT', { visibility: v });
    if (j.success) setWall((w) => ({ ...w, data: w.data.map((x) => (x.id === s.id ? { ...x, replies: x.replies.map((y) => (y.id === r.id ? { ...y, visibility: v } : y)) } : x)) })); else setErr(j.error || T.sFail);
  };
  const setAuto = async (v) => { const j = await call('/api/scraps/settings', 'PUT', { auto_family: v }); if (j.success) setWall((w) => ({ ...w, settings: j.settings })); else setErr(j.error || T.sFail); };
  const untrust = async (p) => { const j = await call(`/api/scraps/trusted/${encodeURIComponent(p.id)}`, 'DELETE'); if (j.success) setWall((w) => ({ ...w, trusted: w.trusted.filter((x) => x.id !== p.id) })); };

  if (wall === null || wall === false) return null;       // loading, or somebody else's private wall
  const b = { padding: '6px 14px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', minHeight: 32 };
  const plain = { ...b, background: '#fff', color: '#1a1a1a', border: '1px solid #d8c5a3' };
  const link = { border: 'none', background: 'none', color: '#6b5a3a', cursor: 'pointer', fontSize: 12, textDecoration: 'underline', padding: '4px 2px', fontFamily: 'inherit' };
  const left = 280 - [...text].length;
  const waitingList = wall.mine ? wall.data.filter((s) => s.status === 'waiting') : [];
  const rest = wall.data.filter((s) => !(wall.mine && s.status === 'waiting'));

  const row = (s) => (
    <div key={s.id} style={{ display: 'flex', gap: 10, padding: '10px 12px', background: s.status === 'public' ? '#fbf7ee' : '#f4f1ea', border: '1px solid #eadcc0', borderRadius: 12 }}>
      <Avatar p={s.author} size={34} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 13 }}>{s.author.display_name}</b>
          <span style={{ fontSize: 11, color: '#999' }}>{ago(s.created_at)}</span>
          {s.can_delete && askDel !== s.id && <button type="button" onClick={() => setAskDel(s.id)} aria-label={T.mDelQ} title={T.mDelQ} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: '#999', cursor: 'pointer', fontSize: 15, lineHeight: 1, minHeight: 28 }}>🗑</button>}
        </div>
        {s.status === 'waiting' && <div style={{ fontSize: 11, color: '#8a6d00', marginTop: 2 }}>⏳ {wall.mine ? L.ownerNote : L.waiting}</div>}
        {s.status === 'private' && <div style={{ fontSize: 11, color: '#6b5a3a', marginTop: 2 }}>🔒 {wall.mine ? (s.is_mine ? L.privMe : fill(L.priv, { name: s.author.display_name })) : L.privMine}</div>}
        {s.status === 'removed' && <div style={{ fontSize: 11, color: '#b3261e', marginTop: 2 }}>🚫 {L.removed}</div>}
        <div style={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 2 }}>{s.body}</div>
        {askDel === s.id && (
          <div style={{ marginTop: 6, fontSize: 12 }}>{T.mDelQ} <button type="button" onClick={() => del(s.id)} style={{ ...b, background: '#b3261e', padding: '3px 10px', fontSize: 11 }}>{T.mYes}</button> <button type="button" onClick={() => setAskDel('')} style={{ ...plain, padding: '3px 10px', fontSize: 11 }}>{T.mNo}</button></div>
        )}
        {s.status !== 'waiting' && s.status !== 'removed' && (
          <div style={{ display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
            {(s.can_reply || s.reply_count > 0) && <button type="button" onClick={() => { setOpen(open === s.id ? '' : s.id); setRtext(''); setRpriv(false); }} style={link}>💬 {open === s.id ? L.hide : s.reply_count ? (s.reply_count === 1 ? L.replyOne : fill(L.replies, { n: s.reply_count })) : L.reply}</button>}
            {wall.mine && <button type="button" onClick={() => decide(s, s.status === 'public' ? 'private' : 'public')} style={link}>{s.status === 'public' ? `🔒 ${L.makePriv}` : `🌐 ${L.makePub}`}</button>}
          </div>
        )}
        {open === s.id && (
          <div style={{ marginTop: 6, paddingLeft: 8, borderLeft: '2px solid #e8d5b0', display: 'grid', gap: 6 }}>
            {s.replies.map((r) => (
              <div key={r.id} style={{ display: 'flex', gap: 8 }}>
                <Avatar p={r.author} size={24} />
                <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: '18px' }}>
                  <b>{r.author.display_name}</b> <span style={{ fontSize: 11, color: '#999' }}>{ago(r.created_at)}</span>
                  {r.visibility === 'private' && <span title={L.privReplyHelp} style={{ fontSize: 11, color: '#6b5a3a', marginLeft: 6 }}>🔒 {L.privReply}</span>}
                  {r.can_delete && <button type="button" onClick={() => flipReply(s, r)} style={{ ...link, fontSize: 11, marginLeft: 6 }}>{r.visibility === 'private' ? `🌐 ${L.makePub}` : `🔒 ${L.makePriv}`}</button>}
                  {r.can_delete && <button type="button" onClick={() => delReply(s, r)} aria-label={T.mDelQ} style={{ border: 'none', background: 'none', color: '#aaa', cursor: 'pointer', fontSize: 12, marginLeft: 6 }}>🗑</button>}
                  <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{r.body}</div>
                </div>
              </div>
            ))}
            {s.can_reply && (
              <form onSubmit={(e) => { e.preventDefault(); sendReply(s); }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input value={rtext} onChange={(e) => setRtext(e.target.value)} placeholder={L.writeReply} aria-label={L.reply} maxLength={280} style={{ flex: 1, minWidth: 0, padding: '6px 10px', border: '1px solid #d8c5a3', borderRadius: 16, fontSize: 13, fontFamily: 'inherit' }} />
                  <button type="submit" disabled={!rtext.trim()} style={{ ...b, opacity: rtext.trim() ? 1 : 0.5 }}>{L.send}</button>
                </div>
                {s.status === 'public' && <label title={L.privReplyHelp} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginTop: 4, cursor: 'pointer' }}><input type="checkbox" checked={rpriv} onChange={(e) => setRpriv(e.target.checked)} style={{ width: 16, height: 16 }} />🔒 {L.privReply}</label>}
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div id="scrap-wall" className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#888', letterSpacing: '1px', flex: 1 }}>{T.scrap}</div>
        {wall.mine && <button type="button" onClick={() => setShowSet(!showSet)} aria-label={L.settings} title={L.settings} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, minHeight: 32 }}>⚙️</button>}
      </div>

      {wall.mine && showSet && wall.settings && (
        <div id="scrap-settings" style={{ background: '#faf7f2', border: '1px solid #f0e9dc', borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={!!wall.settings.auto_family} onChange={(e) => setAuto(e.target.checked)} style={{ width: 20, height: 20 }} />{L.autoFam}
          </label>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#888', letterSpacing: 1, margin: '12px 0 6px' }}>{L.trusted.toUpperCase()}</div>
          {!wall.trusted.length && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{L.noTrusted}</p>}
          {wall.trusted.map((p) => (
            <div key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <Avatar p={p} size={26} /><span style={{ flex: 1, fontSize: 13 }}>{p.display_name}</span>
              <button type="button" onClick={() => untrust(p)} style={{ ...plain, padding: '3px 10px', fontSize: 11 }}>{L.stop}</button>
            </div>
          ))}
        </div>
      )}

      {waitingList.length > 0 && (
        <div id="scrap-waiting" style={{ background: '#fff8e1', border: '1px solid #f1dc9a', borderRadius: 12, padding: 10, marginBottom: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>⏳ {L.okTitle} ({waitingList.length})</div>
          {waitingList.map((s) => (
            <div key={s.id} style={{ background: '#fff', border: '1px solid #f1e6bf', borderRadius: 10, padding: 10, marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar p={s.author} size={28} /><b style={{ fontSize: 13 }}>{s.author.display_name}</b><span style={{ fontSize: 11, color: '#999' }}>{ago(s.created_at)}</span></div>
              <div style={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: '6px 0 8px' }}>{s.body}</div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, marginBottom: 8, cursor: 'pointer' }}><input type="checkbox" checked={!!always[s.id]} onChange={(e) => setAlways((a) => ({ ...a, [s.id]: e.target.checked }))} style={{ width: 18, height: 18 }} />{fill(L.always, { name: s.author.display_name })}</label>
              <div style={{ display: 'grid', gap: 6 }}>
                <button type="button" onClick={() => decide(s, 'public')} style={{ ...b, minHeight: 40, background: '#1f8f4a' }}>🌐 {L.pubBtn}</button>
                <button type="button" onClick={() => decide(s, 'private')} style={{ ...b, minHeight: 40 }}>🔒 {L.privBtn}</button>
                <button type="button" onClick={() => decide(s, 'remove')} style={{ ...plain, minHeight: 40, color: '#b3261e' }}>{L.rmBtn}</button>
              </div>
            </div>
          ))}
        </div>
      )}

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
      {!rest.length && !waitingList.length && <p style={{ margin: 0, fontSize: 12, color: '#aaa' }}>{T.sNone}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rest.map((s) => row(s))}
      </div>
    </div>
  );
}