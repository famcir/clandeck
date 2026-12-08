import { API_URL } from '../deck/shared.jsx';

const token = () => { try { return localStorage.getItem('token') || ''; } catch { return ''; } };

// one small helper for every Pages call: adds the login token, never throws, always answers { ok, status, ...server answer }
export async function pg(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const t = token(); if (t) headers.Authorization = `Bearer ${t}`;
  try {
    const r = await fetch(API_URL + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch { /* not json */ }
    return { ...j, ok: r.ok && j.success !== false, http: r.status };
  } catch { return { ok: false, http: 0, error: 'offline' }; }
}

// the spreadsheet of members (admins): the file needs the login token, so it is fetched and then saved from memory
export async function downloadMemberList(page) {
  const r = await fetch(`${API_URL}/api/pages/${encodeURIComponent(page.id)}/export.csv`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!r.ok) return false;
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = url; a.download = `${page.slug}-members.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

export const waLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older phones */ }
  try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch { return false; }
}
