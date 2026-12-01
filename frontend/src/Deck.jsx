import React, { useState, useEffect, useRef, useCallback } from 'react';
import CommonHeader from './CommonHeader.jsx';
import ChatSystem from './ChatSystem.jsx';
import { API_URL, PenIcon, dateOnlyStr, fmtPoints, jpegOf, readAsDataUrl } from './deck/shared.jsx';
import { LANGS, useLang } from './deck/i18n.js';
import { COVER_ASPECT, CropModal, EditableRow, usePoints } from './deck/ProfileParts.jsx';
import { GroupsCard, InviteModal, JoinedGroups } from './deck/Groups.jsx';
import { FindPeople, SearchPanel } from './deck/Find.jsx';
import { AdSlot, NewsCorner, WaitingCard } from './deck/Side.jsx';
import { FamilyTree } from './deck/FamilyTree.jsx';
import { MediaCard } from './deck/Media.jsx';

// ================= DECK PAGE =================

const fmtDate = (d) => {
  if (!d) return '';
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? String(d).slice(0, 10) : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function Deck({ onGoProfile, onLogout, onGoNotifications }) {
  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
  const [family, setFamily] = useState([]);
  const [treeCount, setTreeCount] = useState(null);    // people shown in my own tree (father, mother, brothers/sisters, partner, children)
  const [groups, setGroups] = useState([]);
  const [privacy, setPrivacy] = useState({});
  const [showChat, setShowChat] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);          // unread chat messages (badge on the 💬 button)
  useEffect(() => {
    const token = (() => { try { return localStorage.getItem('token') || ''; } catch { return ''; } })();
    if (!token) return undefined;
    const check = () => fetch(`${API_URL}/api/chat/unread`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).then((j) => { if (j && j.success) setChatUnread(j.total); }).catch(() => {});
    check();
    const t = setInterval(check, 60000);
    // keeping one live link open while the Deck is open also shows this person as "Online" to others, and updates the badge at once
    let es = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_URL}/api/chat/stream?token=${encodeURIComponent(token)}`);
      es.addEventListener('message', check);
    }
    return () => { clearInterval(t); if (es) es.close(); };
  }, []);
  const [groupInvite, setGroupInvite] = useState(null);    // invite pop-up for a friend from My Groups
  const [notes, setNotes] = useState([]);                 // requests waiting for my Accept / Reject
  const [noteBusy, setNoteBusy] = useState('');
  const [noteErr, setNoteErr] = useState('');
  const infoSeen = useRef(null);
  const [showFind, setShowFind] = useState(false);     // the Find people card can be opened any time, not only when the tree is empty
  const [treeKey, setTreeKey] = useState(0);     // bumped to reload my tree after I accept a request
  const [joined, setJoined] = useState([]);               // groups made by others that I accepted
  const [viewing, setViewing] = useState(null);           // a member opened from search: view-only profile
  const [viewInfo, setViewInfo] = useState(null);         // that member's full public details
  useEffect(() => {
    setViewInfo(null);
    if (!viewing) return undefined;
    let dead = false;
    fetch(`${API_URL}/api/profiles/public/${encodeURIComponent(viewing.id)}?home_id=${encodeURIComponent(storedUser.id || storedUser.uname || '')}`)
      .then((r) => r.json()).then((j) => { if (!dead) setViewInfo(j.success ? j.data : { error: j.error || 'Could not load profile' }); })
      .catch(() => { if (!dead) setViewInfo({ error: 'Could not load profile' }); });
    return () => { dead = true; };
  }, [viewing]); // eslint-disable-line
  const [openReq, setOpenReq] = useState(null);
  const [searchQ, setSearchQ] = useState('');             // what is typed in the header search box
  const [searchOpen, setSearchOpen] = useState(true);       // results panel shown (closes after a pick, opens again when you type)          // a group member was clicked -> show their tree
  const [tempLogin, setTempLogin] = useState(false);   // still on a temporary password?
  const [photoUrl, setPhotoUrl] = useState(localStorage.getItem('photo_url') || '');
  const [pos, setPos] = useState(JSON.parse(localStorage.getItem('clandeck_photo_pos') || '{"x":50,"y":50,"zoom":100}'));
  const [profileInfo, setProfileInfo] = useState({
    nickname: localStorage.getItem('profile_nickname') || '',
    visibility: String(localStorage.getItem('profile_visibility') || 'public').toLowerCase()
  });
  const [lang, setLang, T] = useLang();
  const selfId = storedUser?.id || storedUser?.uname || '';
  const pts = usePoints(viewing ? viewing.id : selfId);
  const [selfInfo, setSelfInfo] = useState(null);            // my own public details (bio, born, place)
  useEffect(() => {
    if (!selfId) return undefined;
    let dead = false;
    fetch(`${API_URL}/api/profiles/public/${encodeURIComponent(selfId)}?home_id=${encodeURIComponent(selfId)}`)
      .then((r) => r.json()).then((j) => { if (!dead && j && j.success) setSelfInfo(j.data); }).catch(() => {});
    return () => { dead = true; };
  }, [selfId]);
  const [photoBusy, setPhotoBusy] = useState('');
  const [coverVer, setCoverVer] = useState('');
  const [coverOk, setCoverOk] = useState(true);
  useEffect(() => { setCoverOk(true); }, [viewing ? viewing.id : selfId]); // eslint-disable-line
  const [crop, setCrop] = useState(null);     // { kind: 'cover' | 'photo', src } while the drag-and-zoom editor is open
  const changeCover = async (file) => {
    if (!file) return;
    try { setCrop({ kind: 'cover', src: await readAsDataUrl(file) }); } catch (e) { setPhotoBusy(`${T.saveFail}: ${e.message}`); setTimeout(() => setPhotoBusy(''), 4000); }
  };
  const saveCover = async (compressed) => {
    setCrop(null); setPhotoBusy('Uploading…');
    try {
      const pr = await fetch(`${API_URL}/api/profile/${encodeURIComponent(selfId)}/photo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'cover', compressed }) }).then((r) => r.json());
      if (!pr || !pr.success) throw new Error((pr && pr.error) || 'Photo upload failed');
      setCoverOk(true); setCoverVer(String(Date.now())); setPhotoBusy('');
    } catch (e) { setPhotoBusy(`${T.saveFail}: ${e.message}`); setTimeout(() => setPhotoBusy(''), 4000); }
  };
  // save one or more of MY fields: fetch my full record first so the other fields (dates etc.) are kept as they are
  const saveSelf = async (changes) => {
    const g = await fetch(`${API_URL}/api/profile/${encodeURIComponent(selfId)}`).then((r) => r.json());
    if (!g || !g.success) throw new Error((g && g.error) || 'Could not load your profile');
    const q = g.data;
    const payload = {
      display_name: q.display_name, nickname: q.nickname || '', gender: q.gender, dob: dateOnlyStr(q.dob) || null,
      email: q.email, mobile: q.mobile_number, mobile_number: q.mobile_number, visibility: q.visibility || 'Public',
      show_in_deck: q.show_in_deck, is_alive: q.is_alive, dod: dateOnlyStr(q.dod) || null,
      location: q.location || '', bio: q.bio || '', ...changes,
    };
    const r = await fetch(`${API_URL}/api/profile/${encodeURIComponent(selfId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const j = await r.json();
    if (!j || !j.success) throw new Error((j && j.error) || 'Save failed');
    // keep this page and the other pages in step
    setSelfInfo((prev) => ({ ...(prev || {}), ...payload, dob: payload.dob, bio: payload.bio, location: payload.location }));
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      if (changes.display_name) { u.name = changes.display_name; localStorage.setItem('user', JSON.stringify(u)); localStorage.setItem('profile_name', changes.display_name); }
      if (changes.photo_url) { u.photo_url = changes.photo_url; localStorage.setItem('user', JSON.stringify(u)); localStorage.setItem('photo_url', changes.photo_url); }
      if ('nickname' in changes) localStorage.setItem('profile_nickname', changes.nickname || '');
      if (changes.visibility) localStorage.setItem('profile_visibility', String(changes.visibility).toLowerCase());
    } catch { /* ignore */ }
    if ('nickname' in changes || changes.visibility) setProfileInfo((prev) => ({ ...prev, ...('nickname' in changes ? { nickname: changes.nickname || '' } : {}), ...(changes.visibility ? { visibility: String(changes.visibility).toLowerCase() } : {}) }));
    return payload;
  };
  const changePhoto = async (file) => {
    if (!file) return;
    try { setCrop({ kind: 'photo', src: await readAsDataUrl(file) }); } catch (e) { setPhotoBusy(`${T.saveFail}: ${e.message}`); setTimeout(() => setPhotoBusy(''), 4000); }
  };
  const savePhoto = async (compressed, src) => {
    setCrop(null); setPhotoBusy('Uploading…');
    try {
      const original = await jpegOf(src, 1600, false, 0.9);
      const pr = await fetch(`${API_URL}/api/profile/${encodeURIComponent(selfId)}/photo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ compressed, original }) }).then((r) => r.json());
      if (!pr || !pr.success) throw new Error((pr && pr.error) || 'Photo upload failed');
      await saveSelf({ photo_url: pr.compressed_url, photo_original_url: pr.original_url || null, photo_compressed_url: pr.compressed_url, photo_bucket_key: pr.bucket_key || null, photo_x: 0, photo_y: 0, photo_zoom: 1 });
      setPhotoUrl(pr.compressed_url);
      const np = { x: 50, y: 50, zoom: 100 }; setPos(np);
      try { localStorage.setItem('clandeck_photo_pos', JSON.stringify(np)); } catch { /* ignore */ }
      setPhotoBusy('');
    } catch (e) { setPhotoBusy(`${T.saveFail}: ${e.message}`); setTimeout(() => setPhotoBusy(''), 4000); }
  };

  const loadGroups = useCallback(async () => {
    try {
      const r = await fetch(`${API_URL}/api/groups?home_id=${encodeURIComponent(storedUser.id || storedUser.uname || '')}`);
      const j = await r.json();
      if (j.success) setGroups(j.data);
    } catch { /* groups stay empty; the rest of the page still works */ }
  }, []); // eslint-disable-line
  useEffect(() => { loadGroups(); }, [loadGroups]);

  // "View profile" on the Notification wall page sends the person here
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('clandeck_open_profile');
      if (raw) { sessionStorage.removeItem('clandeck_open_profile'); setViewing({ ...JSON.parse(raw), way: '' }); }
    } catch { /* ignore */ }
  }, []);

  const loadNotes = useCallback(async () => {
    const home = encodeURIComponent(storedUser.id || storedUser.uname || '');
    try {
      const [a, b] = await Promise.all([fetch(`${API_URL}/api/notifications?home_id=${home}`).then((r) => r.json()), fetch(`${API_URL}/api/groups/joined?home_id=${home}`).then((r) => r.json())]);
      if (a.success) {
        setNotes(a.data);
        // a news item such as "X accepted your request" means my tree or groups changed: reload them
        const infos = a.data.filter((n) => n.kind === 'info').length;
        if (infoSeen.current !== null && infos > infoSeen.current) { setTreeKey((k) => k + 1); loadGroups(); }
        infoSeen.current = infos;
      }
      if (b.success) setJoined(b.data);
    } catch { /* offline: try again on the next tick */ }
  }, []); // eslint-disable-line
  useEffect(() => {
    loadNotes();
    const t = setInterval(loadNotes, 60000);
    const onVis = () => { if (document.visibilityState === 'visible') loadNotes(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [loadNotes]);
  const answerNote = async (n, action, groupId) => {
    setNoteBusy(n.id); setNoteErr('');
    try {
      const r = await fetch(`${API_URL}/api/notifications/${n.id}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ home_id: storedUser.id || storedUser.uname, action, group_id: groupId }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); if (j && j.error) setNoteErr(j.error); }
    } catch { /* the list below is refreshed either way */ }
    setNoteBusy('');
    await loadNotes();
    // the tree / groups may have changed after an accepted request
    try { setTreeKey((k) => k + 1); loadGroups(); } catch { /* ignore */ }
  };

  useEffect(() => {
    const safeParse = (key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(p => p && !p.photo_url?.startsWith('blob:') && !p.photo?.startsWith('blob:'));
      } catch { return []; }
    };
    
    try { 
      const p = JSON.parse(localStorage.getItem('clandeck_privacy') || '{}');
      setPrivacy(p);
      // If visibility is private, override
      const vis = String(localStorage.getItem('profile_visibility') || 'public').toLowerCase();
      if (vis === 'private') setPrivacy(prev => ({...prev, showName: false}));
    } catch { setPrivacy({}); }

    setPhotoUrl(localStorage.getItem('photo_url') || '');
    try { setPos(JSON.parse(localStorage.getItem('clandeck_photo_pos') || '{"x":50,"y":50,"zoom":100}')); } catch { setPos({x:50,y:50,zoom:100}); }

    setProfileInfo({
      nickname: localStorage.getItem('profile_nickname') || '',
      visibility: String(localStorage.getItem('profile_visibility') || 'public').toLowerCase()
    });

    const userId = storedUser?.id || storedUser?.uname || 'self';
    fetch(`${API_URL}/api/account/status/${encodeURIComponent(userId)}`).then(r => r.json()).then(j => setTempLogin(!!(j && j.is_temp))).catch(() => {});
    fetch(`${API_URL}/api/family?user_id=${userId}`)
      .then(r => r.json())
      .then(j => {
        if (j?.success && j?.data?.length) {
          const clean = j.data.filter(p => p && !p.photo_url?.startsWith('blob:') && !p.photo_url?.startsWith('data:'));
          console.log('Loaded from MySQL profiles:', clean.length);
          setFamily(clean);
          localStorage.setItem('clandeck_family', JSON.stringify(clean));
        } else {
          setFamily(safeParse('clandeck_family'));
        }
      })
      .catch(() => setFamily(safeParse('clandeck_family')));

    fetch(`${API_URL}/api/profile/${userId}`)
      .then(r => r.json())
      .then(j => {
        if (j?.data?.photo_url && !j.data.photo_url.startsWith('blob:')) {
          setPhotoUrl(j.data.photo_url);
          localStorage.setItem('photo_url', j.data.photo_url);
        }
        if (j?.data?.photo_pos) {
          try {
            const savedPos = typeof j.data.photo_pos === 'string' ? JSON.parse(j.data.photo_pos) : j.data.photo_pos;
            setPos(savedPos);
            localStorage.setItem('clandeck_photo_pos', JSON.stringify(savedPos));
          } catch {}
        }
        if (j?.data) {
          if (j.data.nickname) {
            localStorage.setItem('profile_nickname', j.data.nickname);
            setProfileInfo(prev => ({...prev, nickname: j.data.nickname}));
          }
          if (j.data.visibility) {
            const visNow = String(j.data.visibility).toLowerCase();
            localStorage.setItem('profile_visibility', visNow);
            setProfileInfo(prev => ({...prev, visibility: visNow}));
            if (visNow === 'private') setPrivacy(prev => ({...prev, showName: false}));
          }
        }
      })
      .catch(() => {});
  }, []);

  const visibleFamily = (family || []).filter(f => {
    if (!f) return false;
    if (f.photo_url?.startsWith('blob:') || f.photo?.startsWith('blob:')) return false;
    if (f.id === storedUser?.id) return false;
    if (f.id === storedUser?.uname) return false;
    if ((f.display_name || f.name || '').trim().toLowerCase() === (storedUser?.name || '').trim().toLowerCase()) return false;
    const v = f.show_in_deck ?? f.visible ?? 1;
    return v !== false && v !== 0 && v !== '0' && v !== null;
  });

  const getName = () => storedUser?.name || localStorage.getItem('profile_name') || storedUser?.display_name || 'User';
  const isPublic = profileInfo.visibility === 'public' && privacy.showName !== false;

  return (
    <div className="pg-font" style={{minHeight:'100vh', background:'#f7f4ef', width:'100%', maxWidth:'100%', overflowX:'hidden', boxSizing:'border-box'}}>
      <style>{`
        .pg-font :not(header):not(header *) { font-family: Arial, Helvetica, sans-serif; }
        .deck-grid > * { min-width: 0; }
        .deck-grid { display: grid; grid-template-columns: 300px minmax(0, 1fr) 300px; gap: 16px; width: 100%; padding: 16px 20px; box-sizing: border-box; }
        .waiting-jump { display: none; }
        @media(max-width: 1100px){ .waiting-jump { display: block; } }
        .card { background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 18px; }
        .deck-hero .hero-cover { height: clamp(110px, 16.7vw, 260px); }
        .deck-hero .hero-name { left: 156px; right: 16px; bottom: 12px; }
        .deck-hero .hero-avatar { left: 24px; top: -80px; width: 112px; height: 112px; }
        .deck-hero .hero-pen { left: 108px; top: 2px; }
        .deck-hero .hero-strip { padding: 5px 16px 5px 156px; }
        .deck-hero .lang-btn { height: 24px !important; padding: 0 12px !important; font-size: 11px !important; }
        @media(max-width: 700px){
          .deck-hero .hero-name { left: 112px; bottom: 8px; }
          .deck-hero .hero-name h1 { font-size: 20px !important; line-height: 24px !important; }
          .deck-hero .hero-avatar { left: 14px; top: -58px; width: 88px; height: 88px; font-size: 34px !important; }
          .deck-hero .hero-pen { left: 80px; top: 2px; }
          .deck-hero .hero-strip { padding: 38px 14px 8px; }
          .deck-hero .lang-btn { padding: 0 9px !important; font-size: 10px !important; height: 22px !important; }
        }
        @media(max-width: 1100px){ .deck-grid { grid-template-columns: 260px minmax(0, 1fr); } }
        @media(max-width: 700px){ .deck-grid { grid-template-columns: minmax(0, 1fr); padding: 12px; } .deck-grid .ad-square { margin-left: auto; margin-right: auto; } }
      `}</style>

      <CommonHeader self={storedUser} page="deck" onDeck={()=>{}} onProfile={onGoProfile} onNotifications={onGoNotifications} onLogout={onLogout} onSearch={(v) => { setSearchQ(v); setSearchOpen(true); }} />
      {crop && <CropModal src={crop.src} aspect={crop.kind === 'cover' ? COVER_ASPECT : 1} outW={crop.kind === 'cover' ? 1800 : 600} title={crop.kind === 'cover' ? T.changeCover : T.changePhoto} hint={T.dragHint} zoomLabel={T.zoom} saveLabel={T.save} cancelLabel={T.cancel}
        onSave={(d) => (crop.kind === 'cover' ? saveCover(d) : savePhoto(d, crop.src))} onCancel={() => setCrop(null)} />}
      {groupInvite && <InviteModal invite={groupInvite} setInvite={setGroupInvite} home={{ id: storedUser?.id || storedUser?.uname, display_name: storedUser?.name || storedUser?.Name || '' }} />}
      {searchOpen && <SearchPanel T={T} q={searchQ} homeId={storedUser?.id || storedUser?.uname} onClose={() => setSearchOpen(false)}
        onPick={(r) => {
          setSearchOpen(false);
          // every search result opens that person's profile (view only); the path from me is shown above it
          const way = r.kind === 'member' ? '' : ['You', ...r.path.map((x) => `${x.rel ? x.rel + ': ' : ''}${x.p.display_name}`)].join(' › ');
          // people connected to me: the line view starts from ME and follows the path (Me > Sanu > Meenu > Meenu's father)
          const connected = r.kind !== 'member';
          if (connected) setOpenReq({ n: Date.now(), path: r.path });
          setViewing({ ...r.person, way, inMyTree: connected });
          window.scrollTo({ top: 0 });
        }} />}

      {viewing && (
        <div style={{margin:'12px 20px 0', padding:'10px 14px', background:'#eef4ff', border:'1px solid #c9daf8', borderRadius:'12px', display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap', fontSize:'13px'}}>
          <span style={{flex:1, minWidth:0}}>👁 You are viewing <b>{viewing.display_name}</b>'s profile (view only){viewing.way && !viewing.inMyTree && <span style={{display:'block', fontSize:'11px', color:'#5a6b8a', marginTop:2, wordBreak:'break-word'}}>{viewing.way}</span>}</span>
          <button type="button" onClick={() => setViewing(null)} style={{padding:'8px 16px', borderRadius:'20px', border:'none', background:'#111', color:'white', fontWeight: 500, fontSize:'11px', cursor:'pointer'}}>← Back to my deck</button>
        </div>
      )}

      {!viewing && notes.length > 0 && <button type="button" className="waiting-jump" onClick={() => { const el = document.getElementById('waiting-card'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} style={{margin:'12px 20px 0', width:'calc(100% - 40px)', textAlign:'left', padding:'10px 14px', background:'#fff8e1', border:'1px solid #f1dc9a', borderRadius:12, fontSize:13, fontFamily:'inherit', cursor:'pointer'}}>🔔 <b>{notes.length}</b> {T.waitingN}</button>}

      {!viewing && tempLogin && (
        <div style={{margin:'12px 20px 0', padding:'10px 14px', background:'#fff8e1', border:'1px solid #f1dc9a', borderRadius:'12px', display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap', fontSize:'13px'}}>
          <span style={{flex:1, minWidth:200}}>🔑 You are using a <b>temporary login</b>. Please set your own username and password in Profile Edit.</span>
          <button onClick={onGoProfile} style={{padding:'8px 16px', borderRadius:'20px', border:'none', background:'#111', color:'white', fontWeight: 500, fontSize:'11px', cursor:'pointer'}}>Set now</button>
        </div>
      )}

      {(() => {
        const info = viewing ? viewInfo : selfInfo;
        const shownName = viewing ? viewing.display_name : (isPublic ? getName() : T.hidden);
        const nick = viewing ? viewing.nickname : (isPublic ? profileInfo.nickname : '');
        const photo = viewing ? ((viewInfo && viewInfo.photo_url) || viewing.photo_url) : photoUrl;
        const sub = viewing ? (viewInfo && viewInfo.uname ? `@${viewInfo.uname}` : (viewing.is_claimed ? T.member : T.added)) : (privacy.showUsername !== false ? `@${storedUser?.uname || 'user'}` : '');
        const place = info && info.location ? info.location : '';
        const pill = (v, label, bg) => (
          <span key={label} style={{background:bg, borderRadius:'999px', padding:'5px 14px', lineHeight:'20px', fontSize:'12px', fontWeight:600, whiteSpace:'nowrap'}}><b style={{fontSize:'14px'}}>{v}</b> <span style={{color:'#6b6358', letterSpacing:'.5px', fontSize:'10px'}}>{label}</span></span>
        );
        return (
          <section className="deck-hero" style={{margin:'12px 20px 0', background:'#fffefb', border:'1px solid #e9e2d6', borderRadius:'18px', overflow:'hidden', position:'relative'}}>
            <div className="hero-cover" style={{background:'#eadcc0', position:'relative', overflow:'hidden'}}>
              {coverOk && <img key={(viewing ? viewing.id : selfId) + coverVer} src={`${API_URL}/api/photos/${encodeURIComponent(viewing ? viewing.id : selfId)}/cover.jpg${coverVer ? `?v=${coverVer}` : ''}`} alt="" onError={() => setCoverOk(false)} style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover'}} />}
              {!viewing && (
                <label title={T.changeCover} aria-label={T.changeCover} style={{position:'absolute', right:'12px', top:'12px', width:'34px', height:'34px', borderRadius:'50%', background:'#fff', border:'1px solid #d8c5a3', color:'#1f1a14', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', boxShadow:'0 1px 4px rgba(0,0,0,.15)'}}>
                  <PenIcon size={16} />
                  <input type="file" accept="image/*" onChange={(e) => { changeCover(e.target.files && e.target.files[0]); e.target.value = ''; }} style={{display:'none'}} />
                </label>
              )}
              <div aria-hidden="true" style={{position:'absolute', left:0, right:0, bottom:0, height:'55%', background:'linear-gradient(to top, rgba(0,0,0,.65), rgba(0,0,0,0))', pointerEvents:'none'}} />
              <div className="hero-name" style={{position:'absolute', color:'#fff', textShadow:'0 1px 6px rgba(0,0,0,.6)', minWidth:0}}>
                <h1 style={{margin:0, fontWeight:700, fontSize:'28px', lineHeight:'32px', wordBreak:'break-word'}}>{shownName}{nick && <span style={{fontWeight:400, fontSize:'15px', opacity:.9}}> ({nick})</span>}</h1>
                <p style={{margin:'2px 0 0', fontSize:'13px', fontWeight:500, opacity:.95}}>{[sub, place].filter(Boolean).join('  ·  ')}</p>
              </div>
            </div>
            <div className="hero-strip" style={{position:'relative', display:'flex', flexWrap:'wrap', alignItems:'center', justifyContent:'space-between', gap:'8px 12px'}}>
              <div className="hero-avatar" style={{position:'absolute', zIndex:2, background:'#c9ad83', color:'white', borderRadius:'22px', border:'5px solid #fff', boxShadow:'0 2px 10px rgba(0,0,0,.25)', boxSizing:'border-box', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'42px', fontWeight:600, overflow:'hidden'}}>
                {photo
                  ? (viewing
                    ? <img src={photo} alt={shownName} style={{width:'100%', height:'100%', objectFit:'cover'}} />
                    : <img src={photo} alt="profile" style={{width:'100%', height:'100%', objectFit:'cover', objectPosition:`${pos.x}% ${pos.y}%`, transform:`scale(${pos.zoom/100})`}} onError={() => setPhotoUrl('')} />)
                  : (shownName || '?')[0].toUpperCase()}
              </div>
              {!viewing && (
                <label title={T.changePhoto} aria-label={T.changePhoto} className="hero-pen" style={{position:'absolute', zIndex:3, width:'34px', height:'34px', borderRadius:'50%', background:'#fff', border:'1px solid #d8c5a3', color:'#1f1a14', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', boxShadow:'0 1px 4px rgba(0,0,0,.15)'}}>
                  <PenIcon size={16} />
                  <input type="file" accept="image/*" onChange={(e) => { changePhoto(e.target.files && e.target.files[0]); e.target.value = ''; }} style={{display:'none'}} />
                </label>
              )}
              {photoBusy && <span role="status" style={{position:'absolute', left:'20px', top:'12px', background:'#fff8e1', border:'1px solid #f1dc9a', borderRadius:12, padding:'4px 10px', fontSize:11}}>{photoBusy}</span>}
              <div style={{display:'flex', flexWrap:'wrap', gap:'8px', alignItems:'center'}}>
                  {pill(pts ? fmtPoints(pts.points) : '–', T.points, '#fdebc4')}
                  {pill(pts ? pts.cards : '–', pts && pts.cards === 1 ? T.card : T.cards, '#fdebc4')}
                  {!viewing && pill(treeCount === null ? '–' : treeCount, T.family, '#f3ead8')}
                  {!viewing && pill(groups.filter((g) => !g.is_default).length + joined.length, T.groups, '#f3ead8')}
                  {!viewing && <button type="button" onClick={() => { setShowFind((v) => !v); setTimeout(() => { const el = document.getElementById('find-people'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50); }} style={{ padding: '4px 14px', lineHeight: '20px', borderRadius: 999, border: '1px dashed #c9b48a', background: showFind ? '#111' : '#fff', color: showFind ? '#fff' : '#1a1a1a', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>+ {T.findPeople}</button>}
              </div>
                <div role="group" aria-label={T.language} style={{display:'flex', background:'#f3ead8', borderRadius:'999px', padding:'3px', gap:'2px'}}>
                  {LANGS.map(([code, label]) => (
                    <button key={code} className="lang-btn" type="button" onClick={() => setLang(code)} aria-pressed={lang === code} style={{height:'34px', padding:'0 14px', borderRadius:'999px', border:'none', cursor:'pointer', background: lang === code ? '#1f1a14' : 'transparent', color: lang === code ? '#fff' : '#1f1a14', fontWeight:700, fontSize:'12px', fontFamily:'inherit'}}>{label}</button>
                  ))}
                </div>
            </div>
          </section>
        );
      })()}

      <div className="deck-grid">
        <div>
          <div className="card">
            <div style={{fontSize:'11px', fontWeight:600, color:'#888', letterSpacing:'1px', marginBottom:8}}>{T.about}{viewing ? ` ${viewing.display_name.split(' ')[0].toUpperCase()}` : ''}</div>
            {(() => {
              const me = !viewing;
              const info = me ? selfInfo : viewInfo;
              const sv = (field) => async (v) => { await saveSelf({ [field]: v }); };
              const visLabel = (v) => (String(v || '').toLowerCase() === 'private' ? T.priv : T.pub);
              return (
                <>
                  <EditableRow T={T} label={T.bio} canEdit={me} multiline value={info && info.bio} display={info && info.bio} onSave={sv('bio')} />
                  <div style={{textAlign:'left', background:'#faf7f2', borderRadius:'10px', padding:'10px 10px 2px', border:'1px solid #f0e9dc', marginTop:8}}>
                    {me && <div style={{display:'flex', justifyContent:'space-between', gap:8, marginBottom:8, fontSize:11}}><span style={{color:'#888', fontWeight:500}}>{T.userId}</span><span style={{fontWeight:500}}>{(storedUser?.id || 'self').slice(0, 22)}</span></div>}
                    <EditableRow T={T} label={T.name} canEdit={me} value={me ? getName() : ''} display={me ? (isPublic ? getName() : T.hidden) : viewing.display_name} onSave={async (v) => { if (!String(v).trim()) throw new Error('Name is needed'); await saveSelf({ display_name: String(v).trim() }); }} />
                    <EditableRow T={T} label={T.nick} canEdit={me} value={me ? profileInfo.nickname : ''} display={me ? profileInfo.nickname : (viewing.nickname || '')} onSave={sv('nickname')} />
                    <EditableRow T={T} label={T.gender} canEdit={me} value={info && info.gender} display={info && info.gender} options={[['Male', T.male], ['Female', T.female]]} onSave={sv('gender')} />
                    <EditableRow T={T} label={T.born} canEdit={me} type="date" value={info && dateOnlyStr(info.dob)} display={info && info.dob ? fmtDate(info.dob) : ''} onSave={async (v) => { await saveSelf({ dob: v || null }); }} />
                    <EditableRow T={T} label={T.location} canEdit={me} value={info && info.location} display={info && info.location} onSave={sv('location')} />
                    {me
                      ? <EditableRow T={T} label={T.visibility} canEdit value={profileInfo.visibility === 'private' ? 'Private' : 'Public'} display={visLabel(profileInfo.visibility)} options={[['Public', T.pub], ['Private', T.priv]]} onSave={sv('visibility')} />
                      : <EditableRow T={T} label={T.status} canEdit={false} display={viewInfo && !viewInfo.error ? (viewInfo.is_alive ? T.living : (viewInfo.dod ? `${T.passed} ${fmtDate(viewInfo.dod)}` : T.passed)) : ''} />}
                  </div>
                </>
              );
            })()}
            {viewing && viewInfo && viewInfo.error && <p style={{fontSize:'12px', color:'#b3261e', marginTop:10}}>{viewInfo.error}</p>}
            <p style={{fontSize:'10px', color:'#aaa', margin:'10px 0 0', lineHeight:'14px'}}>{T.publicNote}</p>
          </div>

          {!viewing && <div style={{marginTop:'12px'}}><GroupsCard groups={groups} homeId={storedUser?.id || storedUser?.uname} ownerId={storedUser?.id} onInvite={(m) => setGroupInvite({ person: m, mobile: '', result: null })} onChange={setGroups} onOpen={(m, gname) => setOpenReq({ path: [{ p: m, rel: gname }], n: Date.now() })} /></div>}
          {!viewing && <JoinedGroups groups={joined} onOpen={(m) => { setViewing({ ...m, way: '' }); window.scrollTo({ top: 0 }); }} />}
        </div>

        <div style={{minWidth:0}}>
          <div style={{marginBottom:'12px'}}><AdSlot kind="banner" /></div>
          {viewing ? (
            <>
            <div style={{background:'white', border:'1px solid #e9e2d6', borderRadius:'14px', overflow:'hidden', minHeight:'540px'}}>
              <div style={{background:'#efe8d3', borderBottom:'1px solid #e9e2d6', padding:'12px 16px', fontWeight: 600, fontSize:'13px'}}>{viewing.inMyTree ? `Your line to ${viewing.display_name}` : `${viewing.display_name.split(' ')[0]}'s Family Tree`}</div>
              {viewing.inMyTree
                ? <FamilyTree key={`mine${treeKey}`} userId={storedUser?.id || storedUser?.uname} onCount={setTreeCount} openReq={openReq} onViewProfile={(p, way) => { if (p.id !== viewing.id) { setViewing({ ...p, way, inMyTree: true }); window.scrollTo({ top: 0 }); } }} />
                : <FamilyTree key={viewing.id} userId={viewing.id} readOnly onViewProfile={(p, way) => { if (p.id !== viewing.id) { setViewing({ ...p, way }); window.scrollTo({ top: 0 }); } }} />}
            </div>
            </>
          ) : privacy.showFamilyTree!==false ? (
            <div style={{background:'white', border:'1px solid #e9e2d6', borderRadius:'14px', overflow:'hidden', minHeight:'540px'}}>
              <div style={{background:'#efe8d3', borderBottom:'1px solid #e9e2d6', padding:'12px 16px', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                <span style={{fontWeight: 600, fontSize:'13px'}}>{isPublic ? getName().split(' ')[0] : 'Hidden'}'s Family Tree {isPublic && profileInfo.nickname ? `(${profileInfo.nickname})` : ''}</span>
                <span style={{fontSize:'10px', background:'white', padding:'4px 10px', borderRadius:'20px', fontWeight: 500, border:'1px solid #e9e2d6'}}>{treeCount === null ? '–' : treeCount} Members • {profileInfo.visibility}</span>
              </div>
              <FamilyTree key={`own${treeKey}`} userId={storedUser?.id || storedUser?.uname} onCount={setTreeCount} openReq={openReq} onViewProfile={(p, way) => { setViewing({ ...p, way }); window.scrollTo({ top: 0 }); }} />
            </div>
          ) : <div className="card" style={{textAlign:'center', padding:'40px'}}><p style={{color:'#aaa', fontSize:'13px'}}>Family Tree is hidden</p></div>}
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:'12px', marginTop:'12px'}}>
            {[T.scrap].map((t) => (
              <div key={t} className="card" style={{minWidth:0}}>
                <div style={{fontSize:'11px', fontWeight:600, color:'#888', letterSpacing:'1px', marginBottom:6}}>{t}</div>
                <p style={{margin:0, fontSize:'12px', color:'#aaa'}}><i>({T.soon})</i></p>
              </div>
            ))}
          </div>
        </div>

        <div>
          {!viewing && <WaitingCard notes={notes} busyId={noteBusy} onAnswer={answerNote} groups={groups} err={noteErr} onOpen={(p) => { setViewing({ ...p, way: '' }); window.scrollTo({ top: 0 }); }} T={T} />}
          {!viewing && (treeCount === 0 || showFind) && <div style={{marginTop:'16px'}}><FindPeople T={T} selfId={selfId} /></div>}
          <div style={{marginTop:'16px'}}><MediaCard T={T} profileId={viewing ? viewing.id : selfId} mine={!viewing} /></div>
          {!viewing && <div style={{marginTop:'16px'}}><NewsCorner T={T} /></div>}
          <div style={{marginTop: viewing ? 0 : '16px'}}><AdSlot kind="square" /></div>
        </div>
      </div>

      <button onClick={()=>setShowChat(true)} aria-label={chatUnread ? `Chat, ${chatUnread} unread` : 'Chat'} style={{position:'fixed', bottom:'18px', right:'18px', width:'50px', height:'50px', background:'black', color:'white', borderRadius:'50%', border:'none', cursor:'pointer', zIndex:9999}}>
        💬
        {chatUnread > 0 && <span style={{position:'absolute', top:'-4px', right:'-4px', minWidth:'18px', height:'18px', padding:'0 5px', boxSizing:'border-box', borderRadius:'9px', background:'#d33', color:'white', fontSize:'10px', fontWeight:700, lineHeight:'18px', textAlign:'center'}}>{chatUnread > 99 ? '99+' : chatUnread}</span>}
      </button>
      {showChat && <ChatSystem self={storedUser} allProfiles={family} groups={groups} onUnread={setChatUnread} onClose={()=>setShowChat(false)} />}
    </div>
  );
}