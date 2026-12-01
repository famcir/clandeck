import React, { useState, useEffect, useCallback } from 'react';
import { API_URL, PenIcon, loadImg, readAsDataUrl } from './shared.jsx';

// ================= PHOTOS AND VIDEOS: named folders, each with its own visibility =================
const MEDIA_MAX_CLIP_SECONDS = 30;
const MEDIA_VIS = ['me', 'family', 'everyone'];
const visIcon = (v) => (v === 'me' ? '🔒' : v === 'family' ? '👪' : '🌐');
const resizeJpeg = async (src, maxSide, quality) => {
  const img = await loadImg(src);
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', quality);
};
// pictures: 1280 px on the long side; preview: 320 px
const preparePhoto = async (file) => {
  const src = await readAsDataUrl(file);
  return { image: await resizeJpeg(src, 1280, 0.8), thumb: await resizeJpeg(src, 320, 0.7) };
};
// clips: must be up to 30 seconds. They are played once in the background and recorded again at 480 px and a low bitrate,
// which brings a clip to about 1 MB. (If this browser cannot record, a clip that is already under 2 MB is sent as it is.)
const prepareVideo = async (file, T, onProgress) => {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.preload = 'auto'; v.playsInline = true; v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error(T.vidBad)); });
    if (v.duration === Infinity) {      // clips recorded in the browser carry no length: playing to the very end makes the browser work it out
      await new Promise((res) => { v.ontimeupdate = () => { v.ontimeupdate = null; res(); }; v.currentTime = 1e101; setTimeout(res, 3000); });
      v.currentTime = 0;
    }
    const dur = v.duration;
    if (!Number.isFinite(dur) || dur <= 0) throw new Error(T.vidBad);
    if (dur > MEDIA_MAX_CLIP_SECONDS + 0.5) throw new Error(T.vidLong);
    const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.max(2, Math.round((v.videoWidth * k) / 2) * 2), h = Math.max(2, Math.round((v.videoHeight * k) / 2) * 2);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const seek = (t) => new Promise((res) => { const done = () => { v.onseeked = null; res(); }; v.onseeked = done; v.currentTime = t; setTimeout(done, 1500); });
    await seek(Math.min(0.2, dur / 2));
    ctx.drawImage(v, 0, 0, w, h);
    const thumb = await resizeJpeg(c.toDataURL('image/jpeg', 0.8), 320, 0.7);
    const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mt = typeof MediaRecorder !== 'undefined' && c.captureStream ? types.find((t) => MediaRecorder.isTypeSupported(t)) : null;
    if (!mt) {
      if (file.size <= 1.9 * 1024 * 1024 && /^video\/(webm|mp4)$/.test(file.type)) return { video: await readAsDataUrl(file), thumb, seconds: dur };
      throw new Error(T.vidNoShrink);
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const actx = AC ? new AC() : null;
    let dest = null;
    try { if (actx) { const node = actx.createMediaElementSource(v); dest = actx.createMediaStreamDestination(); node.connect(dest); } } catch { dest = null; }   // not connected to the speakers: the clip is silent while it is shrunk
    const stream = c.captureStream(20);
    if (dest) dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const vbps = Math.round(Math.min(600000, Math.max(120000, 8e6 / dur - 24000)));
    const rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: vbps, audioBitsPerSecond: 24000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    await seek(0);
    rec.start(500);
    if (actx && actx.state === 'suspended') { try { await actx.resume(); } catch { /* ignore */ } }
    await v.play();
    let raf = 0;
    const loop = () => { ctx.drawImage(v, 0, 0, w, h); onProgress && onProgress(Math.min(99, Math.round((100 * v.currentTime) / dur))); raf = requestAnimationFrame(loop); };
    loop();
    await new Promise((res) => { v.onended = res; setTimeout(res, (dur + 4) * 1000); });
    cancelAnimationFrame(raf); rec.stop(); await stopped;
    if (actx) { try { actx.close(); } catch { /* ignore */ } }
    const blob = new Blob(chunks, { type: mt.split(';')[0] });
    if (blob.size > 1.9 * 1024 * 1024) throw new Error(T.vidBig);
    return { video: await readAsDataUrl(blob), thumb, seconds: dur };
  } finally { URL.revokeObjectURL(url); }
};

export function MediaCard({ T, profileId, mine }) {
  const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
  const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const fileUrl = (id, thumb) => `${API_URL}/api/media/file/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}${thumb ? '&v=thumb' : ''}`;
  const [albums, setAlbums] = useState(null);
  const [open, setOpen] = useState(null);          // the folder that is open: { id, name, visibility, mine }
  const [items, setItems] = useState([]);
  const [lightbox, setLightbox] = useState(-1);    // index of the open picture / clip
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newVis, setNewVis] = useState('family');
  const [renaming, setRenaming] = useState(null);  // text while renaming
  const [askDel, setAskDel] = useState('');        // item id (or 'folder') waiting for a yes
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const visLabel = (v) => (v === 'me' ? T.mOnlyMe : v === 'family' ? T.mFamily : T.mAll);

  const loadAlbums = useCallback(async () => {
    try {
      const j = await fetch(`${API_URL}/api/media/albums?profile_id=${encodeURIComponent(profileId)}`, { headers: hdr }).then((r) => r.json());
      setAlbums(j.success ? j.data : []);
    } catch { setAlbums([]); }
  }, [profileId]); // eslint-disable-line
  useEffect(() => { setOpen(null); setItems([]); setAlbums(null); setErr(''); loadAlbums(); }, [loadAlbums]);
  const loadItems = async (id) => {
    try {
      const j = await fetch(`${API_URL}/api/media/albums/${encodeURIComponent(id)}/items`, { headers: hdr }).then((r) => r.json());
      if (j.success) { setOpen(j.album); setItems(j.data); } else setErr(j.error || T.mFail);
    } catch { setErr(T.mFail); }
  };
  const createFolder = async (e) => {
    if (e) e.preventDefault();
    setErr('');
    try {
      const j = await fetch(`${API_URL}/api/media/albums`, { method: 'POST', headers: hdr, body: JSON.stringify({ name: newName, visibility: newVis }) }).then((r) => r.json());
      if (!j.success) { setErr(j.error || T.mFail); return; }
      setCreating(false); setNewName(''); await loadAlbums(); await loadItems(j.data.id);
    } catch { setErr(T.mFail); }
  };
  const editFolder = async (changes) => {
    setErr('');
    try {
      const j = await fetch(`${API_URL}/api/media/albums/${encodeURIComponent(open.id)}`, { method: 'PUT', headers: hdr, body: JSON.stringify(changes) }).then((r) => r.json());
      if (!j.success) { setErr(j.error || T.mFail); return false; }
      setOpen((o) => ({ ...o, ...j.data })); setRenaming(null); loadAlbums(); return true;
    } catch { setErr(T.mFail); return false; }
  };
  const deleteFolder = async () => {
    try {
      const j = await fetch(`${API_URL}/api/media/albums/${encodeURIComponent(open.id)}`, { method: 'DELETE', headers: hdr }).then((r) => r.json());
      if (!j.success) { setErr(j.error || T.mFail); return; }
      setOpen(null); setItems([]); setAskDel(''); loadAlbums();
    } catch { setErr(T.mFail); }
  };
  const deleteItem = async (id) => {
    try {
      const j = await fetch(`${API_URL}/api/media/items/${encodeURIComponent(id)}`, { method: 'DELETE', headers: hdr }).then((r) => r.json());
      if (!j.success) { setErr(j.error || T.mFail); return; }
      setItems((a) => a.filter((x) => x.id !== id)); setAskDel(''); setLightbox(-1); loadAlbums();
    } catch { setErr(T.mFail); }
  };
  const addFiles = async (list) => {
    const files = [...(list || [])];
    if (!files.length || !open) return;
    setErr('');
    let done = 0;
    for (const f of files) {
      const isVid = /^video\//.test(f.type), isImg = /^image\//.test(f.type);
      if (!isVid && !isImg) { setErr(T.mNotPic); continue; }
      try {
        setBusy(`${T.mUp} ${done + 1} ${T.mOf} ${files.length}…`);
        const body = isVid ? { kind: 'video', ...(await prepareVideo(f, T, (p) => setBusy(`${T.mShrink} ${done + 1} ${T.mOf} ${files.length} · ${p}%`))) } : { kind: 'photo', ...(await preparePhoto(f)) };
        setBusy(`${T.mUp} ${done + 1} ${T.mOf} ${files.length}…`);
        const j = await fetch(`${API_URL}/api/media/albums/${encodeURIComponent(open.id)}/items`, { method: 'POST', headers: hdr, body: JSON.stringify(body) }).then((r) => r.json());
        if (!j.success) throw new Error(j.error || T.mFail);
        setItems((a) => [j.data, ...a]);
      } catch (e) { setErr(`${f.name}: ${e.message}`); }
      done += 1;
    }
    setBusy(''); loadAlbums();
  };
  useEffect(() => {
    if (lightbox < 0) return undefined;
    const k = (e) => { if (e.key === 'Escape') setLightbox(-1); else if (e.key === 'ArrowRight') setLightbox((i) => Math.min(items.length - 1, i + 1)); else if (e.key === 'ArrowLeft') setLightbox((i) => Math.max(0, i - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [lightbox, items.length]);

  if (albums === null) return null;
  if (!mine && !albums.length) return null;       // nothing to show on someone else's page
  const b = { padding: '6px 12px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' };
  const b2 = { ...b, background: '#fff', color: '#111', border: '1px solid #d8c5a3' };
  const inp = { padding: '8px 10px', border: '1px solid #d8c5a3', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' };
  const cur = lightbox >= 0 ? items[lightbox] : null;
  return (
    <div id="media-card" className="card" style={{ padding: 14 }}>
      {!open ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{T.photos}</div>
            {mine && !creating && <button type="button" onClick={() => { setCreating(true); setErr(''); }} style={b}>+ {T.mNew}</button>}
          </div>
          {creating && (
            <form onSubmit={createFolder} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10, padding: 10, background: '#fbf7ee', border: '1px solid #eadcc0', borderRadius: 12 }}>
              <input autoFocus value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder={T.mName} aria-label={T.mName} style={inp} />
              <select value={newVis} onChange={(e) => setNewVis(e.target.value)} aria-label={T.mWho} style={{ ...inp, background: '#fff' }}>
                {MEDIA_VIS.map((v) => <option key={v} value={v}>{visIcon(v)} {T.mWho}: {visLabel(v)}</option>)}
              </select>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="submit" disabled={!newName.trim()} style={b}>{T.mCreate}</button>
                <button type="button" onClick={() => { setCreating(false); setNewName(''); setErr(''); }} style={b2}>{T.cancel}</button>
              </div>
            </form>
          )}
          {!albums.length && !creating && <p style={{ margin: 0, fontSize: 12, color: '#aaa', lineHeight: '17px' }}>{T.mNoFolders}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {albums.map((a) => (
              <button key={a.id} type="button" onClick={() => { setErr(''); loadItems(a.id); }} aria-label={a.name} style={{ border: '1px solid #eadcc0', background: '#fbf7ee', borderRadius: 12, padding: 6, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', minWidth: 0 }}>
                <div style={{ aspectRatio: '1 / 1', borderRadius: 8, background: '#eadcc0', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30 }}>
                  {a.cover_item_id ? <img src={fileUrl(a.cover_item_id, true)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '📁'}
                </div>
                <div style={{ fontWeight: 600, fontSize: 12, marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
                <div style={{ fontSize: 10, color: '#8a7a5c' }}>{a.count} {a.count === 1 ? T.mItem : T.mItems} · {visIcon(a.visibility)}</div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <button type="button" onClick={() => { setOpen(null); setItems([]); setErr(''); setAskDel(''); setRenaming(null); }} style={b2}>← {T.mBack}</button>
            {renaming === null
              ? <div style={{ fontWeight: 600, fontSize: 14, minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={open.name}>{open.name}</div>
              : <form onSubmit={(e) => { e.preventDefault(); editFolder({ name: renaming }); }} style={{ display: 'flex', gap: 4, flex: 1, minWidth: 0 }}>
                  <input autoFocus value={renaming} maxLength={80} onChange={(e) => setRenaming(e.target.value)} aria-label={T.mName} style={{ ...inp, flex: 1, minWidth: 0, padding: '5px 8px' }} />
                  <button type="submit" disabled={!renaming.trim()} style={b}>{T.save}</button>
                </form>}
            {mine && renaming === null && <button type="button" onClick={() => setRenaming(open.name)} aria-label={T.mRename} title={T.mRename} style={{ ...b2, padding: '6px 8px' }}><PenIcon size={14} /></button>}
          </div>
          {open.mine && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
              <select value={open.visibility} onChange={(e) => editFolder({ visibility: e.target.value })} aria-label={T.mWho} style={{ ...inp, padding: '5px 8px', fontSize: 12, background: '#fff' }}>
                {MEDIA_VIS.map((v) => <option key={v} value={v}>{visIcon(v)} {T.mWho}: {visLabel(v)}</option>)}
              </select>
              {askDel === 'folder'
                ? <span style={{ fontSize: 12 }}>{T.mDelFolderQ} <button type="button" onClick={deleteFolder} style={{ ...b, background: '#b3261e' }}>{T.mYes}</button> <button type="button" onClick={() => setAskDel('')} style={b2}>{T.mNo}</button></span>
                : <button type="button" onClick={() => setAskDel('folder')} style={{ ...b2, color: '#b3261e' }}>🗑 {T.mDelFolder}</button>}
            </div>
          )}
          {!open.mine && <div style={{ fontSize: 11, color: '#8a7a5c', marginBottom: 8 }}>{visIcon(open.visibility)} {visLabel(open.visibility)}</div>}
          {open.mine && (
            <>
              <label style={{ ...b, display: 'inline-block', opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' }}>
                {T.mAdd}
                <input type="file" multiple accept="image/*,video/*" disabled={!!busy} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} style={{ display: 'none' }} />
              </label>
              <p style={{ margin: '6px 0 0', fontSize: 10, color: '#aaa', lineHeight: '14px' }}>{T.mTip}</p>
            </>
          )}
          {busy && <p role="status" style={{ margin: '8px 0 0', fontSize: 12, color: '#8a6d1c' }}>{busy}</p>}
          {!items.length && !busy && <p style={{ margin: '10px 0 0', fontSize: 12, color: '#aaa' }}>{T.mNoItems}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginTop: 10 }}>
            {items.map((m, i) => (
              <div key={m.id} style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 8, overflow: 'hidden', background: '#eadcc0' }}>
                <button type="button" onClick={() => setLightbox(i)} aria-label={m.kind === 'video' ? 'Video' : 'Photo'} style={{ position: 'absolute', inset: 0, border: 'none', padding: 0, background: 'none', cursor: 'pointer' }}>
                  <img src={fileUrl(m.id, true)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  {m.kind === 'video' && <span style={{ position: 'absolute', left: 4, bottom: 4, background: 'rgba(0,0,0,.65)', color: '#fff', borderRadius: 10, fontSize: 10, padding: '1px 6px' }}>▶{m.seconds ? ` ${Math.round(m.seconds)}s` : ''}</span>}
                </button>
                {open.mine && askDel !== m.id && <button type="button" onClick={() => setAskDel(m.id)} aria-label={`${T.mDelQ}`} title={T.mDelQ} style={{ position: 'absolute', right: 3, top: 3, width: 22, height: 22, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 13, lineHeight: '22px', padding: 0, cursor: 'pointer' }}>×</button>}
                {open.mine && askDel === m.id && (
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.75)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 10, textAlign: 'center', padding: 4 }}>
                    {T.mDelQ}
                    <button type="button" onClick={() => deleteItem(m.id)} style={{ ...b, background: '#b3261e', padding: '3px 8px', fontSize: 10 }}>{T.mYes}</button>
                    <button type="button" onClick={() => setAskDel('')} style={{ ...b2, padding: '3px 8px', fontSize: 10 }}>{T.mNo}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {err && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12, color: '#b3261e', wordBreak: 'break-word' }}>{err}</p>}
      {cur && (
        <div role="dialog" aria-modal="true" aria-label={open ? open.name : ''} onClick={() => setLightbox(-1)} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'relative', maxWidth: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            {cur.kind === 'video'
              ? <video key={cur.id} src={fileUrl(cur.id)} controls autoPlay playsInline style={{ maxWidth: '96vw', maxHeight: '78vh', background: '#000', borderRadius: 8 }} />
              : <img key={cur.id} src={fileUrl(cur.id)} alt="" style={{ maxWidth: '96vw', maxHeight: '78vh', borderRadius: 8, objectFit: 'contain' }} />}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" disabled={lightbox <= 0} onClick={() => setLightbox((i) => i - 1)} aria-label={T.mPrev} style={{ ...b2, opacity: lightbox <= 0 ? 0.4 : 1 }}>‹</button>
              <span style={{ color: '#fff', fontSize: 12 }}>{lightbox + 1} / {items.length}</span>
              <button type="button" disabled={lightbox >= items.length - 1} onClick={() => setLightbox((i) => i + 1)} aria-label={T.mNext} style={{ ...b2, opacity: lightbox >= items.length - 1 ? 0.4 : 1 }}>›</button>
              {open && open.mine && (askDel === cur.id
                ? <><span style={{ color: '#fff', fontSize: 12 }}>{T.mDelQ}</span><button type="button" onClick={() => deleteItem(cur.id)} style={{ ...b, background: '#b3261e' }}>{T.mYes}</button><button type="button" onClick={() => setAskDel('')} style={b2}>{T.mNo}</button></>
                : <button type="button" onClick={() => setAskDel(cur.id)} style={{ ...b2, color: '#b3261e' }}>🗑</button>)}
              <button type="button" onClick={() => setLightbox(-1)} style={b2}>{T.mClose}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}