import React, { useState } from 'react';
import CommonHeader from '../CommonHeader.jsx';
import { LANGS, useLang } from '../deck/i18n.js';
import { PT } from './strings.js';

export const C = { bg: '#f7f4ef', card: '#fffefb', line: '#e9e2d6', tan: '#c9ad83', ink: '#1a1a1a', soft: '#888', red: '#b3261e', green: '#2e7d32', warn: '#fff8e1' };

export const btn = (kind = 'plain', extra = {}) => ({
  minHeight: 44, padding: '10px 18px', borderRadius: 10, fontWeight: 700, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer',
  border: kind === 'dark' ? 'none' : `1px solid ${kind === 'danger' ? '#e3b8b4' : '#d8c5a3'}`,
  background: kind === 'dark' ? C.ink : '#fff', color: kind === 'dark' ? '#fff' : kind === 'danger' ? C.red : C.ink, ...extra,
});
export const input = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1px solid #d8c5a3', fontSize: 15, fontFamily: 'inherit', background: '#fff' };
export const label = { display: 'block', fontSize: 13, fontWeight: 700, margin: '14px 0 6px', color: '#444' };

export function Logo({ page, size = 56 }) {
  const [bad, setBad] = useState(false);
  const letter = ((page && page.name) || '?').trim().charAt(0).toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', background: '#e8d5b0', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: size * 0.42, color: '#5a4524' }}>
      {page && page.logo_url && !bad ? <img src={page.logo_url} alt="" onError={() => setBad(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : letter}
    </div>
  );
}

export const Card = ({ children, style, id }) => <div id={id} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: 18, ...style }}>{children}</div>;
export const H = ({ children }) => <div style={{ fontSize: 11, fontWeight: 700, color: C.soft, letterSpacing: 1, marginBottom: 10, textTransform: 'uppercase' }}>{children}</div>;

// the same words in every language: the language is the one chosen on the Deck, and can be switched here too
export function usePT() {
  const [lang, setLang] = useLang();
  return [PT[lang] || PT.en, lang, setLang];
}

// header + page body used by every Pages screen
export function PageFrame({ children, go, setLang, lang, maxWidth = 820 }) {
  const storedUser = (() => { try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; } })();
  return (
    <div className="pgs-font" style={{ minHeight: '100vh', background: C.bg, width: '100%', overflowX: 'hidden', boxSizing: 'border-box' }}>
      <style>{`.pgs-font :not(header):not(header *) { font-family: Arial, Helvetica, sans-serif; } .pgs-font button:focus-visible, .pgs-font input:focus-visible, .pgs-font select:focus-visible, .pgs-font textarea:focus-visible { outline: 3px solid #1a73e8; outline-offset: 2px; }`}</style>
      <CommonHeader self={storedUser} page="pages" onDeck={() => go('/deck')} onProfile={() => go('/profile-edit')} onNotifications={() => go('/notifications')} onLogout={() => { try { localStorage.clear(); } catch { /* ignore */ } go('/login'); }} />
      <div style={{ maxWidth, margin: '0 auto', padding: '16px 16px 48px', boxSizing: 'border-box', width: '100%' }}>
        {setLang && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginBottom: 8 }}>
            {LANGS.map(([k, n]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)} style={{ minHeight: 32, padding: '4px 12px', borderRadius: 16, border: '1px solid #d8c5a3', background: lang === k ? C.ink : '#fff', color: lang === k ? '#fff' : C.ink, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{n}</button>)}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export const roleText = (P, you) => {
  if (!you) return '';
  if (you.status === 'invited') return P.youInvited;
  if (you.status === 'pending') return P.youAsked;
  if (you.role === 'owner') return P.youOwner;
  if (you.role === 'admin') return P.youHelper;
  return P.youMember;
};
export const isManager = (you) => !!(you && you.status === 'active' && (you.role === 'owner' || you.role === 'admin'));
export const fill = (s, vars) => Object.keys(vars).reduce((a, k) => a.split(`{${k}}`).join(String(vars[k])), s);
