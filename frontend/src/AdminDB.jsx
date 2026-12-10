import { useEffect, useState, useRef } from 'react';

const API_URL = import.meta.env.VITE_API_URL || "https://api.clandeck.com";

function FileTree({ node, level = 0 }) {
  const [open, setOpen] = useState(level < 2);
  const isFolder = node.type === 'folder';
  return (
    <div style={{ marginLeft: level * 16 }}>
      <div onClick={() => isFolder && setOpen(!open)} style={{ display:'flex', alignItems:'center', gap:6, padding:'5px 0', cursor:isFolder?'pointer':'default', fontFamily:'monospace', fontSize:'13px' }}>
        <span>{isFolder ? (open ? '📂' : '📁') : '📄'}</span>
        <span style={{ fontWeight: isFolder ? 700 : 400, color: isFolder ? '#111' : '#444' }}>{node.name}</span>
        {!isFolder && <span style={{ fontSize:'10px', color:'#999', marginLeft:8 }}>{node.size || ''}</span>}
      </div>
      {isFolder && open && node.children?.map((c,i) => <FileTree key={i} node={c} level={level+1} />)}
    </div>
  );
}

function buildLocalTree(files){
  const root = { name: 'Local Folder', type:'folder', children:[], rootPath:'', fullPath:'' };
  const map = {'': root};
  let firstPath = '';
  for(let f of files){
    if(!firstPath) firstPath = f.webkitRelativePath;
    const parts = f.webkitRelativePath.split('/');
    let curPath = '';
    for(let i=0;i<parts.length;i++){
      const part = parts[i];
      const isFile = i===parts.length-1;
      const parentPath = curPath;
      curPath = curPath ? curPath + '/' + part : part;
      if(!map[curPath]){
        const node = isFile ? { name: part, type:'file', size:`${(f.size/1024).toFixed(1)} KB` } : { name: part, type:'folder', children:[] };
        map[curPath] = node;
        map[parentPath].children.push(node);
      }
    }
  }
  const finalTree = root.children[0] || root;
  finalTree.rootPath = firstPath ? firstPath.split('/')[0] : 'Local';
  finalTree.fullPath = firstPath;
  return finalTree;
}

export default function AdminDB() {
  // The admin key lives ONLY in memory (React state). It is never saved in the code,
  // in localStorage, or in a VITE_ variable. You type it each time you open this page.
  const [adminKey, setAdminKey] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [data, setData] = useState(null);
  const [selected, setSelected] = useState('');
  const [err, setErr] = useState("");
  const [activeTab, setActiveTab] = useState('tables');
  const [fileStructure, setFileStructure] = useState(null);
  const [localFileStructure, setLocalFileStructure] = useState(null);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [users, setUsers] = useState(null);
  const [userId, setUserId] = useState('');
  const [userFind, setUserFind] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [copied, setCopied] = useState('');
  const [newPw, setNewPw] = useState(null);        // { id, password, days } shown once after a reset
  const [resetting, setResetting] = useState(false);
  // testimonials shown on the public Login page (added only after the person has agreed)
  const [tms, setTms] = useState(null);
  const [tmForm, setTmForm] = useState({ name: '', place: '', quote: '' });
  const [tmMsg, setTmMsg] = useState('');
  const tmCall = async (path, method, body) => {
    try {
      const r = await fetch(`${API_URL}${path}`, { method, headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      return await r.json();
    } catch { return { success: false, message: 'Could not reach the server' }; }
  };
  const loadTms = async () => { const j = await tmCall('/api/admin/testimonials', 'GET'); if (j.success) setTms(j.data); else setTmMsg(j.message || 'Could not load'); };
  const addTm = async () => {
    setTmMsg('');
    const j = await tmCall('/api/admin/testimonials', 'POST', tmForm);
    if (j.success) { setTmForm({ name: '', place: '', quote: '' }); setTmMsg('Added. It shows on the Login page within 10 minutes.'); loadTms(); } else setTmMsg(j.message || 'Could not add');
  };
  const flipTm = async (t) => { const j = await tmCall(`/api/admin/testimonials/${encodeURIComponent(t.id)}`, 'PUT', { shown: !t.shown }); if (j.success) loadTms(); else setTmMsg(j.message || 'Could not change'); };
  const delTm = async (t) => { if (!window.confirm(`Delete the testimonial from ${t.name}?`)) return; const j = await tmCall(`/api/admin/testimonials/${encodeURIComponent(t.id)}`, 'DELETE'); if (j.success) loadTms(); else setTmMsg(j.message || 'Could not delete'); };
  useEffect(() => { if (adminKey && activeTab === 'testimonials' && !tms) loadTms(); }, [activeTab, adminKey]); // eslint-disable-line
  const folderInputRef = useRef(null);

  // Remove any old key that earlier versions of this page saved in the browser
  useEffect(() => { try { localStorage.removeItem('admin_key'); } catch {} }, []);

  const adminFetch = (path, key = adminKey, base = API_URL) =>
    fetch(`${base}${path}`, { headers: { 'x-admin-key': key } });

  const lock = (message = '') => {
    setAdminKey('');
    setKeyInput('');
    setData(null);
    setSelected('');
    setFileStructure(null);
    setLocalFileStructure(null);
    setUsers(null); setUserId(''); setShowPw(false); setNewPw(null);
    setErr(message);
  };

  const handleUnlock = async () => {
    const key = keyInput.trim();
    if (!key) { setErr('Please type the admin key'); return; }
    setUnlocking(true);
    setErr('');
    try {
      const r = await adminFetch('/api/admin/all-tables', key);
      if (r.status === 401) throw new Error('Wrong admin key');
      const text = await r.text();
      let d;
      try { d = JSON.parse(text); } catch { throw new Error(text.slice(0, 200)); }

      let normalized = d;
      if (d.tables && Array.isArray(d.tables)) {
        const obj = {};
        d.tables.forEach(t => { const name = t.name || t; obj[name] = { totalCount: t.count || 0, columns: t.columns || [], columnsDetail: [], rows: [] }; });
        normalized = obj;
      }
      if (normalized.success && normalized.tables) normalized = normalized.tables;
      const keys = Object.keys(normalized).filter(k => k !== 'success');
      if (keys.length === 0) throw new Error('No tables found');

      setData(normalized);
      setSelected(keys[0]);
      setAdminKey(key);
      setKeyInput('');
    } catch (e) {
      setErr(e.message);
    }
    setUnlocking(false);
  };

  const loadFileStructure = async () => {
    setLoadingFiles(true);
    try {
      const res = await adminFetch('/api/admin/file-structure');
      if (res.status === 401) { lock('Wrong or expired admin key'); return; }
      const json = await res.json();
      setFileStructure(json);
    } catch (e) {
      setFileStructure({ name: 'Could not load file structure', type: 'folder', rootPath: 'Error: ' + e.message, children: [] });
    }
    setLoadingFiles(false);
  };

  const loadLocalFileStructure = async () => {
    setLoadingFiles(true);
    try {
      let res = null;
      try { res = await adminFetch('/api/admin/local-file-structure', adminKey, 'http://localhost:3000'); } catch {}
      if (!res || !res.ok) {
        res = await adminFetch('/api/admin/local-file-structure');
      }
      if (res.status === 401) { lock('Wrong or expired admin key'); return; }
      const json = await res.json();
      setLocalFileStructure(json);
    } catch (e) {
      setLocalFileStructure({ name: 'No local API - Pick folder below', type:'folder', children:[], rootPath: 'Not connected', needPicker:true });
    }
    setLoadingFiles(false);
  };

  const loadUsers = async () => {
    try {
      const res = await adminFetch('/api/admin/users');
      if (res.status === 401) { lock('Wrong or expired admin key'); return; }
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Could not load users');
      setUsers(json.data);
      if (json.data.length && !userId) setUserId(json.data[0].id);
    } catch (e) { setUsers([]); setErr('Could not load users: ' + e.message); }
  };
  const resetPassword = async (u) => {
    if (!window.confirm(`Set a NEW temporary password for ${u.name || u.uname}? Their old password will stop working.`)) return;
    setResetting(true); setErr('');
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${encodeURIComponent(u.id)}/reset-password`, { method: 'POST', headers: { 'x-admin-key': adminKey } });
      if (res.status === 401) { lock('Wrong or expired admin key'); return; }
      const j = await res.json();
      if (!j.success) throw new Error(j.message || 'Could not reset');
      setNewPw({ id: u.id, password: j.password, days: j.valid_days });
      await loadUsers();
    } catch (e) { setErr('Could not set a new password: ' + e.message); }
    setResetting(false);
  };
  const copyText = async (label, text) => { try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 1500); } catch { /* clipboard blocked */ } };

  const handleLocalFolderPick = (e) => {
    const files = e.target.files;
    if(!files || files.length===0) return;
    const tree = buildLocalTree(files);
    tree.name = tree.name + ' (Local Picked)';
    setLocalFileStructure(tree);
  };

  useEffect(() => { if (adminKey && activeTab === 'users' && !users) loadUsers(); }, [activeTab, adminKey]); // eslint-disable-line
  useEffect(() => { setShowPw(false); setNewPw(null); }, [userId, activeTab]);
  useEffect(() => { if (adminKey && activeTab === 'files' && !fileStructure) loadFileStructure(); }, [activeTab, adminKey]);
  useEffect(() => { if (adminKey && activeTab === 'local' && !localFileStructure) loadLocalFileStructure(); }, [activeTab, adminKey]);

  // ===== LOCKED SCREEN: asks for the admin key =====
  if (!adminKey) {
    return (
      <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#f8fafc', padding:20 }}>
        <div style={{ background:'white', border:'1px solid #e5e7eb', borderRadius:12, padding:24, width:'100%', maxWidth:360 }}>
          <h2 style={{ fontSize:20, fontWeight:800, marginBottom:6 }}>🔒 Admin Panel</h2>
          <p style={{ fontSize:13, color:'#6b7280', marginBottom:16 }}>Type the admin key to continue.</p>
          <input
            type="password"
            value={keyInput}
            onChange={e => setKeyInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleUnlock(); }}
            placeholder="Admin key"
            autoComplete="off"
            style={{ width:'100%', padding:'10px 12px', borderRadius:8, border:'1px solid #d1d5db', fontSize:15, boxSizing:'border-box' }}
          />
          {err && <div style={{ color:'#dc2626', fontSize:13, marginTop:10 }}>{err}</div>}
          <button
            onClick={handleUnlock}
            disabled={unlocking}
            style={{ marginTop:14, width:'100%', background:'#111', color:'white', border:'none', padding:'10px 14px', borderRadius:8, fontWeight:700, cursor:'pointer' }}
          >
            {unlocking ? 'Checking...' : 'Unlock'}
          </button>
          <button
            onClick={() => (window.location.href = '/')}
            style={{ marginTop:8, width:'100%', background:'white', border:'1px solid #ccc', padding:'8px 14px', borderRadius:8, cursor:'pointer', fontSize:13 }}
          >
            ← Back to Home
          </button>
        </div>
      </div>
    );
  }

  if (!data) return <div style={{padding:20}}>Loading...</div>;

  const tables = Object.keys(data);
  const current = data[selected];

  const btnStyle = (isActive) => ({
    textAlign:'left', padding:'10px 12px', borderRadius:'8px', border:'1px solid', borderColor:isActive?'#111':'#e5e7eb',
    background:isActive?'#111':'white', color:isActive?'white':'#111', fontWeight:700, fontSize:'12px', cursor:'pointer'
  });

  return (
    <div style={{display:'flex', minHeight:'100vh', background:'#f8fafc'}}>
      <div style={{width:'210px', background:'white', borderRight:'1px solid #e5e7eb', padding:'20px 12px', position:'sticky', top:0, height:'100vh', overflowY:'auto'}}>
        <h3 style={{fontSize:'14px', fontWeight:800, marginBottom:16}}>Admin Panel</h3>
        <div style={{display:'flex', flexDirection:'column', gap:8}}>
          <button onClick={()=>setActiveTab('tables')} style={btnStyle(activeTab==='tables')}>📊 Table Details</button>
          <button onClick={()=>setActiveTab('users')} style={btnStyle(activeTab==='users')}>👤 User Details</button>
          <button onClick={()=>setActiveTab('testimonials')} style={btnStyle(activeTab==='testimonials')}>⭐ Testimonials</button>
          <button onClick={()=>setActiveTab('files')} style={btnStyle(activeTab==='files')}>📁 File Structure</button>
          <button onClick={()=>{setActiveTab('local'); if(!localFileStructure) loadLocalFileStructure();}} style={btnStyle(activeTab==='local')}>💻 Local File Structure</button>
        </div>
        <div style={{marginTop:16, fontSize:'10px', color:'#999'}}>Deployed vs Local</div>
        <button onClick={()=>lock()} style={{marginTop:20, width:'100%', background:'white', border:'1px solid #ccc', padding:'6px 14px', borderRadius:'20px', cursor:'pointer', fontSize:'12px'}}>🔒 Lock</button>
        <button onClick={()=>window.location.href='/'} style={{marginTop:8, width:'100%', background:'white', border:'1px solid #ccc', padding:'6px 14px', borderRadius:'20px', cursor:'pointer', fontSize:'12px'}}>← Back to Home</button>
      </div>

      <div style={{flex:1, padding:'20px', overflow:'auto'}}>
        <div style={{maxWidth:'1100px', margin:'0 auto'}}>
          
          {activeTab==='testimonials' && (
            <>
              <h1 style={{fontSize:'28px', fontWeight:'bold', marginBottom:'6px'}}>⭐ Testimonials</h1>
              <p style={{fontSize:13, color:'#6b7280', marginBottom:16}}>These appear on the Login page. Add one only after the person has agreed to it being shown with their name.</p>
              <div style={{background:'white', border:'1px solid #e5e7eb', borderRadius:10, padding:16, marginBottom:16, display:'grid', gap:10, maxWidth:640}}>
                <input value={tmForm.name} maxLength={80} onChange={e=>setTmForm({...tmForm, name:e.target.value})} placeholder="Name, e.g. Mini Thomas" style={{padding:'10px 12px', borderRadius:8, border:'1px solid #d1d5db', fontSize:15}} />
                <input value={tmForm.place} maxLength={80} onChange={e=>setTmForm({...tmForm, place:e.target.value})} placeholder="Place, e.g. Aluva, Kerala (optional)" style={{padding:'10px 12px', borderRadius:8, border:'1px solid #d1d5db', fontSize:15}} />
                <textarea value={tmForm.quote} maxLength={400} rows={3} onChange={e=>setTmForm({...tmForm, quote:e.target.value})} placeholder="What they said (up to 400 letters)" style={{padding:'10px 12px', borderRadius:8, border:'1px solid #d1d5db', fontSize:15, resize:'vertical'}} />
                <div style={{display:'flex', gap:10, alignItems:'center'}}>
                  <button onClick={addTm} style={{background:'#111', color:'white', border:'none', padding:'10px 18px', borderRadius:8, fontWeight:700, cursor:'pointer'}}>Add testimonial</button>
                  <span style={{fontSize:12, color:'#6b7280'}}>{tmForm.quote.length}/400</span>
                </div>
                {tmMsg && <div style={{fontSize:13, color: /Added/.test(tmMsg) ? '#15803d' : '#dc2626'}}>{tmMsg}</div>}
              </div>
              {tms === null && <div>Loading…</div>}
              {tms && !tms.length && <div style={{color:'#6b7280', fontSize:14}}>None yet. The testimonials section stays hidden on the Login page until you add one.</div>}
              <div style={{display:'grid', gap:10, maxWidth:640}}>
                {(tms || []).map(t => (
                  <div key={t.id} style={{background:'white', border:'1px solid #e5e7eb', borderRadius:10, padding:14, opacity: t.shown ? 1 : 0.55}}>
                    <div style={{fontSize:15, fontStyle:'italic'}}>“{t.quote}”</div>
                    <div style={{fontSize:13, color:'#6b7280', marginTop:6}}>{t.name}{t.place ? `, ${t.place}` : ''} {t.shown ? '' : '· hidden'}</div>
                    <div style={{display:'flex', gap:8, marginTop:10}}>
                      <button onClick={()=>flipTm(t)} style={{background:'white', border:'1px solid #ccc', padding:'6px 14px', borderRadius:20, cursor:'pointer', fontSize:12}}>{t.shown ? 'Hide' : 'Show'}</button>
                      <button onClick={()=>delTm(t)} style={{background:'white', border:'1px solid #fca5a5', color:'#b91c1c', padding:'6px 14px', borderRadius:20, cursor:'pointer', fontSize:12}}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab==='tables' && (
            <>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px'}}>
                <h1 style={{fontSize:'28px', fontWeight:'bold'}}>ClanDeck - Tables ({tables.length})</h1>
              </div>
              <div style={{background:'white', padding:'16px', borderRadius:'10px', border:'1px solid #e5e7eb', marginBottom:'20px', display:'flex', gap:'12px', alignItems:'center'}}>
                <label style={{fontWeight:'600'}}>Select Table:</label>
                <select value={selected} onChange={e=>setSelected(e.target.value)} style={{padding:'8px 12px', borderRadius:'8px', border:'1px solid #d1d5db', minWidth:'300px', fontSize:'16px'}}>
                  {tables.map(t => <option key={t} value={t}>{t}  ({data[t]?.totalCount ?? 0} rows)</option>)}
                </select>
              </div>
              {current && (
                <>
                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'12px', marginBottom:'20px'}}>
                    <div style={{background:'white', padding:'16px', borderRadius:'10px', border:'1px solid #e5e7eb'}}><div style={{fontSize:'12px', color:'#6b7280'}}>TABLE NAME</div><div style={{fontSize:'20px', fontWeight:'bold'}}>{selected}</div></div>
                    <div style={{background:'white', padding:'16px', borderRadius:'10px', border:'1px solid #e5e7eb'}}><div style={{fontSize:'12px', color:'#6b7280'}}>NO. OF FIELDS</div><div style={{fontSize:'20px', fontWeight:'bold'}}>{current.columnsDetail?.length || current.columns?.length || 0}</div></div>
                    <div style={{background:'white', padding:'16px', borderRadius:'10px', border:'1px solid #e5e7eb'}}><div style={{fontSize:'12px', color:'#6b7280'}}>NO. OF DATAS (ROWS)</div><div style={{fontSize:'20px', fontWeight:'bold', color:'#2563eb'}}>{current.totalCount}</div></div>
                  </div>
                  <div style={{background:'white', borderRadius:'10px', border:'1px solid #e5e7eb', overflow:'hidden'}}>
                    <div style={{padding:'14px 16px', fontWeight:'bold', background:'#f1f5f9', borderBottom:'1px solid #e5e7eb'}}>Field Details - Columns View</div>
                    <table style={{width:'100%', borderCollapse:'collapse', textAlign:'left'}}>
                      <thead><tr style={{background:'#f8fafc'}}><th style={{padding:'12px', borderBottom:'1px solid #e5e7eb'}}>#</th><th style={{padding:'12px', borderBottom:'1px solid #e5e7eb'}}>Field Name</th><th style={{padding:'12px', borderBottom:'1px solid #e5e7eb'}}>Field Type</th><th style={{padding:'12px', borderBottom:'1px solid #e5e7eb'}}>No. of Datas</th><th style={{padding:'12px', borderBottom:'1px solid #e5e7eb'}}>Null / Key</th></tr></thead>
                      <tbody>{(current.columnsDetail || []).map((col, i) => <tr key={col.Field} style={{borderBottom:'1px solid #f1f5f9'}}><td style={{padding:'12px'}}>{i+1}</td><td style={{padding:'12px', fontFamily:'monospace', fontWeight:'600'}}>{col.Field}</td><td style={{padding:'12px'}}><span style={{background:'#dbeafe', color:'#1e40af', padding:'3px 8px', borderRadius:'12px', fontSize:'12px'}}>{col.Type}</span></td><td style={{padding:'12px', fontWeight:'500'}}>{current.totalCount}</td><td style={{padding:'12px', color:'#6b7280'}}>{col.Null === 'YES' ? 'NULL' : 'NOT NULL'} {col.Key ? `| ${col.Key}` : ''}</td></tr>)}</tbody>
                    </table>
                  </div>
                  {current.rows && current.rows.length > 0 && (
                    <div style={{marginTop:'20px', background:'white', borderRadius:'10px', border:'1px solid #e5e7eb', overflow:'hidden'}}>
                      <div style={{padding:'14px 16px', fontWeight:'bold', background:'#f1f5f9', borderBottom:'1px solid #e5e7eb'}}>Data Preview (First {current.rows.length} rows)</div>
                      <div style={{overflowX:'auto'}}><table style={{width:'100%', borderCollapse:'collapse', textAlign:'left', fontSize:'13px'}}><thead><tr style={{background:'#f8fafc'}}>{current.columns.map(c => <th key={c} style={{padding:'10px', borderBottom:'1px solid #e5e7eb', whiteSpace:'nowrap'}}>{c}</th>)}</tr></thead><tbody>{current.rows.slice(0,10).map((row, ri) => <tr key={ri}>{current.columns.map(c => <td key={c} style={{padding:'10px', borderBottom:'1px solid #f1f5f9', maxWidth:'150px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{String(row[c] ?? '')}</td>)}</tr>)}</tbody></table></div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {activeTab==='users' && (() => {
            const list = users || [];
            const q = userFind.trim().toLowerCase();
            const shown = q ? list.filter((u) => `${u.name} ${u.uname} ${u.email} ${u.mobile} ${u.id}`.toLowerCase().includes(q)) : list;
            const u = list.find((x) => x.id === userId) || null;
            const row = (label, value, mono) => (
              <div style={{display:'flex', padding:'12px 16px', borderBottom:'1px solid #f1f5f9', gap:12}}>
                <div style={{width:150, color:'#6b7280', fontSize:'12px', fontWeight:700, textTransform:'uppercase', letterSpacing:'.5px', paddingTop:2}}>{label}</div>
                <div style={{flex:1, fontFamily: mono ? 'monospace' : 'inherit', fontSize:'14px', wordBreak:'break-all'}}>{value || <span style={{color:'#aaa'}}>–</span>}</div>
              </div>
            );
            const smallBtn = {border:'1px solid #d1d5db', background:'white', borderRadius:'8px', padding:'4px 10px', fontSize:'12px', cursor:'pointer', marginLeft:8};
            return (
              <>
                <h1 style={{fontSize:'28px', fontWeight:'bold', marginBottom:'20px'}}>User Details {users ? `(${list.length})` : ''}</h1>
                <div style={{background:'white', padding:'16px', borderRadius:'10px', border:'1px solid #e5e7eb', marginBottom:'20px', display:'flex', gap:'12px', alignItems:'center', flexWrap:'wrap'}}>
                  <label style={{fontWeight:'600'}}>Select User:</label>
                  <input value={userFind} onChange={(e)=>setUserFind(e.target.value)} placeholder="Search name, username, email, mobile" style={{padding:'8px 12px', borderRadius:'8px', border:'1px solid #d1d5db', minWidth:'240px', fontSize:'14px'}} />
                  <select value={userId} onChange={(e)=>setUserId(e.target.value)} style={{padding:'8px 12px', borderRadius:'8px', border:'1px solid #d1d5db', minWidth:'300px', fontSize:'16px'}}>
                    {shown.map((x) => <option key={x.id} value={x.id}>{x.name || '(no name)'} — {x.uname || x.id}</option>)}
                  </select>
                </div>
                {!users && <p style={{color:'#6b7280'}}>Loading users…</p>}
                {users && !u && <p style={{color:'#6b7280'}}>No user selected.</p>}
                {u && (
                  <div style={{background:'white', borderRadius:'10px', border:'1px solid #e5e7eb', overflow:'hidden'}}>
                    <div style={{padding:'14px 16px', fontWeight:'bold', background:'#f1f5f9', borderBottom:'1px solid #e5e7eb'}}>Login details</div>
                    {row('Name', u.name)}
                    {row('Username', <>{u.uname}{u.uname && <button type="button" onClick={()=>copyText('user', u.uname)} style={smallBtn}>{copied==='user' ? 'Copied' : 'Copy'}</button>}</>, true)}
                    {row('Password',
                      u.password_kind === 'plain'
                        ? <>{showPw ? u.password : '•'.repeat(Math.min(Math.max(u.password.length, 6), 20))}
                            <button type="button" onClick={()=>setShowPw((v)=>!v)} style={smallBtn}>{showPw ? 'Hide' : 'Show'}</button>
                            <button type="button" onClick={()=>copyText('pw', u.password)} style={smallBtn}>{copied==='pw' ? 'Copied' : 'Copy'}</button></>
                        : u.password_kind === 'hashed'
                          ? <span style={{color:'#92400e'}}>Saved securely (hashed). It cannot be shown, only replaced.
                              <button type="button" disabled={resetting} onClick={()=>resetPassword(u)} style={{...smallBtn, color:'#111'}}>{resetting ? 'Please wait…' : 'Set new password'}</button></span>
                          : <span style={{color:'#b91c1c'}}>No password set</span>,
                      u.password_kind === 'plain')}
                    {newPw && newPw.id === u.id && row('New password', <><b style={{fontFamily:'monospace', fontSize:'16px'}}>{newPw.password}</b><button type="button" onClick={()=>copyText('new', newPw.password)} style={smallBtn}>{copied==='new' ? 'Copied' : 'Copy'}</button><div style={{fontSize:'12px', color:'#92400e', marginTop:4}}>Shown only now. Give it to the person: it works for {newPw.days} days, and they choose their own at login.</div></>, true)}
                    {row('Password type', u.password_kind === 'plain' ? 'Plain text (old account)' : u.password_kind === 'hashed' ? 'Hashed' : 'None')}
                    {row('Temporary login', u.is_temp ? 'Yes' : 'No')}
                    {row('Status', u.status)}
                    {row('Email', u.email)}
                    {row('Mobile', u.mobile)}
                    {row('User ID', u.id, true)}
                    {row('Created', u.created_at ? String(u.created_at).replace('T',' ').slice(0,19) : '')}
                  </div>
                )}
              </>
            );
          })()}

          {activeTab==='files' && (
            <>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'8px'}}>
                <h1 style={{fontSize:'28px', fontWeight:'bold'}}>File Structure (Deployed - Railway)</h1>
                <button onClick={loadFileStructure} style={{background:'white', border:'1px solid #ccc', padding:'6px 14px', borderRadius:'20px', cursor:'pointer', fontSize:'12px'}}>{loadingFiles ? 'Loading...' : '🔄 Refresh Live'}</button>
              </div>
              <div style={{marginBottom:'16px', background:'#f1f5f9', border:'1px solid #e5e7eb', borderRadius:'8px', padding:'10px 14px', display:'flex', alignItems:'center', gap:8}}>
                <span style={{fontSize:'12px', fontWeight:700, color:'#6b7280'}}>📍 Path:</span>
                <span style={{fontFamily:'monospace', fontSize:'12px', color:'#111', fontWeight:600}}>{fileStructure?.rootPath || fileStructure?.name || '/app (Deployed)'}</span>
              </div>
              <div style={{background:'white', borderRadius:'10px', border:'1px solid #e5e7eb', padding:'16px', minHeight:'60vh'}}>
                {fileStructure ? <FileTree node={fileStructure} /> : <div>Loading files...</div>}
              </div>
            </>
          )}

          {activeTab==='local' && (
            <>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap'}}>
                <h1 style={{fontSize:'28px', fontWeight:'bold'}}>Local File Structure (Laptop)</h1>
                <div style={{display:'flex', gap:8}}>
                  <button onClick={loadLocalFileStructure} style={{background:'white', border:'1px solid #ccc', padding:'6px 14px', borderRadius:'20px', cursor:'pointer', fontSize:'12px'}}>{loadingFiles ? 'Loading...' : '🔄 Refresh from API'}</button>
                  <button onClick={()=>folderInputRef.current?.click()} style={{background:'#111', color:'white', border:'1px solid #111', padding:'6px 14px', borderRadius:'20px', cursor:'pointer', fontSize:'12px'}}>📂 Choose Local Folder</button>
                </div>
              </div>

              {/* PATH JUST BELOW TITLE - REQUIRED */}
              <div style={{marginTop:'10px', marginBottom:'16px', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:'8px', padding:'10px 14px', display:'flex', alignItems:'center', gap:8, flexWrap:'wrap'}}>
                <span style={{fontSize:'12px', fontWeight:800, color:'#92400e', whiteSpace:'nowrap'}}>📍 Path:</span>
                <span style={{fontFamily:'monospace', fontSize:'13px', color:'#111', fontWeight:700, wordBreak:'break-all'}}>
                  {localFileStructure?.rootPath || localFileStructure?.fullPath || localFileStructure?.name || 'Not loaded - Click Choose Local Folder or Refresh from API'}
                </span>
                <button onClick={()=>{const p=localFileStructure?.rootPath||localFileStructure?.fullPath||''; if(p) navigator.clipboard.writeText(p)}} style={{marginLeft:'auto', fontSize:'10px', background:'white', border:'1px solid #fcd34d', borderRadius:'6px', padding:'4px 8px', cursor:'pointer'}}>Copy</button>
              </div>

              <input ref={folderInputRef} type="file" webkitdirectory="true" directory="" multiple style={{display:'none'}} onChange={handleLocalFolderPick} />
              <div style={{background:'white', borderRadius:'10px', border:'1px solid #e5e7eb', padding:'16px', minHeight:'60vh'}}>
                {localFileStructure ? <FileTree node={localFileStructure} /> : <div>Click "Choose Local Folder" to pick your clandeck-project folder from laptop, or Refresh from API if running locally.</div>}
              </div>
              <div style={{marginTop:12, fontSize:'11px', color:'#888'}}>Local picker works 100% offline in browser. API method works when you run <code>node server.js</code> on localhost:3000</div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
