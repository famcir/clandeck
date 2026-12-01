import React, { useState, useEffect } from 'react';
import { API_URL, Avatar, navBtn } from './shared.jsx';

// ================= INVITE (temporary login to share by WhatsApp / SMS) =================
const invInput = { width: '100%', padding: '12px 16px', borderRadius: '20px', border: 'none', background: '#f0ede8', fontSize: '13px', boxSizing: 'border-box', outline: 'none' };
const invLabel = { fontSize: '9px', fontWeight: 600, color: '#8a7a65', letterSpacing: '0.5px', marginBottom: '6px', display: 'block' };

export function InviteModal({ invite, setInvite, home }) {
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) setInvite(null); };

  const create = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${API_URL}/api/profiles/invite`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: invite.person.id, home_id: home.id, mobile: invite.mobile }),
      });
      let data = {}; try { data = await r.json(); } catch { /* not JSON */ }
      if (!r.ok || !data.success) throw new Error(data.error || 'Could not create the login');
      setInvite((i) => ({ ...i, result: data }));
    } catch (e) { alert(e.message); }
    setBusy(false);
  };

  const text = () => {
    const r = invite.result;
    return `Hi ${r.name}, ${home.display_name || 'a family member'} added you to the family tree on ClanDeck.\n\nOpen https://clandeck.com and log in with\nUsername: ${r.username}\nPassword: ${r.password}\n\nThis temporary login works for ${r.valid_days} days. After you log in, please set your own username and password.`;
  };
  // digits only; a plain 10-digit number gets the India code 91
  const num = () => { const d = String(invite.mobile || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
  const whatsapp = () => window.open(`https://wa.me/${num()}?text=${encodeURIComponent(text())}`, '_blank', 'noopener');
  const sms = () => { window.location.href = `sms:${num() ? '+' + num() : ''}?body=${encodeURIComponent(text())}`; };
  const copy = async () => { try { await navigator.clipboard.writeText(text()); alert('Message copied'); } catch { alert('Could not copy, please select the text and copy it'); } };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }} onClick={close}>
      <div style={{ background: '#f7f4ef', borderRadius: 16, padding: 20, width: '100%', maxWidth: 440, maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ fontWeight: 600, margin: 0 }}>Invite {invite.person.display_name}</h3>
        {!invite.result ? (
          <>
            <p style={{ fontSize: 13, color: '#555', lineHeight: 1.5 }}>This makes a <b>temporary username and password</b> for {invite.person.display_name}, valid for 7 days. They log in, see their own family tree, and add their own family members.</p>
            <label style={invLabel}>MOBILE NUMBER (FOR WHATSAPP / SMS)</label>
            <input value={invite.mobile} onChange={(e) => setInvite((i) => ({ ...i, mobile: e.target.value }))} placeholder="e.g. 9876543210" inputMode="tel" style={invInput} />
            <div style={{ fontSize: 10, color: '#8a7a65', marginTop: 4 }}>A 10-digit number gets the India code (91). For other countries type the full number with the country code.</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button type="button" onClick={close} style={{ flex: 1, padding: 12, borderRadius: 20, border: '1px solid #ddd', background: 'white', fontWeight: 500, cursor: 'pointer' }}>Cancel</button>
              <button type="button" disabled={busy} onClick={create} style={{ flex: 2, padding: 12, borderRadius: 20, border: 'none', background: 'black', color: 'white', fontWeight: 600, cursor: 'pointer' }}>{busy ? 'Creating...' : 'Create temporary login'}</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ margin: '12px 0', padding: 12, background: 'white', border: '1px solid #e9e2d6', borderRadius: 12, fontSize: 13, lineHeight: 1.7 }}>
              <div><span style={{ color: '#8a7a65', fontSize: 11, fontWeight: 500 }}>USERNAME</span><br /><b style={{ fontFamily: 'monospace', fontSize: 15 }}>{invite.result.username}</b></div>
              <div style={{ marginTop: 6 }}><span style={{ color: '#8a7a65', fontSize: 11, fontWeight: 500 }}>PASSWORD</span><br /><b style={{ fontFamily: 'monospace', fontSize: 15 }}>{invite.result.password}</b></div>
            </div>
            <div style={{ fontSize: 11, color: '#8a5a10', background: '#fff8e1', border: '1px solid #f1dc9a', borderRadius: 10, padding: '8px 10px' }}>⚠️ The password is shown only now. Share it right away. If it is lost, press Invite again to make a new one.</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <button type="button" onClick={whatsapp} style={{ flex: 1, minWidth: 120, padding: 11, borderRadius: 20, border: 'none', background: '#25d366', color: 'white', fontWeight: 600, cursor: 'pointer' }}>WhatsApp</button>
              <button type="button" onClick={sms} style={{ flex: 1, minWidth: 90, padding: 11, borderRadius: 20, border: 'none', background: '#1a73e8', color: 'white', fontWeight: 600, cursor: 'pointer' }}>SMS</button>
              <button type="button" onClick={copy} style={{ flex: 1, minWidth: 90, padding: 11, borderRadius: 20, border: '1px solid #ddd', background: 'white', fontWeight: 600, cursor: 'pointer' }}>Copy</button>
            </div>
            <button type="button" onClick={() => setInvite(null)} style={{ width: '100%', marginTop: 10, padding: 10, borderRadius: 20, border: 'none', background: 'transparent', color: '#8a7a65', fontWeight: 500, cursor: 'pointer' }}>Done</button>
          </>
        )}
      </div>
    </div>
  );
}


// ================= MY GROUPS (friends, school, college, custom) =================
const KIND_ICON = { friends: '👫', school: '🏫', college: '🎓', custom: '⭐' };
const KIND_HINT = { friends: 'e.g. Weekend cricket gang', school: "e.g. St. Mary's 2005 batch", college: 'e.g. NIT Calicut Mech 2012', custom: 'e.g. Neighbours, Office team' };
const gPost = async (path, body) => {
  const r = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let data = {}; try { data = await r.json(); } catch { /* not JSON */ }
  if (!r.ok || data.success === false) throw new Error(data.error || 'Something went wrong');
  return data;
};
const smallPill = (dark) => ({ padding: '5px 12px', borderRadius: 14, border: dark ? 'none' : '1px solid #e0d2b4', background: dark ? '#1a1a1a' : '#fff', color: dark ? '#fff' : '#5a4524', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' });

function AddMemberModal({ group, homeId, members, onClose, onChange }) {
  const [tab, setTab] = useState('find');
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [name, setName] = useState('');
  const [gender, setGender] = useState('Male');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const inGroup = new Set(members.map((m) => m.id));

  useEffect(() => {
    const term = q.trim();
    if (tab !== 'find' || term.length < 2) { setResults([]); return undefined; }
    let dead = false;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`${API_URL}/api/profiles/search?q=${encodeURIComponent(term)}&owner_profile_id=${encodeURIComponent(homeId)}&include_linked=1`);
        const j = await r.json();
        if (!dead) setResults(j.success ? j.data : []);
      } catch { if (!dead) setResults([]); }
      if (!dead) setSearching(false);
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q, tab, homeId]);

  const add = async (body, label) => {
    setBusy(true); setMsg('');
    try {
      const j = await gPost(`/api/groups/${group.id}/members`, { home_id: homeId, ...body });
      onChange(j.data); setMsg(`✓ ${label} added`);
      if (body.display_name) setName('');
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#f7f4ef', borderRadius: 16, padding: 20, width: '100%', maxWidth: 420, maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ fontWeight: 600, margin: '0 0 12px', fontSize: 15 }}>Add to {group.name}</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button type="button" onClick={() => { setTab('find'); setMsg(''); }} style={navBtn(tab === 'find')}>Find on ClanDeck</button>
          <button type="button" onClick={() => { setTab('new'); setMsg(''); }} style={navBtn(tab === 'new')}>New person</button>
        </div>
        {tab === 'find' ? (
          <>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name, or an exact email / mobile number" style={{ width: '100%', padding: '11px 14px', borderRadius: 20, border: 'none', background: '#f0ede8', fontSize: 13, boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit' }} />
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {searching && <div style={{ fontSize: 12, color: '#8a7a65' }}>Searching...</div>}
              {!searching && q.trim().length >= 2 && results.length === 0 && <div style={{ fontSize: 12, color: '#8a7a65' }}>Nobody found. Use "New person" to add them by name.</div>}
              {results.map((r) => (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#fff', borderRadius: 12, padding: 8 }}>
                  <Avatar p={r} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.display_name}</div>
                    <div style={{ fontSize: 11, color: '#8a7a65' }}>{[r.nickname, r.location].filter(Boolean).join(' • ') || (r.is_claimed ? 'On ClanDeck' : 'Added by you')}</div>
                  </div>
                  {inGroup.has(r.id)
                    ? <span style={{ fontSize: 11, color: '#4a8a3a', fontWeight: 600 }}>✓ In group</span>
                    : <button type="button" disabled={busy} onClick={() => add({ profile_id: r.id }, r.display_name)} style={smallPill(true)}>Add</button>}
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" maxLength={80} style={{ width: '100%', padding: '11px 14px', borderRadius: 20, border: 'none', background: '#f0ede8', fontSize: 13, boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              {['Male', 'Female'].map((g) => (
                <button key={g} type="button" onClick={() => setGender(g)} style={{ ...smallPill(gender === g), flex: 1, padding: '9px' }}>{g}</button>
              ))}
            </div>
            <button type="button" disabled={busy || !name.trim()} onClick={() => add({ display_name: name, gender }, name.trim())} style={{ ...smallPill(true), width: '100%', marginTop: 12, padding: 12, borderRadius: 20, fontSize: 13, opacity: busy || !name.trim() ? 0.5 : 1 }}>{busy ? 'Adding...' : 'Add person'}</button>
            <div style={{ fontSize: 10, color: '#8a7a65', marginTop: 6 }}>You can invite them later with a temporary login, and add their own family.</div>
          </>
        )}
        {msg && <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: msg.startsWith('✓') ? '#4a8a3a' : '#b3261e' }}>{msg}</div>}
        <button type="button" onClick={onClose} style={{ width: '100%', marginTop: 12, padding: 10, borderRadius: 20, border: 'none', background: 'transparent', color: '#8a7a65', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Done</button>
      </div>
    </div>
  );
}

export function GroupsCard({ groups, homeId, ownerId, onChange, onOpen, onInvite }) {
  const [open, setOpen] = useState({});        // expanded groups
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState('school');
  const [adding, setAdding] = useState(null);  // group id the "Add" pop-up is for
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // keep the first group (My Friends) open the first time
  useEffect(() => { if (groups.length && Object.keys(open).length === 0) setOpen({ [groups[0].id]: true }); }, [groups]); // eslint-disable-line

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const create = () => run(async () => {
    const j = await gPost('/api/groups', { home_id: homeId, name: newName, kind: newKind });
    onChange(j.data); setNewName(''); setShowNew(false);
    const made = j.data.find((g) => g.name.toLowerCase() === newName.trim().replace(/\s+/g, ' ').toLowerCase());
    if (made) setOpen((o) => ({ ...o, [made.id]: true }));
  });
  const rename = (g) => { const n = window.prompt('New name for this group', g.name); if (n && n.trim() && n.trim() !== g.name) run(async () => onChange((await gPost(`/api/groups/${g.id}/rename`, { home_id: homeId, name: n })).data)); };
  const del = (g) => { if (window.confirm(`Delete the group "${g.name}"? The people in it are not deleted from ClanDeck.`)) run(async () => onChange((await gPost(`/api/groups/${g.id}/delete`, { home_id: homeId })).data)); };
  const removeMember = (g, m) => { if (window.confirm(`Remove ${m.display_name} from "${g.name}"?`)) run(async () => onChange((await gPost(`/api/groups/${g.id}/members/remove`, { home_id: homeId, profile_id: m.id })).data)); };
  const toggleShare = (g) => run(async () => onChange((await gPost(`/api/groups/${g.id}/visibility`, { home_id: homeId, visibility: g.visibility === 'family' ? 'private' : 'family' })).data));
  const addingGroup = groups.find((g) => g.id === adding);

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h3 style={{ fontWeight: 600, fontSize: 12, margin: 0 }}>My Groups ({groups.filter((g) => !g.is_default).length})</h3>
        <button type="button" onClick={() => { setShowNew((v) => !v); setErr(''); }} style={smallPill(!showNew)}>{showNew ? 'Cancel' : '＋ New group'}</button>
      </div>

      {showNew && (
        <div style={{ background: '#faf6ee', border: '1px solid #f0e0c0', borderRadius: 10, padding: 10, marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {Object.keys(KIND_ICON).map((k) => (
              <button key={k} type="button" onClick={() => setNewKind(k)} style={smallPill(newKind === k)}>{KIND_ICON[k]} {k === 'custom' ? 'Other' : k[0].toUpperCase() + k.slice(1)}</button>
            ))}
          </div>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} placeholder={KIND_HINT[newKind]} onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim()) create(); }}
            style={{ width: '100%', padding: '9px 12px', borderRadius: 16, border: '1px solid #e8dcc2', background: '#fff', fontSize: 12, boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit' }} />
          <button type="button" disabled={busy || !newName.trim()} onClick={create} style={{ ...smallPill(true), width: '100%', marginTop: 8, padding: 9, opacity: busy || !newName.trim() ? 0.5 : 1 }}>Create group</button>
        </div>
      )}
      {err && <div style={{ fontSize: 11, color: '#b3261e', marginBottom: 8 }}>{err}</div>}

      {groups.length === 0 && <p style={{ fontSize: 11, color: '#aaa' }}>Loading your groups…</p>}
      {groups.map((g) => {
        const isOpen = !!open[g.id];
        return (
          <div key={g.id} style={{ border: '1px solid #f0e0c0', borderRadius: 10, marginBottom: 8, background: '#fff', overflow: 'hidden' }}>
            <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))} aria-expanded={isOpen}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px', border: 'none', background: isOpen ? '#faf6ee' : '#fff', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
              <span style={{ fontSize: 15 }}>{KIND_ICON[g.kind] || '⭐'}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
              <span style={{ fontSize: 11, color: '#8a7a65' }}>{g.members.length}</span>
              <span style={{ fontSize: 10, color: '#8a7a65' }}>{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div style={{ padding: '4px 8px 8px' }}>
                {g.members.length === 0 && <div style={{ fontSize: 11, color: '#aaa', padding: '6px 2px' }}>No one here yet.</div>}
                {g.members.map((m) => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button type="button" onClick={() => onOpen(m, g.name)} title={`Open ${m.display_name}'s family tree`}
                      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '5px 4px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 8, fontFamily: 'inherit' }}>
                      <Avatar p={m} size={28} />
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.display_name}</span>
                      {m.status === 'pending' && <span title="Waiting for them to accept" style={{ fontSize: 9, color: '#8a5a10', background: '#fff8e1', border: '1px solid #f1dc9a', borderRadius: 10, padding: '1px 6px', flexShrink: 0 }}>⏳ waiting</span>}
                    </button>
                    {!m.is_claimed && ownerId && m.owner_user_id === ownerId && (
                      <button type="button" onClick={() => onInvite(m)} title={`Invite ${m.display_name} (temporary login by WhatsApp / SMS)`} aria-label={`Invite ${m.display_name}`}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, padding: '4px 5px' }}>📤</button>
                    )}
                    <button type="button" onClick={() => removeMember(g, m)} title={`Remove ${m.display_name} from this group`} aria-label={`Remove ${m.display_name}`}
                      style={{ border: 'none', background: 'none', color: '#b0a088', cursor: 'pointer', fontSize: 13, padding: '4px 6px' }}>✕</button>
                  </div>
                ))}
                <button type="button" onClick={() => toggleShare(g)} disabled={busy} aria-pressed={g.visibility === 'family'}
                  title="When this is on, your relatives can find these people by searching, and see the path through you"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', margin: '6px 0 2px', padding: '6px 8px', borderRadius: 10, border: '1px solid #ece0c6', background: g.visibility === 'family' ? '#eef7ea' : '#faf7f2', cursor: 'pointer', fontSize: 11, fontWeight: 600, color: g.visibility === 'family' ? '#3f7a2f' : '#8a7a65', fontFamily: 'inherit', textAlign: 'left' }}>
                  <span>{g.visibility === 'family' ? '👨‍👩‍👧 Shared with my family' : '🔒 Only I can see this'}</span>
                  <span style={{ marginLeft: 'auto', fontWeight: 500, textDecoration: 'underline' }}>{g.visibility === 'family' ? 'Make private' : 'Share'}</span>
                </button>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <button type="button" onClick={() => setAdding(g.id)} style={smallPill(true)}>＋ Add people</button>
                  {!g.is_default && <button type="button" onClick={() => rename(g)} style={smallPill(false)}>Rename</button>}
                  {!g.is_default && <button type="button" onClick={() => del(g)} style={{ ...smallPill(false), color: '#b3261e' }}>Delete</button>}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {addingGroup && <AddMemberModal group={addingGroup} homeId={homeId} members={addingGroup.members} onClose={() => setAdding(null)} onChange={onChange} />}
    </div>
  );
}

// groups other people made and I accepted: they show up in my own profile
export function JoinedGroups({ groups, onOpen }) {
  const [open, setOpen] = useState({});
  if (!groups.length) return null;
  return (
    <div className="card" style={{ marginTop: 16, padding: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>Groups I'm in ({groups.length})</div>
      {groups.map((g) => (
        <div key={g.id} style={{ border: '1px solid #f0e0c0', borderRadius: 10, marginBottom: 8, background: '#fff', overflow: 'hidden' }}>
          <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
              {g.owner && <span style={{ display: 'block', fontSize: 10, color: '#8a7a65' }}>by {g.owner.display_name}</span>}
            </span>
            <span style={{ fontSize: 11, color: '#8a7a65' }}>{g.members.length + (g.owner ? 1 : 0)} {open[g.id] ? '▲' : '▼'}</span>
          </button>
          {open[g.id] && (
            <div style={{ padding: '2px 8px 8px' }}>
              {[g.owner, ...g.members].filter(Boolean).map((m, i) => (
                <button key={m.id} type="button" onClick={() => onOpen(m, g.name)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '5px 4px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 8, fontFamily: 'inherit' }}>
                  <Avatar p={m} size={26} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.display_name}</span>
                  {i === 0 && <span style={{ fontSize: 9, color: '#8a7a65' }}>owner</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}