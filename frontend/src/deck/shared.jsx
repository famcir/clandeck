import React, { useState } from 'react';

export const API_URL = import.meta.env.VITE_API_URL || 'https://api.clandeck.com';

export const photoOf = (p) => (p && (p.photo_compressed_url || p.photo_url)) || '';
export const initialOf = (p) => ((p && p.display_name) || '?').trim().charAt(0).toUpperCase();

// same look as the buttons in CommonHeader (bold 12px, tan, dark when active)
export const navBtn = (active, disabled) => ({
  padding: '7px 16px', borderRadius: '8px', border: '1px solid #d8c5a3', cursor: disabled ? 'default' : 'pointer',
  fontWeight: 800, fontSize: '12px', fontFamily: 'inherit', background: active ? '#1a1a1a' : '#c9ad83', color: 'white',
  boxShadow: active ? '0 2px 6px rgba(0,0,0,0.15)' : 'none', opacity: disabled ? 0.45 : 1, transition: 'all 0.2s',
});

export function Avatar({ p, size = 28 }) {
  const [ok, setOk] = useState(true);
  const src = photoOf(p) || (p && p.photo) || '';
  return (
    <div style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', background: '#e8d5b0', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: size * 0.42, color: '#5a4524' }}>
      {src && ok ? <img src={src} alt="" onError={() => setOk(false)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initialOf(p)}
    </div>
  );
}
export const fmtPoints = (n) => { const v = Math.round(Number(n || 0) * 100) / 100; return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, ''); };

// ================= EDIT IN PLACE (own profile only: a pen next to each field) =================
export const PenIcon = ({ size = 14 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
);

// small helpers for a new profile photo: a square, centred crop at 600px, and the original shrunk to 1600px
export const readAsDataUrl = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the photo')); r.readAsDataURL(file); });
export const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a picture')); i.src = src; });
export const jpegOf = async (src, side, square, quality) => {
  const img = await loadImg(src);
  const c = document.createElement('canvas');
  let sx = 0, sy = 0, sw = img.width, sh = img.height, w, h;
  if (square) { const m = Math.min(img.width, img.height); sx = (img.width - m) / 2; sy = (img.height - m) / 2; sw = sh = m; w = h = Math.min(side, m); }
  else { const k = Math.min(1, side / Math.max(img.width, img.height)); w = Math.max(1, Math.round(img.width * k)); h = Math.max(1, Math.round(img.height * k)); }
  c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return c.toDataURL('image/jpeg', quality);
};                 // the cover is a wide 6:1 strip; the editor and the page both use this shape
export const dateOnlyStr = (v) => (v ? String(v).split('T')[0] : '');