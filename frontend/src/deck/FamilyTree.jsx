import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { API_URL, initialOf, navBtn, photoOf } from './shared.jsx';
import { InviteModal } from './Groups.jsx';

// ================= FAMILY TREE (tree view + line view) =================
// ---- sizes: smaller on phones. IMG = photo size, CW/CH = space one person takes (photo + name + relation) ----
const DIMS = {
  desk: { IMG: 60, CW: 96, CH: 118, GAP: 24, COUPLE: 24, ROW: 190, PAD: 30, BUS: 26, TW: 128, TH: 48, EW: 84, TIMG: 34, TRAIL_H: 116 },
  mob:  { IMG: 44, CW: 72, CH: 96,  GAP: 16, COUPLE: 16, ROW: 154, PAD: 14, BUS: 22, TW: 104, TH: 42, EW: 54, TIMG: 28, TRAIL_H: 100 },
};
const LINE = '#b89a6a';
const LINE_W = 2;

function useDims() {
  const get = () => (typeof window !== 'undefined' && window.innerWidth < 650 ? DIMS.mob : DIMS.desk);
  const [d, setD] = useState(get);
  useEffect(() => {
    const f = () => setD(get());
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return d;
}

// how is person `id` directly related to the owner of this family? (null when not at all)
function relationIn(fam, id) {
  if (!fam || !id) return null;
  if (fam.father && fam.father.id === id) return 'Father';
  if (fam.mother && fam.mother.id === id) return 'Mother';
  if ((fam.siblings || []).some((x) => x.id === id)) return 'Sibling';
  if ((fam.spouses || []).some((x) => x.id === id)) return 'Spouse';
  if ((fam.children || []).some((x) => x.id === id)) return 'Child';
  return null;
}

/**
 * Works out where every person goes and which lines join them. Lines start and end at the PHOTOS.
 *
 *            (Father)──(Mother)
 *                  │
 *        ┌─────────┴─────────┐
 *   (Sibling)   ( ME )──(Spouse 1)   (Spouse 2)
 *                  └────┬────┘
 *                   (Child) (Child)       <- centred under ME + that spouse
 */
function buildLayout(me, fam, D) {
  const { IMG, CW, CH, GAP, COUPLE, ROW, PAD, BUS } = D;
  const father = fam.father || null;
  const mother = fam.mother || null;
  const siblings = fam.siblings || [];
  const spouses = fam.spouses || [];
  const children = fam.children || [];
  const hasParents = !!(father || mother);

  const nodes = [];
  const lines = [];
  const dots = [];
  const L = (x1, y1, x2, y2) => lines.push(`M${x1} ${y1} L${x2} ${y2}`);
  const imgL = (x) => x + (CW - IMG) / 2;
  const imgR = (x) => x + (CW + IMG) / 2;

  const y1 = hasParents ? ROW : 0;      // middle row (me, siblings, spouses)
  const y0 = 0;                         // parents row
  const y2 = y1 + ROW;                  // children row

  // ---- middle row: siblings (left) · me · spouses (right) ----
  let x = 0;
  const mid = [];
  siblings.forEach((s, i) => {
    mid.push({ p: s, x, rel: 'Sibling' });
    x += CW + GAP;
  });
  const meX = x;
  mid.push({ p: me, x: meX, rel: 'Self', center: true });
  x += CW;
  const spouseNodes = [];
  spouses.forEach((s, i) => {
    x += i === 0 ? COUPLE : GAP;
    const n = { p: s, x, rel: 'Spouse' };
    mid.push(n); spouseNodes.push(n);
    x += CW;
  });
  const meCx = meX + CW / 2;
  const midY = y1 + IMG / 2;

  // ---- marriage lines ----
  const anchors = [];   // where each spouse's children hang from
  spouseNodes.forEach((n, i) => {
    const spCx = n.x + CW / 2;
    if (i === 0) {
      L(imgR(meX), midY, imgL(n.x), midY);
      anchors.push({ x: (meCx + spCx) / 2, y: midY });
    } else {
      const depth = y1 + CH + 8 * i;                   // runs underneath the names
      lines.push(`M${meCx} ${y1 + IMG} L${meCx} ${depth} L${spCx} ${depth} L${spCx} ${y1 + IMG}`);
      anchors.push({ x: (meCx + spCx) / 2, y: depth });
      dots.push({ x: meCx, y: y1 + IMG });
    }
  });

  // ---- parents ----
  const sibCxs = mid.filter((m) => m.rel !== 'Spouse').map((m) => m.x + CW / 2);
  let parentsMinX = Infinity, parentsMaxX = -Infinity;
  if (hasParents) {
    const pCx = (Math.min(...sibCxs) + Math.max(...sibCxs)) / 2;
    const both = father && mother;
    const pw = both ? CW * 2 + COUPLE : CW;
    const px = pCx - pw / 2;
    parentsMinX = px; parentsMaxX = px + pw;
    let dropY;
    if (both) {
      const mx = px + CW + COUPLE;
      nodes.push({ p: father, x: px, y: y0, rel: 'Father' });
      nodes.push({ p: mother, x: mx, y: y0, rel: 'Mother' });
      L(imgR(px), y0 + IMG / 2, imgL(mx), y0 + IMG / 2);
      dropY = y0 + IMG / 2;
    } else {
      nodes.push({ p: father || mother, x: px, y: y0, rel: father ? 'Father' : 'Mother' });
      dropY = y0 + IMG;
    }
    const bus = y1 - BUS;
    L(pCx, dropY, pCx, bus);
    const bl = Math.min(...sibCxs, pCx), br = Math.max(...sibCxs, pCx);
    if (br > bl) L(bl, bus, br, bus);
    sibCxs.forEach((cx) => L(cx, bus, cx, y1));
  }

  mid.forEach((m) => nodes.push({ ...m, y: y1 }));

  // ---- children, grouped by the spouse they belong to ----
  const groups = spouses.map((s, i) => ({ anchor: anchors[i], kids: [] }));
  const loose = [];
  children.forEach((c) => {
    const gi = spouses.findIndex((s) => s.spouse_group != null && String(s.spouse_group) === String(c.spouse_group));
    if (gi >= 0) groups[gi].kids.push(c); else loose.push(c);
  });
  if (loose.length) {
    if (groups.length === 1) groups[0].kids.push(...loose);
    else groups.push({ anchor: { x: meCx, y: y1 + IMG }, kids: loose });
  }
  const active = groups.filter((g) => g.kids.length).sort((a, b) => a.anchor.x - b.anchor.x);
  let prevRight = -Infinity, childMin = Infinity, childMax = -Infinity;
  const prevSpans = [];
  active.forEach((g) => {
    const w = g.kids.length * CW + (g.kids.length - 1) * GAP;
    let left = g.anchor.x - w / 2;
    if (left < prevRight + GAP * 2) left = prevRight + GAP * 2;   // never overlap the neighbouring family
    prevRight = left + w;
    childMin = Math.min(childMin, left); childMax = Math.max(childMax, left + w);
    const cxs = g.kids.map((k, i) => {
      const kx = left + i * (CW + GAP);
      nodes.push({ p: k, x: kx, y: y2, rel: 'Child' });
      return kx + CW / 2;
    });
    // if this family's line would drop straight onto another family's children, run it one level higher
    const clash = prevSpans.some((sp) => g.anchor.x >= sp.a - 4 && g.anchor.x <= sp.b + 4);
    const bus = y2 - BUS - (clash ? 14 : 0);
    L(g.anchor.x, g.anchor.y, g.anchor.x, bus);
    const bl = Math.min(...cxs, g.anchor.x), br = Math.max(...cxs, g.anchor.x);
    if (br > bl) L(bl, bus, br, bus);
    cxs.forEach((cx) => L(cx, bus, cx, y2));
    prevSpans.push({ a: cxs[0], b: cxs[cxs.length - 1] });
  });

  // ---- make the selected person the exact horizontal middle of the canvas ----
  const minX0 = Math.min(0, parentsMinX, childMin);
  const maxX0 = Math.max(x, parentsMaxX, childMax);
  const span = Math.max(meCx - minX0, maxX0 - meCx);
  const minX = meCx - span, maxX = meCx + span;
  const dx = PAD - minX;
  const dy = PAD;
  const shiftPath = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, a, b) => `${+a + dx} ${+b + dy}`);
  const bottom = (active.length ? y2 : y1) + CH;
  return {
    nodes: nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })),
    paths: lines.map(shiftPath),
    dots: dots.map((d) => ({ x: d.x + dx, y: d.y + dy })),
    width: maxX - minX + PAD * 2,
    height: bottom + PAD * 2,
    meCx: meCx + dx,
  };
}

// one person in the tree: just the photo, name and relation (no box). Photo zooms up while the mouse is on it.
function Person({ node, D, isLogin, onPick, onView }) {
  const { p, rel, center } = node;
  const [imgOk, setImgOk] = useState(true);
  const [hover, setHover] = useState(false);
  const src = photoOf(p);
  const label = rel === 'Self' ? (isLogin ? 'You' : 'Selected') : rel + (isLogin ? ' • You' : '');
  return (
    <button
      type="button"
      onClick={() => { if (!center) onPick(p, rel); else if (onView && !isLogin) onView(p); }}
      title={center ? (onView && !isLogin ? `View ${p.display_name}'s profile` : p.display_name) : `Open ${p.display_name}'s family`}
      style={{
        position: 'absolute', left: node.x, top: node.y, width: D.CW, height: D.CH, padding: 0, border: 'none', background: 'none',
        font: 'inherit', cursor: center && !(onView && !isLogin) ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center',
        zIndex: hover ? 20 : 1,
      }}
    >
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          position: 'relative', zIndex: hover ? 5 : 0,
          width: D.IMG, height: D.IMG, borderRadius: 12, overflow: 'hidden', background: '#e8d5b0', flexShrink: 0, boxSizing: 'border-box',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: D.IMG * 0.4, color: '#5a4524',
          border: center ? '3px solid #1a1a1a' : '2px solid #fff',
          boxShadow: hover ? '0 10px 24px rgba(0,0,0,.35)' : center ? '0 4px 12px rgba(0,0,0,.22)' : '0 1px 4px rgba(0,0,0,.18)',
          transform: hover ? 'scale(1.75)' : 'none', transformOrigin: 'center', transition: 'transform .18s ease, box-shadow .18s ease',
        }}
      >
        {src && imgOk ? <img src={src} alt="" onError={() => setImgOk(false)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initialOf(p)}
      </div>
      {/* the white background lets a line pass behind the text instead of through it */}
      <div style={{ position: 'relative', zIndex: 1, background: 'white', width: '100%', marginTop: 6, fontWeight: 600, fontSize: 12, lineHeight: '15px', maxHeight: 30, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', wordBreak: 'break-word', color: '#1a1a1a' }}>
        {p.display_name}
      </div>
      <div style={{ position: 'relative', zIndex: 1, background: 'white', width: '100%', fontWeight: 600, fontSize: 11, lineHeight: '14px', color: center ? '#1a1a1a' : '#8a7a5c' }}>{label}</div>
    </button>
  );
}

// one step of the path in Line view
function Chip({ item, p, index, isLast, isLogin, x, y = 14, D, onJump, onView }) {
  const [imgOk, setImgOk] = useState(true);
  const src = photoOf(p);
  const sub = index === 0 ? (isLogin ? 'You' : '') : isLast ? 'Showing' : item.rel;
  return (
    <button
      type="button"
      disabled={isLast && !(onView && p && !isLogin)}
      onClick={() => { if (isLast) { if (onView && p) onView(p); } else onJump(index); }}
      title={isLast ? (onView && p && !isLogin ? `View ${p.display_name}'s profile` : '') : `Go back to ${p ? p.display_name : ''}`}
      style={{
        position: 'absolute', left: x - D.TW / 2, top: y, width: D.TW, height: D.TH, padding: 5, boxSizing: 'border-box',
        display: 'flex', alignItems: 'center', gap: 7, textAlign: 'left', font: 'inherit', color: '#1a1a1a',
        background: isLast ? '#fffaf0' : '#fff', border: isLast ? '2px solid #1a1a1a' : '1px solid #e3d3b3',
        borderRadius: 10, cursor: isLast ? 'default' : 'pointer',
        boxShadow: isLast ? '0 4px 12px rgba(0,0,0,.18)' : '0 1px 4px rgba(0,0,0,.08)',
      }}
    >
      <div style={{ width: D.TIMG, height: D.TIMG, borderRadius: 8, overflow: 'hidden', background: '#e8d5b0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 13, color: '#5a4524', flexShrink: 0 }}>
        {src && imgOk ? <img src={src} alt="" onError={() => setImgOk(false)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initialOf(p)}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 600, lineHeight: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p ? p.display_name : '…'}</div>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#8a7a5c', lineHeight: '13px' }}>{sub}{isLogin && index !== 0 ? ' • You' : ''}</div>
      </div>
    </button>
  );
}

/**
 * <FamilyTree userId={loggedInUserOrProfileId} onFocus={(profile) => ...} />
 *
 * Two views (toggle at the top):
 *  - Tree view: the selected person in the middle with parents / siblings / spouses / children.
 *    Click anyone to re-centre the tree on them.
 *  - Line view: same tree, but the path you followed stays on top as a connected line
 *    (You → Father → Father's sibling → ...). Click any earlier person on the path to jump back to them.
 */
export function FamilyTree({ userId, onFocus, openReq, readOnly = false, onViewProfile, onCount }) {
  const D = useDims();
  const [view, setView] = useState(() => {
    try { return localStorage.getItem('clandeck_tree_view') === 'line' ? 'line' : 'tree'; } catch { return 'tree'; }
  });
  const [trail, setTrail] = useState([{ id: userId, rel: '' }]);   // trail[0] = logged-in person, last = person shown
  const [home, setHome] = useState(null);
  const [data, setData] = useState(null);       // {myProfile, family}
  const [myProfileId, setMyProfileId] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);
  const rootRef = useRef(null);
  const famCache = useRef({});                // family of every person we have opened, to spot direct relations
  const [fitW, setFitW] = useState(0);        // width available for the tree
  const [invite, setInvite] = useState(null); // invite pop-up

  const focusId = trail[trail.length - 1].id;
  const atHome = trail.length === 1;

  useEffect(() => { setTrail([{ id: userId, rel: '' }]); }, [userId]);

  // opened straight onto a line (from search): my own card at the start of the line still needs its name and photo
  useEffect(() => {
    if (home || readOnly || !userId) return undefined;
    let dead = false;
    fetch(`${API_URL}/api/profiles/family-tree?user_id=${encodeURIComponent(userId)}`).then((r) => r.json()).then((j) => { if (!dead && j.success && j.myProfile) { setHome(j.myProfile); setMyProfileId(j.myProfile.id); } }).catch(() => {});
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, readOnly, !!home]);

  useEffect(() => {
    if (!focusId) return;
    let alive = true;
    setLoading(true); setError('');
    fetch(`${API_URL}/api/profiles/family-tree?user_id=${encodeURIComponent(focusId)}${readOnly || focusId !== userId ? '&exact=1' : ''}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (!j.success) throw new Error(j.error || 'Could not load the family tree');
        famCache.current[focusId] = j.family || {};
        if (j.myProfile) famCache.current[j.myProfile.id] = j.family || {};
        setData(j);
        if (focusId === userId) { setHome(j.myProfile); if (!readOnly) setMyProfileId(j.myProfile.id); }
        if (onFocus) onFocus(j.myProfile);
        if (onCount && focusId === userId && !readOnly) { const f = j.family || {}; onCount((f.father ? 1 : 0) + (f.mother ? 1 : 0) + (f.siblings || []).length + (f.spouses || []).length + (f.children || []).length); }
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, userId]);

  const chooseView = (v) => { setView(v); try { localStorage.setItem('clandeck_tree_view', v); } catch { /* ignore */ } };

  const layout = useMemo(() => (data ? buildLayout(data.myProfile, data.family || {}, D) : null), [data, D]);

  const lineMode = view === 'line';
  const T = trail.length;
  // line view: the line wraps onto the next row (with a connecting arrow) when it does not fit the width
  const W = layout ? (lineMode ? Math.max(layout.width, fitW || 0, 2 * D.PAD + D.TW) : layout.width) : 0;
  const avail = Math.min(W, fitW || W);   // the width you can see at once; the line wraps to it
  const per = lineMode ? Math.max(1, Math.floor((avail - 2 * D.PAD + D.EW) / (D.TW + D.EW))) : 1;   // how many people fit in one row
  const rowH = D.TH + 46;
  const rows = lineMode ? Math.ceil(T / per) : 0;
  const trailH = lineMode ? D.TRAIL_H + Math.max(0, rows - 1) * rowH : 0;
  // shrink the whole tree to fit the space it has (never below 55%, after that it scrolls inside its own box)
  const scale = 1;   // people keep their normal size; a big tree scrolls (sideways and up/down) inside its own box
  const needScroll = W * scale > fitW + 1;

  // keep the selected person in the horizontal middle of the view
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !layout) return;
    el.scrollLeft = Math.max(0, (W * scale) / 2 - el.clientWidth / 2);
  }, [layout, W, scale]);

  // watch the width of the box the tree lives in
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const measure = () => setFitW(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // cards pass (person, relation); a person already on the path just jumps back to that point, so it never loops
  const pick = useCallback((p, rel) => {
    setTrail((t) => {
      const idx = t.findIndex((x, i) => x.id === p.id || (x.p && x.p.id === p.id) || (i === 0 && home && home.id === p.id));
      if (idx >= 0) return t.slice(0, idx + 1);
      // directly related to someone earlier on the path (e.g. Me -> Mother -> my Sister)?  Then join straight to that person
      for (let i = t.length - 2; i >= 0; i--) {
        const r = relationIn(famCache.current[t[i].id], p.id);
        if (r) return [...t.slice(0, i + 1), { id: p.id, p, rel: r }];
      }
      return [...t, { id: p.id, p, rel: rel || '' }];
    });
  }, [home]);

  const jump = (i) => setTrail((t) => t.slice(0, i + 1));
  // clicking the person who is already selected opens their profile (view only); the path from me is kept as the breadcrumb
  const viewSelected = onViewProfile && !(readOnly && trail.length === 1) ? (p) => {
    const way = readOnly ? '' : ['You', ...trail.slice(1).map((x) => `${x.rel ? x.rel + ': ' : ''}${x.p ? x.p.display_name : ''}`)].join(' › ');
    onViewProfile(p, way);
  } : undefined;

  // a person was picked in My Groups or in the search box: show their tree, joined to ME by the whole path
  // (e.g. Me > Sister > College friends > Arun). The line before a group member carries the group's name.
  const lastReq = useRef(null);
  useEffect(() => {
    if (!openReq || lastReq.current === openReq.n) return;
    lastReq.current = openReq.n;
    setView('line');   // coming from search: show the line  Me > friend > ... > person
    setTrail((t) => {
      if (!t.length) return t;
      const items = (openReq.path || [])
        .filter((x) => x.p && x.p.id !== t[0].id && !(home && home.id === x.p.id))
        .map((x) => ({ id: x.p.id, p: x.p, rel: x.rel || '' }));
      return items.length ? [t[0], ...items] : t.slice(0, 1);
    });
    if (rootRef.current && rootRef.current.scrollIntoView) rootRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [openReq, home]);
  const back = () => setTrail((t) => (t.length > 1 ? t.slice(0, -1) : t));
  const goHome = () => setTrail((t) => t.slice(0, 1));

  const chipY = 14 + D.TH / 2;
  const nRow = Math.min(per, T);
  const rowLeft = (W - (nRow * D.TW + (nRow - 1) * D.EW)) / 2;   // centred on the selected person
  const cxOf = (i) => rowLeft + D.TW / 2 + (i % per) * (D.TW + D.EW);
  const topOf = (i) => 14 + Math.floor(i / per) * rowH;
  const canInvite = (p) => !readOnly && !!(p && home && !p.is_claimed && p.id !== home.id && p.owner_user_id && p.owner_user_id === home.owner_user_id);
  const profileOf = (item, i) => item.p || (i === 0 ? home : null);

  return (
    <div ref={rootRef} style={{ width: '100%', minWidth: 0, fontFamily: 'inherit' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '12px 14px', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => chooseView('tree')} style={navBtn(!lineMode)}>🌳 Tree view</button>
        <button type="button" onClick={() => chooseView('line')} style={navBtn(lineMode)}>➖ Line view</button>
        <button type="button" style={navBtn(false, atHome)} disabled={atHome} onClick={back}>← Back</button>
        <button type="button" style={navBtn(false, atHome)} disabled={atHome} onClick={goHome}>{readOnly ? '⌂ Start' : '⌂ My tree'}</button>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#8a7a5c' }}>
          {data ? <>Showing <span style={{ color: '#1a1a1a' }}>{data.myProfile.display_name}</span>{atHome ? '' : "'s family"} · tap anyone to open their tree</> : ''}
        </span>
      </div>

      {error && <div style={{ padding: 16, color: '#b00020', fontWeight: 600, fontSize: 12 }}>{error}</div>}
      {loading && !data && <div style={{ padding: 24, color: '#8a7a5c', fontWeight: 600, fontSize: 12 }}>Loading family tree…</div>}

      {layout && (
        <div ref={scrollRef} style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '78vh', opacity: loading ? 0.5 : 1, transition: 'opacity .15s' }}>
         <div style={{ position: 'relative', width: W * scale, height: (trailH + layout.height) * scale, margin: '0 auto' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: trailH + layout.height, transformOrigin: '0 0', transform: scale < 1 ? `scale(${scale})` : 'none' }}>

            {lineMode && (
              <>
                <svg width={W} height={trailH} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                  {trail.slice(1).map((item, k) => {
                    const i = k + 1;
                    const sameRow = Math.floor((i - 1) / per) === Math.floor(i / per);
                    if (sameRow) {
                      const y = topOf(i) + D.TH / 2, x1 = cxOf(i - 1) + D.TW / 2, x2 = cxOf(i) - D.TW / 2;
                      return (
                        <g key={i}>
                          <path d={`M${x1} ${y} L${x2 - 2} ${y}`} stroke={LINE} strokeWidth={LINE_W} />
                          <path d={`M${x2} ${y} l-7 -4.5 l0 9 z`} fill={LINE} />
                        </g>
                      );
                    }
                    // end of a row: the arrow drops down and runs back to the start of the next row
                    const yA = topOf(i - 1) + D.TH, yMid = yA + 23, yB = topOf(i);
                    return (
                      <g key={i}>
                        <path d={`M${cxOf(i - 1)} ${yA} L${cxOf(i - 1)} ${yMid} L${cxOf(i)} ${yMid} L${cxOf(i)} ${yB - 2}`} fill="none" stroke={LINE} strokeWidth={LINE_W} strokeLinejoin="round" />
                        <path d={`M${cxOf(i)} ${yB} l-4.5 -7 l9 0 z`} fill={LINE} />
                      </g>
                    );
                  })}
                  {(() => {
                    const lx = cxOf(T - 1), yA = topOf(T - 1) + D.TH, yMid = yA + 18;
                    return (
                      <>
                        <path d={`M${lx} ${yA} L${lx} ${yMid} L${W / 2} ${yMid} L${W / 2} ${trailH - 4}`} fill="none" stroke={LINE} strokeWidth={LINE_W} strokeDasharray="4 4" />
                        <path d={`M${W / 2} ${trailH} l-5 -8 l10 0 z`} fill={LINE} />
                      </>
                    );
                  })()}
                </svg>
                {trail.slice(1).map((item, k) => {
                  const i = k + 1;
                  const sameRow = Math.floor((i - 1) / per) === Math.floor(i / per);
                  const y = sameRow ? topOf(i) + D.TH / 2 : topOf(i - 1) + D.TH + 23;
                  const mx = sameRow ? (cxOf(i - 1) + D.TW / 2 + cxOf(i) - D.TW / 2) / 2 : (cxOf(i - 1) + cxOf(i)) / 2;
                  const w = D.EW - 4;
                  return (
                    <span key={'l' + i} title={item.rel} style={{ position: 'absolute', left: Math.max(2, mx - w / 2), width: w, top: y - 4, transform: 'translateY(-100%)', textAlign: 'center', fontSize: 11, lineHeight: '12px', fontWeight: 600, color: '#8a7a5c', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.rel}
                    </span>
                  );
                })}
                {trail.map((item, i) => (
                  <Chip key={item.id + i} item={item} p={profileOf(item, i)} index={i} isLast={i === T - 1} D={D}
                    isLogin={!!myProfileId && profileOf(item, i) && profileOf(item, i).id === myProfileId}
                    x={cxOf(i)} y={topOf(i)} onJump={jump} onView={viewSelected} />
                ))}
              </>
            )}

            <div style={{ position: 'absolute', left: W / 2 - layout.width / 2, top: trailH, width: layout.width, height: layout.height }}>
              <svg width={layout.width} height={layout.height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                {layout.paths.map((d, i) => (
                  <path key={i} d={d} fill="none" stroke={LINE} strokeWidth={LINE_W} strokeLinecap="round" strokeLinejoin="round" />
                ))}
                {layout.dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={3} fill={LINE} />)}
              </svg>
              {layout.nodes.map((n) => (
                <Person key={n.p.id + n.rel} node={n} D={D} isLogin={!!myProfileId && n.p.id === myProfileId} onPick={pick} onView={viewSelected} />
              ))}
              {layout.nodes.filter((n) => canInvite(n.p)).map((n) => (
                <button key={'inv' + n.p.id} type="button" title={`Invite ${n.p.display_name} (temporary login by WhatsApp / SMS)`} aria-label={`Invite ${n.p.display_name}`}
                  onClick={() => setInvite({ person: n.p, mobile: n.p.mobile_number || '', result: null })}
                  style={{ position: 'absolute', left: n.x + (D.CW + D.IMG) / 2 - 13, top: n.y - 9, width: 24, height: 24, padding: 0, borderRadius: '50%', border: '2px solid #fff', background: '#1a1a1a', color: '#fff', fontSize: 11, lineHeight: '20px', cursor: 'pointer', zIndex: 30, boxShadow: '0 1px 4px rgba(0,0,0,.3)' }}>
                  📤
                </button>
              ))}
            </div>
          </div>
         </div>
        </div>
      )}
      {invite && home && <InviteModal invite={invite} setInvite={setInvite} home={home} />}
    </div>
  );
}