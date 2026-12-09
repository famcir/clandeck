import React, { useState, useEffect, useCallback, useRef } from 'react';
import { API_URL, Avatar, readAsDataUrl, jpegOf } from './shared.jsx';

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
  en: { write: 'Handwrite', hwTitle: 'Write with your finger or mouse', pen: 'Pen', thin: 'Thin', mid: 'Medium', bold: 'Bold', eraser: 'Eraser', undo: 'Undo', clearAll: 'Clear', paper: 'Paper', useIt: 'Use this', cancel: 'Cancel', blank: 'Write or draw something first.', photo: 'Photo or GIF', voice: 'Voice', rec: 'Recording…', stopRec: 'Stop', secs: 'seconds', drop: 'Remove', gifBig: 'That GIF is too big. GIFs can be up to 256 KB.', picBad: 'Could not use that picture.', micNo: 'The microphone is not available. Please allow it in your browser.', micBad: 'This browser cannot record voice. Please use Chrome.', notPic: 'Please choose a picture or a GIF.', tooBig: 'That picture is still too big.', privMe: 'Private – only you can see this', privReply: 'Private reply', privReplyHelp: 'Only the scrap’s writer and the wall owner see it', okTitle: 'Waiting for your OK', pubBtn: 'Post – everyone can see', privBtn: 'Post – only I can see', rmBtn: 'Remove', always: 'Always post {name} without asking', waiting: 'Waiting for approval', priv: 'Private – only you and {name} can see this', privMine: 'Private – only you and the wall owner can see this', removed: 'Not posted', reply: 'Reply', replies: '{n} replies', replyOne: '1 reply', writeReply: 'Write a reply…', send: 'Send', makePriv: 'Make private', makePub: 'Make public', settings: 'Wall settings', autoFam: 'Post my family’s scraps without asking', trusted: 'People I always post', noTrusted: 'No one yet. Tick “Always post” when you accept a scrap.', stop: 'Stop', hide: 'Hide', ownerNote: 'Only you can see this until you post it.', fail: 'Could not do that. Please try again.' },
  ml: { write: 'കൈയെഴുത്ത്', hwTitle: 'വിരൽ കൊണ്ടോ മൗസ് കൊണ്ടോ എഴുതൂ', pen: 'പേന', thin: 'നേർത്ത', mid: 'ഇടത്തരം', bold: 'കട്ടി', eraser: 'റബ്ബർ', undo: 'തിരിച്ചാക്കുക', clearAll: 'മായ്ക്കുക', paper: 'പേപ്പർ', useIt: 'ഇത് ഉപയോഗിക്കുക', cancel: 'വേണ്ട', blank: 'ആദ്യം എന്തെങ്കിലും എഴുതുകയോ വരയ്ക്കുകയോ ചെയ്യൂ.', photo: 'ഫോട്ടോ / GIF', voice: 'ശബ്ദം', rec: 'റെക്കോർഡ് ചെയ്യുന്നു…', stopRec: 'നിർത്തുക', secs: 'സെക്കൻഡ്', drop: 'നീക്കം ചെയ്യുക', gifBig: 'ഈ GIF വളരെ വലുതാണ്. GIF 256 KB വരെ ആകാം.', picBad: 'ആ ചിത്രം ഉപയോഗിക്കാൻ കഴിഞ്ഞില്ല.', micNo: 'മൈക്രോഫോൺ ലഭ്യമല്ല. ബ്രൗസറിൽ അനുവദിക്കൂ.', micBad: 'ഈ ബ്രൗസറിൽ ശബ്ദം റെക്കോർഡ് ചെയ്യാനാവില്ല. Chrome ഉപയോഗിക്കൂ.', notPic: 'ഒരു ചിത്രമോ GIF ഓ തിരഞ്ഞെടുക്കൂ.', tooBig: 'ആ ചിത്രം ഇപ്പോഴും വലുതാണ്.', privMe: 'സ്വകാര്യം – നിങ്ങൾക്കു മാത്രം കാണാം', privReply: 'സ്വകാര്യ മറുപടി', privReplyHelp: 'സ്ക്രാപ്പ് എഴുതിയ ആളും വാളിന്റെ ഉടമയും മാത്രം കാണും', okTitle: 'നിങ്ങളുടെ സമ്മതത്തിനായി കാത്തിരിക്കുന്നു', pubBtn: 'പോസ്റ്റ് – എല്ലാവർക്കും കാണാം', privBtn: 'പോസ്റ്റ് – എനിക്കു മാത്രം കാണാം', rmBtn: 'നീക്കം ചെയ്യുക', always: '{name} എഴുതുന്നത് ചോദിക്കാതെ പോസ്റ്റ് ചെയ്യുക', waiting: 'അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു', priv: 'സ്വകാര്യം – നിങ്ങൾക്കും {name} നും മാത്രം കാണാം', privMine: 'സ്വകാര്യം – നിങ്ങൾക്കും വാളിന്റെ ഉടമയ്ക്കും മാത്രം കാണാം', removed: 'പോസ്റ്റ് ചെയ്തില്ല', reply: 'മറുപടി', replies: '{n} മറുപടികൾ', replyOne: '1 മറുപടി', writeReply: 'മറുപടി എഴുതുക…', send: 'അയയ്ക്കുക', makePriv: 'സ്വകാര്യമാക്കുക', makePub: 'പരസ്യമാക്കുക', settings: 'വാൾ ക്രമീകരണം', autoFam: 'എന്റെ കുടുംബത്തിന്റെ സ്ക്രാപ്പുകൾ ചോദിക്കാതെ പോസ്റ്റ് ചെയ്യുക', trusted: 'ഞാൻ എപ്പോഴും പോസ്റ്റ് ചെയ്യുന്നവർ', noTrusted: 'ആരുമില്ല. സ്ക്രാപ്പ് സ്വീകരിക്കുമ്പോൾ “എപ്പോഴും പോസ്റ്റ് ചെയ്യുക” ടിക് ചെയ്യുക.', stop: 'നിർത്തുക', hide: 'മറയ്ക്കുക', ownerNote: 'നിങ്ങൾ പോസ്റ്റ് ചെയ്യുന്നതുവരെ ഇത് നിങ്ങൾക്കു മാത്രമേ കാണൂ.', fail: 'ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.' },
  hi: { write: 'हाथ से लिखें', hwTitle: 'उँगली या माउस से लिखें', pen: 'कलम', thin: 'पतली', mid: 'मध्यम', bold: 'मोटी', eraser: 'रबर', undo: 'पीछे', clearAll: 'साफ़ करें', paper: 'कागज़', useIt: 'इसे इस्तेमाल करें', cancel: 'रद्द करें', blank: 'पहले कुछ लिखें या बनाएँ।', photo: 'फ़ोटो या GIF', voice: 'आवाज़', rec: 'रिकॉर्ड हो रहा है…', stopRec: 'रोकें', secs: 'सेकंड', drop: 'हटाएँ', gifBig: 'यह GIF बहुत बड़ा है। GIF 256 KB तक हो सकता है।', picBad: 'यह तस्वीर इस्तेमाल नहीं हो सकी।', micNo: 'माइक्रोफ़ोन उपलब्ध नहीं है। ब्राउज़र में अनुमति दें।', micBad: 'यह ब्राउज़र आवाज़ रिकॉर्ड नहीं कर सकता। Chrome इस्तेमाल करें।', notPic: 'कृपया तस्वीर या GIF चुनें।', tooBig: 'यह तस्वीर अब भी बहुत बड़ी है।', privMe: 'निजी – सिर्फ़ आप देख सकते हैं', privReply: 'निजी जवाब', privReplyHelp: 'सिर्फ़ स्क्रैप लिखने वाला और दीवार का मालिक देखेंगे', okTitle: 'आपकी मंज़ूरी का इंतज़ार', pubBtn: 'पोस्ट – सबको दिखे', privBtn: 'पोस्ट – सिर्फ़ मुझे दिखे', rmBtn: 'हटाएँ', always: '{name} को बिना पूछे पोस्ट करें', waiting: 'मंज़ूरी का इंतज़ार', priv: 'निजी – सिर्फ़ आप और {name} देख सकते हैं', privMine: 'निजी – सिर्फ़ आप और दीवार के मालिक देख सकते हैं', removed: 'पोस्ट नहीं हुआ', reply: 'जवाब', replies: '{n} जवाब', replyOne: '1 जवाब', writeReply: 'जवाब लिखें…', send: 'भेजें', makePriv: 'निजी करें', makePub: 'सबके लिए करें', settings: 'दीवार की सेटिंग', autoFam: 'मेरे परिवार के स्क्रैप बिना पूछे पोस्ट करें', trusted: 'जिन्हें मैं हमेशा पोस्ट करता/करती हूँ', noTrusted: 'अभी कोई नहीं। स्क्रैप स्वीकार करते समय “हमेशा पोस्ट करें” चुनें।', stop: 'बंद करें', hide: 'छिपाएँ', ownerNote: 'पोस्ट करने तक यह सिर्फ़ आपको दिखेगा।', fail: 'यह नहीं हो सका। फिर कोशिश करें।' },
};
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] == null ? '' : o[k]));

const MAX_PHOTO = 512 * 1024, MAX_GIF = 256 * 1024, MAX_VOICE_S = 30;
const bytesOf = (dataUrl) => Math.floor((String(dataUrl).length - String(dataUrl).indexOf(',') - 1) * 3 / 4);
// make a picture small enough: longest side 1280, then lower the quality and the size until it is under 512 KB
async function shrinkPhoto(file) {
  const src = await readAsDataUrl(file);
  for (const side of [1280, 1024, 800, 640, 480]) {
    for (const q of [0.82, 0.7, 0.58, 0.46]) {
      const out = await jpegOf(src, side, false, q);
      if (bytesOf(out) <= MAX_PHOTO - 4096) return out;
    }
  }
  throw new Error('big');
}
const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('read')); r.readAsDataURL(blob); });

// the handwriting box: draw with mouse, finger or pen. Saved as a small PNG on the chosen paper colour.
const INK = ['#1a1a1a', '#b3261e', '#e8590c', '#e0a800', '#2b8a3e', '#0b7285', '#1c5fd4', '#7048e8', '#c2255c', '#6b4a2b'];
const PAPER = ['#ffffff', '#fff8e1', '#e7f5ff', '#ebfbee', '#fff0f6'];
const SIZES = [['thin', 2], ['mid', 5], ['bold', 11]];
function Handwrite({ L, onUse, onCancel }) {
  const cv = useRef(null);
  const strokes = useRef([]);          // [{ color, size, pts: [[x,y]...] }]  (color null = eraser)
  const cur = useRef(null);
  const [color, setColor] = useState(INK[0]);
  const [size, setSize] = useState(5);
  const [erase, setErase] = useState(false);
  const [paper, setPaper] = useState(PAPER[0]);
  const [n, setN] = useState(0);
  const W = 720, H = 480;
  const paint = useCallback(() => {
    const c = cv.current; if (!c) return;
    const g = c.getContext('2d');
    g.fillStyle = paper; g.fillRect(0, 0, W, H);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const st of strokes.current) {
      g.strokeStyle = st.color || paper; g.fillStyle = st.color || paper; g.lineWidth = st.size;
      if (st.pts.length === 1) { g.beginPath(); g.arc(st.pts[0][0], st.pts[0][1], st.size / 2, 0, Math.PI * 2); g.fill(); continue; }
      g.beginPath(); g.moveTo(st.pts[0][0], st.pts[0][1]);
      for (let i = 1; i < st.pts.length; i += 1) { const [x0, y0] = st.pts[i - 1], [x1, y1] = st.pts[i]; g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); }
      g.stroke();
    }
  }, [paper]);
  useEffect(() => { paint(); }, [paint, n]);
  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height)]; };
  const down = (e) => { e.preventDefault(); try { cv.current.setPointerCapture(e.pointerId); } catch { /* ignore */ } cur.current = { color: erase ? null : color, size: erase ? size * 3 : size, pts: [at(e)] }; strokes.current.push(cur.current); setN((x) => x + 1); };
  const move = (e) => { if (!cur.current) return; e.preventDefault(); cur.current.pts.push(at(e)); paint(); };
  const up = () => { cur.current = null; };
  const done = () => {
    if (!strokes.current.length) return;
    let out = cv.current.toDataURL('image/png');
    if (bytesOf(out) > 290 * 1024) { const c2 = document.createElement('canvas'); c2.width = 540; c2.height = 360; c2.getContext('2d').drawImage(cv.current, 0, 0, 540, 360); out = c2.toDataURL('image/png'); }
    onUse(out);
  };
  const chip = (on) => ({ minWidth: 40, minHeight: 36, borderRadius: 10, border: on ? '2px solid #1a1a1a' : '1px solid #d8c5a3', background: '#fff', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, padding: '4px 8px' });
  return (
    <div id="scrap-hw" style={{ marginBottom: 12, background: '#faf7f2', border: '1px solid #f0e9dc', borderRadius: 12, padding: 10 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>✍️ {L.hwTitle}</div>
      <canvas ref={cv} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        aria-label={L.hwTitle} style={{ width: '100%', aspectRatio: `${W} / ${H}`, borderRadius: 10, border: '1px solid #d8c5a3', touchAction: 'none', cursor: erase ? 'cell' : 'crosshair', display: 'block' }} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {INK.map((c) => <button key={c} type="button" onClick={() => { setColor(c); setErase(false); }} aria-label={c} style={{ width: 32, height: 32, borderRadius: 999, background: c, cursor: 'pointer', border: !erase && color === c ? '3px solid #fff' : '1px solid #ccc', outline: !erase && color === c ? '2px solid #1a1a1a' : 'none' }} />)}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
        {SIZES.map(([k, v]) => <button key={k} type="button" onClick={() => setSize(v)} style={chip(size === v)}><span style={{ display: 'inline-block', width: Math.max(6, v * 2), height: Math.max(6, v * 2), borderRadius: 99, background: '#333', verticalAlign: 'middle', marginRight: 4 }} />{L[k]}</button>)}
        <button type="button" onClick={() => setErase(!erase)} style={chip(erase)}>🧽 {L.eraser}</button>
        <button type="button" onClick={() => { strokes.current.pop(); setN((x) => x + 1); }} style={chip(false)}>↩ {L.undo}</button>
        <button type="button" onClick={() => { strokes.current = []; setN((x) => x + 1); }} style={chip(false)}>🗑 {L.clearAll}</button>
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
        <span style={{ fontSize: 12, color: '#777' }}>{L.paper}</span>
        {PAPER.map((c) => <button key={c} type="button" onClick={() => setPaper(c)} aria-label={`${L.paper} ${c}`} style={{ width: 28, height: 28, borderRadius: 8, background: c, cursor: 'pointer', border: paper === c ? '2px solid #1a1a1a' : '1px solid #ccc' }} />)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" onClick={onCancel} style={{ flex: 1, minHeight: 40, borderRadius: 20, border: '1px solid #d8c5a3', background: '#fff', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{L.cancel}</button>
        <button type="button" onClick={done} disabled={!n || !strokes.current.length} style={{ flex: 2, minHeight: 40, borderRadius: 20, border: 'none', background: '#1a1a1a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', opacity: n && strokes.current.length ? 1 : 0.45 }}>{L.useIt}</button>
      </div>
    </div>
  );
}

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
  const [att, setAtt] = useState(null);       // { kind, data, seconds, preview }
  const [writing, setWriting] = useState(false);  // handwriting box open
  const [recSec, setRecSec] = useState(0);     // > 0 while recording
  const rec = useRef(null);
  const load = useCallback(async () => {
    const j = await call(`/api/scraps?profile_id=${encodeURIComponent(profileId)}`, 'GET');
    setWall(j.success ? j : false);
  }, [profileId]); // eslint-disable-line
  useEffect(() => { setWall(null); setText(''); setErr(''); setAskDel(''); setOpen(''); setShowSet(false); setAtt(null); load(); }, [load]);
  useEffect(() => () => { try { if (rec.current) { rec.current.cancel = true; rec.current.stop(); } } catch { /* ignore */ } }, []);

  const post = async (e) => {
    if (e) e.preventDefault();
    if ((!text.trim() && !att) || busy || recSec) return;
    setBusy(true); setErr('');
    const j = await call('/api/scraps', 'POST', { profile_id: profileId, body: text, attachment: att ? { kind: att.kind, data: att.data, seconds: att.seconds } : undefined });
    if (!j.success) setErr(j.error || T.sFail); else { setText(''); setAtt(null); setWall((w) => ({ ...w, data: [j.data, ...(w.data || [])] })); }
    setBusy(false);
  };
  const del = async (id) => {
    const j = await call(`/api/scraps/${encodeURIComponent(id)}`, 'DELETE');
    if (j.success) { setWall((w) => ({ ...w, data: w.data.filter((x) => x.id !== id) })); setAskDel(''); } else setErr(j.error || T.sFail);
  };
  const pickPhoto = async (e) => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    setErr('');
    if (!/^image\//.test(file.type)) return setErr(L.notPic);
    try {
      if (file.type === 'image/gif') {
        if (file.size > MAX_GIF) return setErr(L.gifBig);
        const data = await readAsDataUrl(file);
        setAtt({ kind: 'gif', data, preview: data });
      } else {
        const data = await shrinkPhoto(file);
        setAtt({ kind: 'photo', data, preview: data });
      }
    } catch (x) { setErr(x.message === 'big' ? L.tooBig : L.picBad); }
  };
  const startRec = async () => {
    setErr('');
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) return setErr(L.micBad);
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return setErr(L.micNo); }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
    let mr;
    try { mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 }); } catch { stream.getTracks().forEach((t) => t.stop()); return setErr(L.micBad); }
    const chunks = []; const t0 = Date.now(); let tick;
    mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    mr.onstop = async () => {
      clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); setRecSec(0);
      const cancelled = mr.cancel; rec.current = null;
      if (cancelled || !chunks.length) return;
      const blob = new Blob(chunks, { type: (mr.mimeType || type || 'audio/webm').split(';')[0] });
      const data = await blobToDataUrl(new Blob([blob], { type: blob.type }));
      setAtt({ kind: 'voice', data, seconds: Math.min(MAX_VOICE_S, Math.round((Date.now() - t0) / 100) / 10), preview: URL.createObjectURL(blob) });
    };
    mr.start(); rec.current = mr; setRecSec(1);
    tick = setInterval(() => { const sec = Math.floor((Date.now() - t0) / 1000) + 1; setRecSec(sec); if (sec > MAX_VOICE_S) mr.stop(); }, 250);
  };
  const stopRec = () => { try { if (rec.current) rec.current.stop(); } catch { /* ignore */ } };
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
  const fileUrl = (a) => `${API_URL}${a.url}?token=${encodeURIComponent(token)}`;
  const media = (a) => !a ? null : a.kind === 'voice'
    ? <div style={{ marginTop: 6 }}><audio controls preload="none" src={fileUrl(a)} style={{ width: '100%', maxWidth: 320, height: 36 }} />{a.seconds ? <span style={{ fontSize: 11, color: '#999', marginLeft: 6 }}>{Math.round(a.seconds)} {L.secs}</span> : null}</div>
    : <a href={fileUrl(a)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 6 }}><img src={fileUrl(a)} alt="" loading="lazy" style={{ maxWidth: '100%', maxHeight: 280, borderRadius: 10, display: 'block', border: '1px solid #eadcc0' }} /></a>;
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
        {s.body && <div style={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 2 }}>{s.body}</div>}
        {media(s.attachment)}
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
              {s.body && <div style={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: '6px 0 4px' }}>{s.body}</div>}
              <div style={{ marginBottom: 8 }}>{media(s.attachment)}</div>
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

      {wall.can_write && writing && <Handwrite L={L} onCancel={() => setWriting(false)} onUse={(data) => { setAtt({ kind: 'ink', data, preview: data }); setWriting(false); }} />}
      {wall.can_write ? (
        <form onSubmit={post} style={{ marginBottom: 12 }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={T.sPlace} aria-label={T.scrap} rows={2}
            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #d8c5a3', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }} />
          {att && (
            <div style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center', background: '#faf7f2', border: '1px solid #f0e9dc', borderRadius: 10, padding: 6 }}>
              {att.kind === 'voice' ? <audio controls src={att.preview} style={{ flex: 1, minWidth: 0, height: 34 }} /> : <img src={att.preview} alt="" style={{ height: 64, maxWidth: '60%', borderRadius: 8, objectFit: 'cover' }} />}
              <button type="button" onClick={() => setAtt(null)} style={{ ...plain, padding: '4px 10px', fontSize: 11 }}>{L.drop}</button>
            </div>
          )}
          {recSec > 0 && <div role="status" style={{ marginTop: 6, fontSize: 13, color: '#b3261e', fontWeight: 600 }}>🔴 {L.rec} {recSec}/{MAX_VOICE_S} <button type="button" onClick={stopRec} style={{ ...b, background: '#b3261e', padding: '3px 12px', marginLeft: 8 }}>{L.stopRec}</button></div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 6, flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <label style={{ ...plain, display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>📷 {L.photo}<input type="file" accept="image/*" onChange={pickPhoto} aria-label={L.photo} style={{ display: 'none' }} /></label>
              {!att && !recSec && <button type="button" onClick={startRec} style={plain}>🎤 {L.voice}</button>}
              {!recSec && <button type="button" onClick={() => setWriting(true)} style={plain}>✍️ {L.write}</button>}
              <span style={{ fontSize: 11, color: left < 0 ? '#b3261e' : '#aaa' }}>{left}</span>
            </span>
            <button type="submit" disabled={busy || recSec > 0 || (!text.trim() && !att) || left < 0} style={{ ...b, opacity: busy || recSec > 0 || (!text.trim() && !att) || left < 0 ? 0.5 : 1 }}>{T.sPost}</button>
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