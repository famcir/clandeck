import React, { useState, useEffect, useCallback } from 'react';
import { pg, waLink, copyText, downloadMemberList } from './api.js';
import { PageFrame, Logo, Card, H, btn, input, label, C, usePT, roleText, isManager, fill } from './common.jsx';
import { readAsDataUrl, jpegOf } from '../deck/shared.jsx';

const PAGE = 30;

// one page. Members see it; people who look after it first choose "See my page" or "Change my page".
export default function PageHome({ slug, code, go }) {
  const [P, lang, setLang] = usePT();
  const [page, setPage] = useState(null);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState(null);               // null = not chosen yet, 'see' or 'change' (only for people who look after the page)
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await pg(`/api/pages/${encodeURIComponent(slug)}${code ? `?t=${encodeURIComponent(code)}` : ''}`);
    if (r.ok) { setPage(r.data); setErr(''); } else setErr(r.http === 404 ? 'notFound' : r.http === 401 ? 'login' : 'fail');
  }, [slug, code]);
  useEffect(() => { load(); }, [load]);

  if (err) {
    return (
      <PageFrame go={go} lang={lang} setLang={setLang}>
        <Card><p role="alert" style={{ margin: '0 0 12px' }}>{err === 'notFound' ? P.notFound : err === 'login' ? P.loginAgain : P.fail}</p><button type="button" onClick={() => go('/pages')} style={btn('dark')}>{P.back2}</button></Card>
      </PageFrame>
    );
  }
  if (!page) return <PageFrame go={go} lang={lang} setLang={setLang}><p style={{ color: C.soft }}>{P.loading}</p></PageFrame>;

  const manager = isManager(page.you);
  const can = (page.you && page.you.can) || {};
  const active = !!(page.you && page.you.status === 'active');
  const view = manager ? mode : 'see';

  return (
    <PageFrame go={go} lang={lang} setLang={setLang}>
      {page.cover_url && <img src={page.cover_url} alt="" style={{ width: '100%', height: 'clamp(90px, 18vw, 170px)', objectFit: 'cover', borderRadius: 14, marginBottom: 10, display: 'block' }} />}
      <Card>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Logo page={page} size={64} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={{ margin: 0, fontSize: 22, lineHeight: '28px', wordBreak: 'break-word' }}>{page.name}</h1>
            <div style={{ fontSize: 13, color: '#666', marginTop: 2 }}>{[page.city, `${page.member_count} ${page.member_count === 1 ? P.member : P.members}`].filter(Boolean).join(' · ')}</div>
            {page.you && <div style={{ fontSize: 12, color: '#444', marginTop: 4 }}>{roleText(P, page.you)}</div>}
          </div>
          {manager && mode && (
            <div role="group" style={{ display: 'flex', border: '1px solid #d8c5a3', borderRadius: 10, overflow: 'hidden' }}>
              {[['see', P.modeSee], ['change', P.modeChange]].map(([k, t]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); setMsg(''); }} style={{ minHeight: 40, padding: '8px 16px', border: 'none', background: mode === k ? C.ink : '#fff', color: mode === k ? '#fff' : C.ink, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{t}</button>)}
            </div>
          )}
        </div>
      </Card>

      {msg && <p role="status" style={{ background: '#eaf6ec', border: '1px solid #bfe0c4', borderRadius: 10, padding: '10px 12px', fontSize: 14, margin: '10px 0 0' }}>{msg}</p>}

      <JoinBox P={P} page={page} code={code} slug={slug} onDone={(m) => { setMsg(m); load(); }} />

      {manager && !mode && (
        <Card style={{ marginTop: 12 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>{P.whatToDo}</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            <button type="button" onClick={() => setMode('see')} style={btn('plain', { textAlign: 'left', padding: '14px 16px' })}><div style={{ fontSize: 16 }}>👁 {P.seeBtn}</div><div style={{ fontSize: 12, fontWeight: 400, color: '#666' }}>{P.seeSub}</div></button>
            <button type="button" onClick={() => setMode('change')} style={btn('plain', { textAlign: 'left', padding: '14px 16px' })}><div style={{ fontSize: 16 }}>✏️ {P.changeBtn}</div><div style={{ fontSize: 12, fontWeight: 400, color: '#666' }}>{P.changeSub}</div></button>
          </div>
        </Card>
      )}

      {view === 'see' && <SeePage P={P} page={page} active={active} onLeft={() => go('/pages')} />}
      {view === 'change' && <ChangePage P={P} page={page} can={can} owner={page.you.role === 'owner'} reload={load} setMsg={setMsg} go={go} />}
    </PageFrame>
  );
}

// the box for people who are not members yet: join with one tap, or ask
function JoinBox({ P, page, code, slug, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const you = page.you;
  if (you && (you.status === 'active' || you.status === 'declined')) return null;
  if (you && you.status === 'pending') return <Card style={{ marginTop: 12 }}><p style={{ margin: 0 }}>{P.asked}</p></Card>;
  const invited = (you && you.status === 'invited') || !!(page.invite && page.invite.listed);
  const linkOk = !!(page.invite && page.invite.link_ok);
  if (!invited && page.join_mode === 'invite') return <Card style={{ marginTop: 12 }}><p style={{ margin: 0 }}>{P.byInvite}</p></Card>;
  const join = async () => {
    setBusy(true); setErr('');
    const r = await pg('/api/pages/join', { method: 'POST', body: { slug, token: code || '' } });
    setBusy(false);
    if (r.ok) onDone(r.status === 'pending' ? P.asked : P.joinedNow); else setErr(r.error || P.joinFail);
  };
  return (
    <Card style={{ marginTop: 12, background: invited ? '#eaf6ec' : C.card }}>
      {invited && <p style={{ margin: '0 0 10px', fontWeight: 700, fontSize: 16 }}>🎉 {P.invitedTo}</p>}
      {err && <p role="alert" style={{ color: C.red, fontSize: 14, margin: '0 0 8px' }}>{err}</p>}
      <button type="button" disabled={busy} onClick={join} style={btn('dark', { width: '100%', fontSize: 16, minHeight: 50 })}>{invited || (linkOk && page.join_mode === 'link') ? P.joinBtn : P.askBtn}</button>
    </Card>
  );
}

// ---------------------------------------------------------------- SEE: how members see the page
function SeePage({ P, page, active, onLeft }) {
  const [list, setList] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const canSee = !!page.can_see_directory;

  const fetchMembers = useCallback(async (offset, text) => {
    setBusy(true);
    const r = await pg(`/api/pages/${encodeURIComponent(page.id)}/members?limit=${PAGE}&offset=${offset}${text ? `&q=${encodeURIComponent(text)}` : ''}`);
    setBusy(false);
    if (r.ok) { setTotal(r.total); setList((old) => (offset ? [...old, ...r.data] : r.data)); }
  }, [page.id]);
  useEffect(() => { if (canSee) { const t = setTimeout(() => fetchMembers(0, q), q ? 300 : 0); return () => clearTimeout(t); } return undefined; }, [canSee, q, fetchMembers]);
  const leave = async () => { const r = await pg(`/api/pages/${encodeURIComponent(page.id)}/leave`, { method: 'POST' }); if (r.ok) onLeft(); };

  return (
    <>
      {page.about && <Card style={{ marginTop: 12 }}><H>{P.about}</H><p style={{ margin: 0, fontSize: 15, lineHeight: '23px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{page.about}</p></Card>}

      {canSee && page.office_bearers && page.office_bearers.length > 0 && (
        <Card style={{ marginTop: 12 }}>
          <H>{P.bearers}</H>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
            {page.office_bearers.map((m) => (
              <div key={m.id} style={{ background: '#faf7f2', border: '1px solid #f0e9dc', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>{m.name}</div>
                <div style={{ fontSize: 12, color: '#666' }}>{m.title}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card style={{ marginTop: 12 }}>
        <H>{P.membersT}</H>
        {!canSee ? <p style={{ margin: 0, color: '#555' }}>{P.dirClosed}</p> : (
          <>
            <input aria-label={P.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={P.search} style={{ ...input, marginBottom: 10 }} />
            {!busy && !list.length && <p style={{ margin: 0, color: C.soft, fontSize: 14 }}>{P.noMembers}</p>}
            <div style={{ display: 'grid' }}>
              {list.map((m) => (
                <div key={m.id} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: '1px solid #f0e9dc', alignItems: 'flex-start' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, overflow: 'hidden', background: '#e8d5b0', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#5a4524' }}>
                    {m.photo_url ? <img src={m.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (m.name || '?').trim().charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>{m.name}{m.is_you ? ' ⭐' : ''}</div>
                    {(m.title || m.unit) && <div style={{ fontSize: 12, color: '#666' }}>{[m.title, m.unit].filter(Boolean).join(' · ')}</div>}
                    {m.family.length > 0 && <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>{m.family.map((f) => <span key={f.id} style={{ background: '#f3efe6', borderRadius: 8, padding: '1px 8px', fontSize: 12 }}>{f.name}{f.relation ? `, ${f.relation.toLowerCase()}` : ''}</span>)}</div>}
                  </div>
                  {m.phone && <a href={`tel:${m.phone}`} style={{ ...btn('plain', { minHeight: 36, padding: '6px 12px', fontSize: 13 }), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>📞 {P.callIt}</a>}
                </div>
              ))}
            </div>
            {list.length < total && <button type="button" disabled={busy} onClick={() => fetchMembers(list.length, q)} style={btn('plain', { width: '100%', marginTop: 8 })}>{P.more}</button>}
          </>
        )}
      </Card>

      {active && page.you.role !== 'owner' && (
        <div style={{ marginTop: 14, textAlign: 'center' }}>
          {!asking ? <button type="button" onClick={() => setAsking(true)} style={{ background: 'none', border: 'none', color: C.red, fontSize: 13, cursor: 'pointer', textDecoration: 'underline', minHeight: 40 }}>{P.leave}</button>
            : <span style={{ fontSize: 14 }}>{P.leaveAsk} <button type="button" onClick={leave} style={btn('danger', { minHeight: 36, padding: '4px 14px' })}>{P.yes}</button> <button type="button" onClick={() => setAsking(false)} style={btn('plain', { minHeight: 36, padding: '4px 14px' })}>{P.no}</button></span>}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- CHANGE: settings, share link, requests, delete
function ChangePage({ P, page, can, owner, reload, setMsg, go }) {
  const [f, setF] = useState({ name: page.name, about: page.about, city: page.city, vis: page.directory_visibility, join: page.join_mode });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [reqs, setReqs] = useState([]);
  const [copied, setCopied] = useState(false);
  const [askNew, setAskNew] = useState(false);
  const [del, setDel] = useState(false);
  const [typed, setTyped] = useState('');
  const set = (k) => (e) => setF((o) => ({ ...o, [k]: e.target.value }));
  const canReq = can.requests || can.members;

  const loadReqs = useCallback(async () => {
    if (!canReq) return;
    const r = await pg(`/api/pages/${encodeURIComponent(page.id)}/members?status=pending&limit=50`);
    if (r.ok) setReqs(r.data);
  }, [page.id, canReq]);
  useEffect(() => { loadReqs(); }, [loadReqs]);

  const save = async () => {
    setBusy('save'); setErr('');
    const body = {};
    if (can.design) Object.assign(body, { name: f.name, about: f.about, city: f.city });
    if (can.visibility) Object.assign(body, { directory_visibility: f.vis, join_mode: f.join });
    const r = await pg(`/api/pages/${encodeURIComponent(page.id)}`, { method: 'PUT', body });
    setBusy('');
    if (r.ok) { setMsg(P.saved); reload(); } else setErr(r.error || P.fail);
  };
  const pickLogo = async (e) => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    setBusy('logo'); setErr('');
    try {
      const small = await jpegOf(await readAsDataUrl(file), 400, true, 0.85);
      const r = await pg(`/api/pages/${encodeURIComponent(page.id)}`, { method: 'PUT', body: { logo: small } });
      if (r.ok) { setMsg(P.saved); reload(); } else setErr(r.error || P.fail);
    } catch (x) { setErr(x.message || P.fail); }
    setBusy('');
  };
  const link = async (action) => { setBusy('link'); const r = await pg(`/api/pages/${encodeURIComponent(page.id)}/link`, { method: 'POST', body: { action } }); setBusy(''); setAskNew(false); if (r.ok) reload(); else setErr(r.error || P.fail); };
  const answer = async (m, action) => { const r = await pg(`/api/pages/${encodeURIComponent(page.id)}/requests/${encodeURIComponent(m.id)}`, { method: 'POST', body: { action } }); if (r.ok) { loadReqs(); reload(); } else setErr(r.error || P.fail); };
  const remove = async () => {
    setBusy('del'); setErr('');
    const r = await pg(`/api/pages/${encodeURIComponent(page.id)}`, { method: 'DELETE', body: { confirm: typed } });
    setBusy('');
    if (r.ok) go('/pages'); else setErr(r.error || P.fail);
  };

  return (
    <>
      {err && <p role="alert" style={{ color: C.red, fontSize: 14, margin: '10px 0 0' }}>{err}</p>}

      {canReq && (
        <Card style={{ marginTop: 12 }} id="pg-requests">
          <H>{P.requests}</H>
          {!reqs.length && <p style={{ margin: 0, color: C.soft, fontSize: 14 }}>{P.nobodyWaiting}</p>}
          {reqs.map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #f0e9dc', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 140, fontWeight: 700 }}>{m.name}</div>
              <button type="button" onClick={() => answer(m, 'approve')} style={btn('dark', { minHeight: 40 })}>{P.approve}</button>
              <button type="button" onClick={() => answer(m, 'decline')} style={btn('plain', { minHeight: 40 })}>{P.decline}</button>
            </div>
          ))}
        </Card>
      )}

      {can.link && page.share_url && (
        <Card style={{ marginTop: 12 }} id="pg-share">
          <H>{P.shareT}</H>
          <p style={{ margin: '0 0 8px', fontSize: 13, color: page.link_on ? C.green : C.red, fontWeight: 700 }}>{page.link_on ? P.linkOn : P.linkOff}</p>
          <input readOnly aria-label={P.shareT} value={page.share_url} onFocus={(e) => e.target.select()} style={{ ...input, fontSize: 13 }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <a href={waLink(`${fill(P.waText, { name: page.name })}\n${page.share_url}`)} target="_blank" rel="noopener noreferrer" style={{ ...btn('dark', { background: '#1f8f4a' }), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>{P.shareWa}</a>
            <button type="button" onClick={async () => { if (await copyText(page.share_url)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }} style={btn('plain')}>{copied ? `✓ ${P.copied}` : P.copyLink}</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" disabled={busy === 'link'} onClick={() => link(page.link_on ? 'off' : 'on')} style={btn('plain', { minHeight: 38, fontSize: 13 })}>{page.link_on ? P.turnOff : P.turnOn}</button>
            {!askNew ? <button type="button" onClick={() => setAskNew(true)} style={btn('plain', { minHeight: 38, fontSize: 13 })}>{P.newLink}</button>
              : <span style={{ fontSize: 13 }}>{P.newLinkAsk} <button type="button" onClick={() => link('new')} style={btn('danger', { minHeight: 36, padding: '4px 14px' })}>{P.yes}</button> <button type="button" onClick={() => setAskNew(false)} style={btn('plain', { minHeight: 36, padding: '4px 14px' })}>{P.no}</button></span>}
          </div>
        </Card>
      )}

      {(can.design || can.visibility) && (
        <Card style={{ marginTop: 12 }} id="pg-settings">
          <H>{P.settings}</H>
          {can.design && (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <Logo page={page} size={64} />
                <label style={{ ...btn('plain'), display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>{busy === 'logo' ? P.loading : P.pickLogo}<input type="file" accept="image/*" onChange={pickLogo} aria-label={P.logo} style={{ display: 'none' }} /></label>
              </div>
              <label htmlFor="pg-e-name" style={label}>{P.nameLbl}</label>
              <input id="pg-e-name" value={f.name} maxLength={120} onChange={set('name')} style={input} />
              <label htmlFor="pg-e-city" style={label}>{P.cityLbl}</label>
              <input id="pg-e-city" value={f.city} maxLength={80} onChange={set('city')} style={input} />
              <label htmlFor="pg-e-about" style={label}>{P.about}</label>
              <textarea id="pg-e-about" value={f.about} maxLength={1000} rows={4} onChange={set('about')} style={{ ...input, minHeight: 100, resize: 'vertical' }} />
            </>
          )}
          {can.visibility && (
            <>
              <label htmlFor="pg-e-vis" style={label}>{P.whoSees}</label>
              <select id="pg-e-vis" value={f.vis} onChange={set('vis')} style={input}><option value="members">{P.seeMembers}</option><option value="signed_in">{P.seeSigned}</option><option value="public">{P.seePublic}</option></select>
              <label htmlFor="pg-e-join" style={label}>{P.howJoin}</label>
              <select id="pg-e-join" value={f.join} onChange={set('join')} style={input}><option value="invite">{P.joinInvite}</option><option value="approval">{P.joinApproval}</option><option value="link">{P.joinLink}</option></select>
            </>
          )}
          <button type="button" disabled={busy === 'save'} onClick={save} style={btn('dark', { width: '100%', marginTop: 14 })}>{P.save}</button>
        </Card>
      )}

      {(can.members || owner) && (
        <Card style={{ marginTop: 12 }}>
          {can.members && <button type="button" onClick={() => downloadMemberList(page)} style={btn('plain', { width: '100%' })}>⬇ {P.saveList}</button>}
          {owner && !del && <button type="button" onClick={() => setDel(true)} style={btn('danger', { width: '100%', marginTop: can.members ? 10 : 0 })}>{P.danger}</button>}
          {owner && del && (
            <div id="pg-delete" style={{ marginTop: can.members ? 14 : 0 }}>
              <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>{fill(P.delTitle, { name: page.name })}</h2>
              <p style={{ margin: '0 0 10px', fontSize: 14, lineHeight: '21px' }}>{fill(P.delWarn, { n: page.member_count })}</p>
              <label htmlFor="pg-del-name" style={{ ...label, marginTop: 0 }}>{P.typeName}</label>
              <input id="pg-del-name" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={page.name} style={input} />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="button" onClick={() => { setDel(false); setTyped(''); }} style={btn('plain', { flex: 1 })}>{P.keep}</button>
                <button type="button" disabled={busy === 'del' || typed.trim().toLowerCase() !== page.name.trim().toLowerCase()} onClick={remove} style={btn('danger', { flex: 1, opacity: typed.trim().toLowerCase() === page.name.trim().toLowerCase() ? 1 : 0.45 })}>{P.delBtn}</button>
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
