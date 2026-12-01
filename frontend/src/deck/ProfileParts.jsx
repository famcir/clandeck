import React, { useState, useEffect, useRef } from 'react';
import { API_URL, PenIcon, loadImg } from './shared.jsx';

// ================= CARDS IN DECK + POINTS (public: everyone can see anyone's cards and points) =================
export function usePoints(profileId) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!profileId) return undefined;
    let dead = false;
    const load = () => fetch(`${API_URL}/api/points/${encodeURIComponent(profileId)}`).then((r) => r.json()).then((j) => { if (!dead) setD(j && j.success ? j : null); }).catch(() => {});
    setD(null);
    load();
    const t = setInterval(load, 60000);
    return () => { dead = true; clearInterval(t); };
  }, [profileId]);
  return d;
}
export function EditableRow({ label, display, value, type = 'text', options, multiline, canEdit, onSave, T }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const start = () => { setDraft(value == null ? '' : String(value)); setErr(''); setEditing(true); };
  const save = async () => {
    setBusy(true); setErr('');
    try { await onSave(draft); setEditing(false); } catch (e) { setErr(`${T.saveFail}: ${e.message || ''}`); }
    setBusy(false);
  };
  const field = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', border: '1px solid #d8c5a3', borderRadius: 8, fontSize: 12, fontFamily: 'inherit', background: '#fff' };
  const pen = canEdit && !editing && (
    <button type="button" onClick={start} aria-label={`${T.edit}: ${label}`} title={T.edit} style={{ border: 'none', background: 'transparent', color: '#8a7a5c', cursor: 'pointer', padding: 6, margin: '-6px -4px -6px 0', minWidth: 28, minHeight: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><PenIcon /></button>
  );
  if (!canEdit && !display) return null;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ color: '#888', fontWeight: 500, fontSize: 11 }}>{label}</span>
        {!editing && !multiline && <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><span style={{ fontWeight: 500, textAlign: 'right', wordBreak: 'break-word', fontSize: 11 }}>{display || <i style={{ color: '#bbb' }}>–</i>}</span>{pen}</span>}
        {!editing && multiline && pen}
      </div>
      {!editing && multiline && <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{display || <i style={{ color: '#bbb' }}>{T.noBio}</i>}</p>}
      {editing && (
        <div style={{ marginTop: 6 }}>
          {multiline ? <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} maxLength={1000} style={{ ...field, resize: 'vertical' }} autoFocus />
            : options ? <select value={draft} onChange={(e) => setDraft(e.target.value)} style={field} autoFocus>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            : <input type={type} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }} style={field} autoFocus />}
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" disabled={busy} onClick={save} style={{ padding: '7px 16px', borderRadius: 20, border: 'none', background: '#111', color: '#fff', fontWeight: 600, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>{busy ? T.saving : T.save}</button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} style={{ padding: '7px 16px', borderRadius: 20, border: '1px solid #d8c5a3', background: '#fff', color: '#111', fontWeight: 600, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>{T.cancel}</button>
          </div>
          {err && <p style={{ margin: '6px 0 0', fontSize: 11, color: '#b3261e' }}>{err}</p>}
        </div>
      )}
    </div>
  );
}


// ================= DRAG-AND-ZOOM EDITOR for the cover and the profile photo =================
// Shows the picture inside a frame of the final shape. Drag to move, slider / wheel / pinch buttons to zoom. Save cuts exactly what is inside the frame.
export function CropModal({ src, aspect, outW, title, hint, zoomLabel, saveLabel, cancelLabel, onSave, onCancel }) {
  const [img, setImg] = useState(null);
  const fw = Math.min(aspect >= 3 ? 640 : 340, Math.round((typeof window !== 'undefined' ? window.innerWidth : 600) * 0.88));
  const fh = Math.round(fw / aspect);
  const [z, setZ] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const frameRef = useRef(null);
  const drag = useRef(null);
  const st = useRef({});
  useEffect(() => { let dead = false; loadImg(src).then((i) => { if (!dead) setImg(i); }).catch(() => { if (!dead) onCancel(); }); return () => { dead = true; }; }, [src]); // eslint-disable-line
  const s0 = img ? Math.max(fw / img.width, fh / img.height) : 1;
  const clampOff = (o, zz) => { const sc = s0 * zz; return { x: Math.min(0, Math.max(fw - img.width * sc, o.x)), y: Math.min(0, Math.max(fh - img.height * sc, o.y)) }; };
  useEffect(() => { if (img) setOff({ x: (fw - img.width * s0) / 2, y: (fh - img.height * s0) / 2 }); }, [img]); // eslint-disable-line
  const setZoom = (nz0) => {
    if (!img) return;
    const nz = Math.min(4, Math.max(1, nz0)); const sc = s0 * st.current.z, ns = s0 * nz;
    const o = { x: fw / 2 - (fw / 2 - st.current.off.x) * ns / sc, y: fh / 2 - (fh / 2 - st.current.off.y) * ns / sc };
    setZ(nz); setOff(clampOff(o, nz));
  };
  st.current = { z, off, setZoom };
  useEffect(() => {   // wheel needs a non-passive listener so the page behind does not scroll
    const el = frameRef.current; if (!el) return undefined;
    const w = (e) => { e.preventDefault(); st.current.setZoom(st.current.z - e.deltaY * 0.002); };
    el.addEventListener('wheel', w, { passive: false });
    return () => el.removeEventListener('wheel', w);
  }, [img]);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onCancel(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onCancel]);
  const down = (e) => { if (!img) return; drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const move = (e) => { const d = drag.current; if (!d) return; setOff(clampOff({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }, z)); };
  const up = () => { drag.current = null; };
  const save = () => {
    const sc = s0 * z, W = Math.min(outW, Math.round(fw * 4)), H = Math.round(W / aspect);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, -off.x / sc, -off.y / sc, fw / sc, fh / sc, 0, 0, W, H);
    onSave(c.toDataURL('image/jpeg', aspect === 1 ? 0.8 : 0.85));
  };
  const b = { padding: '8px 18px', borderRadius: 20, border: 'none', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(20,16,10,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, overscrollBehavior: 'contain' }}>
      <div style={{ background: '#fffefb', borderRadius: 18, padding: 18, maxWidth: '96vw', boxShadow: '0 20px 60px rgba(0,0,0,.4)' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 12, color: '#777', marginBottom: 10 }}>{hint}</div>
        <div ref={frameRef} data-testid="crop-frame" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          style={{ width: fw, height: fh, position: 'relative', overflow: 'hidden', background: '#eadcc0', borderRadius: aspect === 1 ? 22 : 10, border: '2px solid #fff', outline: '1px solid #d8c5a3', cursor: 'grab', touchAction: 'none', userSelect: 'none', margin: '0 auto' }}>
          {img && <img src={src} alt="" draggable={false} style={{ position: 'absolute', left: off.x, top: off.y, width: img.width * s0 * z, height: img.height * s0 * z, maxWidth: 'none', pointerEvents: 'none' }} />}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px auto 0', width: fw }}>
          <button type="button" aria-label="-" onClick={() => setZoom(z - 0.2)} style={{ ...b, padding: '4px 12px', background: '#f3ead8', color: '#111' }}>−</button>
          <input type="range" aria-label={zoomLabel} min="1" max="4" step="0.02" value={z} onChange={(e) => setZoom(Number(e.target.value))} style={{ flex: 1 }} />
          <button type="button" aria-label="+" onClick={() => setZoom(z + 0.2)} style={{ ...b, padding: '4px 12px', background: '#f3ead8', color: '#111' }}>+</button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button type="button" onClick={onCancel} style={{ ...b, background: '#fff', color: '#111', border: '1px solid #d8c5a3' }}>{cancelLabel}</button>
          <button type="button" onClick={save} disabled={!img} style={{ ...b, background: '#111', color: '#fff' }}>{saveLabel}</button>
        </div>
      </div>
    </div>
  );
}
export const COVER_ASPECT = 6;