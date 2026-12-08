import React, { useState, useEffect } from 'react';
import { pg, waLink, copyText } from './api.js';
import { PageFrame, Card, btn, input, label, C, usePT, fill } from './common.jsx';
import { TN, TICON, MAIN_KINDS } from './strings.js';

// three easy steps: 1) what is it for  2) name it  3) it is ready, share the link
export default function CreatePage({ go }) {
  const [P, lang, setLang] = usePT();
  const [tpls, setTpls] = useState(null);
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState('');
  const [all, setAll] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [vis, setVis] = useState('members');
  const [join, setJoin] = useState('approval');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { let dead = false; pg('/api/pages/templates').then((r) => { if (!dead) setTpls(r.ok ? r.data : []); }); return () => { dead = true; }; }, []);
  const pick = (t) => { setKind(t.key); setVis(t.directory_visibility); setJoin(t.join_mode); };
  const chosen = (tpls || []).find((t) => t.key === kind);
  const shown = (tpls || []).filter((t) => all || MAIN_KINDS.includes(t.key) || t.key === kind);

  const make = async () => {
    if (name.trim().length < 2) { setErr(P.needName); return; }
    setBusy(true); setErr('');
    const r = await pg('/api/pages', { method: 'POST', body: { name: name.trim(), city: city.trim(), template: kind, lang, directory_visibility: vis, join_mode: join } });
    setBusy(false);
    if (r.ok) { setMade(r.data); setStep(3); } else setErr(r.error || P.fail);
  };

  const tile = (t) => {
    const on = kind === t.key;
    return (
      <button key={t.key} type="button" aria-pressed={on} onClick={() => pick(t)} style={{ border: on ? '2px solid #1a73e8' : '1px solid #d8c5a3', background: on ? '#eaf2fe' : '#fff', borderRadius: 14, padding: '14px 8px', textAlign: 'center', cursor: 'pointer', fontFamily: 'inherit', minHeight: 96 }}>
        <div style={{ fontSize: 28 }} aria-hidden="true">{TICON[t.key]}</div>
        <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>{(TN[lang] || TN.en)[t.key] || t.name}</div>
      </button>
    );
  };
  const radio = (value, cur, set, text, name2) => (
    <label key={value} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', border: `1px solid ${cur === value ? '#1a73e8' : '#d8c5a3'}`, background: cur === value ? '#eaf2fe' : '#fff', borderRadius: 10, marginBottom: 6, cursor: 'pointer', fontSize: 14 }}>
      <input type="radio" name={name2} checked={cur === value} onChange={() => set(value)} style={{ width: 20, height: 20 }} />{text}
    </label>
  );

  return (
    <PageFrame go={go} lang={lang} setLang={setLang} maxWidth={640}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }} aria-hidden="true">{[1, 2, 3].map((n) => <div key={n} style={{ flex: 1, height: 6, borderRadius: 3, background: n <= step ? C.ink : '#e2d8c6' }} />)}</div>

      {step === 1 && (
        <Card>
          <h1 style={{ margin: '0 0 4px', fontSize: 22 }}>{P.c1Title}</h1>
          <p style={{ margin: '0 0 14px', color: '#555', fontSize: 14 }}>{P.c1Sub}</p>
          {tpls === null && <p style={{ color: C.soft }}>{P.loading}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>{shown.map(tile)}</div>
          <button type="button" onClick={() => setAll(!all)} style={{ ...btn('plain'), marginTop: 10, width: '100%' }}>{all ? P.fewer : P.moreKinds}</button>
          {chosen && (
            <div style={{ background: '#faf7f2', border: '1px solid #f0e9dc', borderRadius: 10, padding: '10px 12px', marginTop: 12, fontSize: 13, lineHeight: '20px' }}>
              <b>{P.comesWith}:</b> {chosen.suggested_titles.join(', ')}
              {(chosen.about[lang === 'ml' ? 'ml' : 'en'] || chosen.about.en) && <div style={{ color: '#555', marginTop: 4 }}>{chosen.about[lang === 'ml' ? 'ml' : 'en'] || chosen.about.en}</div>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button type="button" onClick={() => go('/pages')} style={btn('plain', { flex: 1 })}>{P.back}</button>
            <button type="button" disabled={!kind} onClick={() => setStep(2)} style={btn('dark', { flex: 2, opacity: kind ? 1 : 0.45 })}>{P.next}</button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <h1 style={{ margin: '0 0 4px', fontSize: 22 }}>{P.c2Title}</h1>
          <label htmlFor="pg-name" style={label}>{P.nameLbl}</label>
          <input id="pg-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={P.namePh} style={input} autoFocus />
          <label htmlFor="pg-city" style={label}>{P.cityLbl}</label>
          <input id="pg-city" value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} placeholder="Kochi" style={input} />
          <div style={label}>{P.whoSees}</div>
          {[['members', P.seeMembers], ['signed_in', P.seeSigned], ['public', P.seePublic]].map(([v, t]) => radio(v, vis, setVis, t, 'vis'))}
          <div style={label}>{P.howJoin}</div>
          {[['invite', P.joinInvite], ['approval', P.joinApproval], ['link', P.joinLink]].map(([v, t]) => radio(v, join, setJoin, t, 'join'))}
          {err && <p role="alert" style={{ color: C.red, fontSize: 14, margin: '10px 0 0' }}>{err}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button type="button" onClick={() => setStep(1)} style={btn('plain', { flex: 1 })}>{P.back}</button>
            <button type="button" disabled={busy} onClick={make} style={btn('dark', { flex: 2 })}>{busy ? P.creating : P.createBtn}</button>
          </div>
        </Card>
      )}

      {step === 3 && made && (
        <Card style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40 }} aria-hidden="true">🎉</div>
          <h1 style={{ margin: '4px 0', fontSize: 22 }}>{P.c3Title}</h1>
          <p style={{ margin: '0 0 14px', color: '#555', fontSize: 14 }}>{P.c3Sub}</p>
          <input readOnly aria-label={P.copyLink} value={made.share_url} onFocus={(e) => e.target.select()} style={{ ...input, textAlign: 'center', fontSize: 13 }} />
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            <a href={waLink(`${fill(P.waText, { name: made.name })}\n${made.share_url}`)} target="_blank" rel="noopener noreferrer" style={{ ...btn('dark', { background: '#1f8f4a' }), textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{P.shareWa}</a>
            <button type="button" onClick={async () => { if (await copyText(made.share_url)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }} style={btn('plain')}>{copied ? `✓ ${P.copied}` : P.copyLink}</button>
            <button type="button" onClick={() => go(`/page/${made.slug}`)} style={btn('dark')}>{P.openPage}</button>
          </div>
        </Card>
      )}
    </PageFrame>
  );
}
