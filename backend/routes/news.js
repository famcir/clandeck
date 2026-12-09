// NEWS CORNER: latest headlines from leading newspapers, picked automatically, in the language the reader chooses.
//   * the reader first picks a language, then ticks the newspapers they want; the corner shows those together, newest first
//   * we keep only the headline, a short snippet and the link, credit the newspaper, and the reader opens the article on its own site
//   * every newspaper has its own RSS feed where we know one, and a BACKUP route (Google News, limited to that newspaper's site);
//     if the own feed is down or old (newest item older than 3 days) the backup is used, so the corner never shows old news
//   * results are cached for 10 minutes per newspaper; a newspaper that fails is skipped and the reader is told which one
//   * /api/news/health shows, for every newspaper, whether it answered, through which route, and the date of its newest headline
module.exports = function news(app) {
  const TTL_MS = 10 * 60 * 1000;
  const STALE_DAYS = 3;
  const MAX_SOURCES = 8;
  const PER_SOURCE = 6;

  const LANGS = [
    { code: 'en', name: 'English', native: 'English', hl: 'en-IN' },
    { code: 'ml', name: 'Malayalam', native: 'മലയാളം', hl: 'ml' },
    { code: 'hi', name: 'Hindi', native: 'हिन्दी', hl: 'hi' },
    { code: 'ta', name: 'Tamil', native: 'தமிழ்', hl: 'ta' },
    { code: 'te', name: 'Telugu', native: 'తెలుగు', hl: 'te' },
    { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', hl: 'kn' },
    { code: 'bn', name: 'Bengali', native: 'বাংলা', hl: 'bn' },
    { code: 'mr', name: 'Marathi', native: 'मराठी', hl: 'mr' },
    { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', hl: 'gu' },
    { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', hl: 'pa' },
    { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', hl: 'or' },
    { code: 'ur', name: 'Urdu', native: 'اردو', hl: 'ur' },
  ];
  const hlOf = (lang) => (LANGS.find((l) => l.code === lang) || LANGS[0]).hl;
  const ceidOf = (hl) => `IN:${hl.split('-')[0]}`;
  const googleSite = (domain, lang) => { const hl = hlOf(lang); return `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:2d`)}&hl=${hl}&gl=IN&ceid=${ceidOf(hl)}`; };
  const googleAll = (lang) => { const hl = hlOf(lang); return `https://news.google.com/rss?hl=${hl}&gl=IN&ceid=${ceidOf(hl)}`; };
  // s(id, language, name, own feed (or ''), the newspaper's website for the backup route)
  const s = (id, lang, name, own, domain) => ({ id, lang, name, urls: [own, domain ? googleSite(domain, lang) : ''].filter(Boolean), google: !own });
  const BBC = (code) => `https://feeds.bbci.co.uk/${code}/rss.xml`;
  const BUILTIN = [
    // English
    s('en-hindu', 'en', 'The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss', 'thehindu.com'),
    s('en-hindu-kerala', 'en', 'The Hindu · Kerala', 'https://www.thehindu.com/news/national/kerala/feeder/default.rss', 'thehindu.com/news/national/kerala'),
    s('en-toi', 'en', 'Times of India', 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms', 'timesofindia.indiatimes.com'),
    s('en-ie', 'en', 'The Indian Express', 'https://indianexpress.com/section/india/feed/', 'indianexpress.com'),
    s('en-ndtv', 'en', 'NDTV', 'https://feeds.feedburner.com/ndtvnews-top-stories', 'ndtv.com'),
    s('en-ht', 'en', 'Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml', 'hindustantimes.com'),
    s('en-onm', 'en', 'Onmanorama · Kerala', 'https://www.onmanorama.com/topic/destination/5/kerala.feeds.rss.xml', 'onmanorama.com'),
    s('en-bbc', 'en', 'BBC News · India', 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml', ''),
    // Malayalam
    s('ml-mathrubhumi', 'ml', 'Mathrubhumi', 'https://www.mathrubhumi.com/rss/latest-news', 'mathrubhumi.com'),
    s('ml-manorama', 'ml', 'Malayala Manorama', '', 'manoramaonline.com'),
    s('ml-asianet', 'ml', 'Asianet News', '', 'asianetnews.com'),
    s('ml-madhyamam', 'ml', 'Madhyamam', '', 'madhyamam.com'),
    s('ml-deshabhimani', 'ml', 'Deshabhimani', '', 'deshabhimani.com'),
    s('ml-kaumudi', 'ml', 'Kerala Kaumudi', 'https://keralakaumudi.com/rss/en/topstories', 'keralakaumudi.com'),
    s('ml-mangalam', 'ml', 'Mangalam', '', 'mangalam.com'),
    s('ml-deepika', 'ml', 'Deepika', '', 'deepika.com'),
    { id: 'ml-all', lang: 'ml', name: 'All Malayalam newspapers (Google News)', urls: [googleAll('ml')], google: true },
    // Hindi
    s('hi-bbc', 'hi', 'BBC Hindi', BBC('hindi'), ''),
    s('hi-bhaskar', 'hi', 'Dainik Bhaskar', '', 'bhaskar.com'),
    s('hi-amarujala', 'hi', 'Amar Ujala', '', 'amarujala.com'),
    s('hi-nbt', 'hi', 'Navbharat Times', '', 'navbharattimes.indiatimes.com'),
    s('hi-jagran', 'hi', 'Dainik Jagran', '', 'jagran.com'),
    s('hi-ndtv', 'hi', 'NDTV India', '', 'khabar.ndtv.com'),
    s('hi-livehindustan', 'hi', 'Live Hindustan', '', 'livehindustan.com'),
    { id: 'hi-all', lang: 'hi', name: 'All Hindi newspapers (Google News)', urls: [googleAll('hi')], google: true },
    // Tamil
    s('ta-bbc', 'ta', 'BBC Tamil', BBC('tamil'), ''),
    s('ta-dinamalar', 'ta', 'Dinamalar', '', 'dinamalar.com'),
    s('ta-dinamani', 'ta', 'Dinamani', '', 'dinamani.com'),
    s('ta-thanthi', 'ta', 'Daily Thanthi', '', 'dailythanthi.com'),
    s('ta-hindutamil', 'ta', 'Hindu Tamil Thisai', '', 'hindutamil.in'),
    s('ta-vikatan', 'ta', 'Ananda Vikatan', '', 'vikatan.com'),
    { id: 'ta-all', lang: 'ta', name: 'All Tamil newspapers (Google News)', urls: [googleAll('ta')], google: true },
    // Telugu
    s('te-bbc', 'te', 'BBC Telugu', BBC('telugu'), ''),
    s('te-eenadu', 'te', 'Eenadu', '', 'eenadu.net'),
    s('te-sakshi', 'te', 'Sakshi', '', 'sakshi.com'),
    s('te-andhrajyothy', 'te', 'Andhra Jyothy', '', 'andhrajyothy.com'),
    s('te-ntnews', 'te', 'Namasthe Telangana', '', 'ntnews.com'),
    { id: 'te-all', lang: 'te', name: 'All Telugu newspapers (Google News)', urls: [googleAll('te')], google: true },
    // Kannada
    s('kn-prajavani', 'kn', 'Prajavani', '', 'prajavani.net'),
    s('kn-vijayakarnataka', 'kn', 'Vijay Karnataka', '', 'vijaykarnataka.com'),
    s('kn-kannadaprabha', 'kn', 'Kannada Prabha', '', 'kannadaprabha.com'),
    s('kn-vijayavani', 'kn', 'Vijayavani', '', 'vijayavani.net'),
    s('kn-udayavani', 'kn', 'Udayavani', '', 'udayavani.com'),
    { id: 'kn-all', lang: 'kn', name: 'All Kannada newspapers (Google News)', urls: [googleAll('kn')], google: true },
    // Bengali
    s('bn-bbc', 'bn', 'BBC Bangla', BBC('bengali'), ''),
    s('bn-anandabazar', 'bn', 'Anandabazar Patrika', '', 'anandabazar.com'),
    s('bn-eisamay', 'bn', 'Ei Samay', '', 'eisamay.com'),
    s('bn-sangbad', 'bn', 'Sangbad Pratidin', '', 'sangbadpratidin.in'),
    { id: 'bn-all', lang: 'bn', name: 'All Bengali newspapers (Google News)', urls: [googleAll('bn')], google: true },
    // Marathi
    s('mr-bbc', 'mr', 'BBC Marathi', BBC('marathi'), ''),
    s('mr-loksatta', 'mr', 'Loksatta', '', 'loksatta.com'),
    s('mr-mt', 'mr', 'Maharashtra Times', '', 'maharashtratimes.com'),
    s('mr-lokmat', 'mr', 'Lokmat', '', 'lokmat.com'),
    s('mr-sakal', 'mr', 'Sakal', '', 'esakal.com'),
    { id: 'mr-all', lang: 'mr', name: 'All Marathi newspapers (Google News)', urls: [googleAll('mr')], google: true },
    // Gujarati
    s('gu-bbc', 'gu', 'BBC Gujarati', BBC('gujarati'), ''),
    s('gu-divyabhaskar', 'gu', 'Divya Bhaskar', '', 'divyabhaskar.co.in'),
    s('gu-sandesh', 'gu', 'Sandesh', '', 'sandesh.com'),
    s('gu-samachar', 'gu', 'Gujarat Samachar', '', 'gujaratsamachar.com'),
    { id: 'gu-all', lang: 'gu', name: 'All Gujarati newspapers (Google News)', urls: [googleAll('gu')], google: true },
    // Punjabi
    s('pa-bbc', 'pa', 'BBC Punjabi', BBC('punjabi'), ''),
    s('pa-jagbani', 'pa', 'Jagbani', '', 'jagbani.punjabkesari.in'),
    s('pa-ajit', 'pa', 'Ajit', '', 'ajitjalandhar.com'),
    { id: 'pa-all', lang: 'pa', name: 'All Punjabi newspapers (Google News)', urls: [googleAll('pa')], google: true },
    // Odia
    s('or-sambad', 'or', 'Sambad', '', 'sambad.in'),
    s('or-dharitri', 'or', 'Dharitri', '', 'dharitri.com'),
    { id: 'or-all', lang: 'or', name: 'All Odia newspapers (Google News)', urls: [googleAll('or')], google: true },
    // Urdu
    s('ur-bbc', 'ur', 'BBC Urdu', BBC('urdu'), ''),
    s('ur-inquilab', 'ur', 'Inquilab', '', 'inquilab.com'),
    { id: 'ur-all', lang: 'ur', name: 'All Urdu newspapers (Google News)', urls: [googleAll('ur')], google: true },
  ];
  // the list can be replaced from the NEWS_SOURCES_JSON variable: [{ id, lang, name, urls: [..] }]
  const SOURCES = (() => {
    try { if (process.env.NEWS_SOURCES_JSON) { const j = JSON.parse(process.env.NEWS_SOURCES_JSON); if (Array.isArray(j) && j.length && j.every((x) => x.id && x.lang && x.name && Array.isArray(x.urls))) return j; } } catch { /* use the built-in list */ }
    return BUILTIN;
  })();
  const byId = new Map(SOURCES.map((x) => [x.id, x]));

  // ---------------------------------------------------------------- reading RSS and Atom
  const decodeEntities = (t) => String(t || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; } })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const tagText = (block, tag) => {
    const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
    if (!m) return '';
    let v = m[1].trim();
    const c = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(v);
    v = c ? c[1] : decodeEntities(v);
    return v.trim();
  };
  const plain = (h) => decodeEntities(String(h || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  const linkOf = (b) => {
    let l = tagText(b, 'link');
    if (!/^https?:\/\//i.test(l)) { const a = /<link[^>]*?href=["']([^"']+)["'][^>]*>/i.exec(b); l = a ? decodeEntities(a[1]) : ''; }   // Atom
    if (!/^https?:\/\//i.test(l)) l = tagText(b, 'guid');
    return l.trim();
  };
  const dateOf = (b) => {
    for (const tag of ['pubDate', 'dc:date', 'published', 'updated']) { const t = Date.parse(tagText(b, tag)); if (Number.isFinite(t)) return t; }
    return NaN;
  };
  // fromGoogle: titles end with " - Newspaper name" and the description is a list of related links, so strip the first and ignore the second
  const parseFeed = (xml, limit, fromGoogle) => {
    const out = [];
    const blocks = String(xml || '').match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) || [];
    for (const b of blocks) {
      let title = plain(tagText(b, 'title'));
      const link = linkOf(b);
      if (!title || !/^https?:\/\//i.test(link)) continue;
      let paper = '';
      if (fromGoogle) {
        paper = plain(tagText(b, 'source'));
        if (paper && title.endsWith(` - ${paper}`)) title = title.slice(0, -(paper.length + 3));
        else { const i = title.lastIndexOf(' - '); if (i > 20) { paper = paper || title.slice(i + 3); title = title.slice(0, i); } }
      }
      const snippet = fromGoogle ? '' : plain(tagText(b, 'description') || tagText(b, 'summary')).slice(0, 180);
      const t = dateOf(b);
      out.push({ title: title.slice(0, 220), link, snippet, published: Number.isFinite(t) ? new Date(t).toISOString() : '', paper });
      if (out.length >= limit) break;
    }
    return out;
  };

  // ---------------------------------------------------------------- fetching with a backup route, and a cache
  const cache = new Map();                    // id -> { at, items, via, newest }
  const UA = 'Mozilla/5.0 (compatible; ClanDeck/1.0; +https://clandeck.com) AppleWebKit/537.36 Chrome/120 Safari/537.36';
  const fetchText = async (url) => {
    if (typeof fetch !== 'function') throw new Error('no fetch');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } finally { clearTimeout(timer); }
  };
  const newestOf = (items) => items.reduce((m, i) => { const t = Date.parse(i.published); return Number.isFinite(t) && t > m ? t : m; }, 0);
  const isFresh = (items) => { const n = newestOf(items); return n && Date.now() - n < STALE_DAYS * 86400000; };
  const loadSource = async (src, force) => {
    const hit = cache.get(src.id);
    if (!force && hit && Date.now() - hit.at < TTL_MS) return { ...hit, stale: false };
    let lastErr = null, oldCopy = null;
    for (let i = 0; i < src.urls.length; i += 1) {
      const url = src.urls[i];
      const isGoogle = /^https:\/\/news\.google\.com\//.test(url);
      try {
        const items = parseFeed(await fetchText(url), 20, isGoogle);
        if (!items.length) throw new Error('no headlines');
        if (!isFresh(items)) { oldCopy = oldCopy || { items, via: i === 0 ? 'own' : 'backup' }; throw new Error('old headlines'); }
        const rec = { at: Date.now(), items, via: isGoogle && i > 0 ? 'backup' : isGoogle ? 'google' : 'own', newest: newestOf(items) };
        cache.set(src.id, rec);
        return { ...rec, stale: false };
      } catch (e) { lastErr = e; }
    }
    if (hit && Date.now() - hit.newest < 7 * 86400000) return { ...hit, stale: true };   // keep the last good copy for a short while
    const err = new Error(lastErr ? lastErr.message : 'failed'); err.old = !!oldCopy; throw err;
  };

  // ---------------------------------------------------------------- routes
  app.get('/api/news/catalog', (req, res) => res.json({ success: true, languages: LANGS.map(({ code, name, native }) => ({ code, name, native })), sources: SOURCES.map(({ id, lang, name }) => ({ id, lang, name })) }));
  app.get('/api/news/sources', (req, res) => res.json({ success: true, data: SOURCES.filter((x) => x.lang === 'en').map((x) => ({ id: x.id, name: x.name })) }));   // older apps

  app.get('/api/news', async (req, res) => {
    let ids = String(req.query.sources || req.query.source || '').split(',').map((x) => x.trim()).filter((x) => byId.has(x));
    ids = [...new Set(ids)].slice(0, MAX_SOURCES);
    if (!ids.length) ids = [SOURCES[0].id];
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 30);
    const force = req.query.fresh === '1';
    const results = await Promise.allSettled(ids.map((id) => loadSource(byId.get(id), force)));
    const items = []; const failed = []; let stale = false; const seen = new Set();
    results.forEach((r, i) => {
      const src = byId.get(ids[i]);
      if (r.status !== 'fulfilled') { failed.push({ id: src.id, name: src.name, reason: r.reason && r.reason.old ? 'old' : 'down' }); return; }
      if (r.value.stale) stale = true;
      r.value.items.slice(0, PER_SOURCE).forEach((it) => {
        const key = it.title.toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
        if (seen.has(key)) return; seen.add(key);
        items.push({ title: it.title, link: it.link, snippet: it.snippet, published: it.published, source: it.paper || src.name, source_id: src.id });
      });
    });
    items.sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0));
    if (!items.length) return res.json({ success: false, failed, error: 'The news sources are not answering right now. Please try again later.' });
    res.json({ success: true, stale, failed, updated: new Date().toISOString(), data: items.slice(0, limit) });
  });

  // a quick check of every newspaper: open  /api/news/health  in a browser. Cached for 10 minutes.
  let healthCache = null;
  app.get('/api/news/health', async (req, res) => {
    if (healthCache && Date.now() - healthCache.at < TTL_MS) return res.json(healthCache.body);
    const rows = []; const queue = SOURCES.slice();
    const worker = async () => {
      while (queue.length) {
        const src = queue.shift(); const t0 = Date.now();
        try { const r = await loadSource(src, true); rows.push({ id: src.id, name: src.name, ok: true, via: r.via, headlines: r.items.length, newest: r.newest ? new Date(r.newest).toISOString() : '', ms: Date.now() - t0 }); }
        catch (e) { rows.push({ id: src.id, name: src.name, ok: false, why: e.old ? 'only old headlines' : e.message, ms: Date.now() - t0 }); }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    rows.sort((a, b) => SOURCES.findIndex((x) => x.id === a.id) - SOURCES.findIndex((x) => x.id === b.id));
    const body = { success: true, checked: new Date().toISOString(), working: rows.filter((r) => r.ok).length, total: rows.length, sources: rows };
    healthCache = { at: Date.now(), body };
    res.json(body);
  });
};