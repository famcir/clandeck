// READY-MADE PAGES: what a new page starts with for each kind of group.
// Each template gives: the page type, the usual office-bearer posts, the blocks that are switched on, colours,
// who sees the directory, how people join, and a short sample "about" text in English and Malayalam.
const base = (...extra) => ['header', 'officebearers', 'text', ...extra, 'members'];

const TEMPLATES = [
  { key: 'residents', name: 'Residents association', type: 'residents', color: '#E6F1FB', titles: ['President', 'Secretary', 'Treasurer', 'Vice president', 'Joint secretary'],
    vis: 'members', join: 'approval', blocks: base('notices', 'events', 'contacts'),
    about: { en: 'Notices, meetings and help for everyone living here.', ml: 'ഇവിടെ താമസിക്കുന്ന എല്ലാവർക്കുമുള്ള അറിയിപ്പുകളും യോഗങ്ങളും സഹായവും.' } },
  { key: 'family', name: 'Family group', type: 'family', color: '#FAEEDA', titles: ['Head of family', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'invite', blocks: base('events', 'image'),
    about: { en: 'Our family together: members, events and memories.', ml: 'ഞങ്ങളുടെ കുടുംബം: അംഗങ്ങൾ, പരിപാടികൾ, ഓർമ്മകൾ.' } },
  { key: 'temple', name: 'Temple committee', type: 'religious', color: '#FAEEDA', titles: ['President', 'Secretary', 'Treasurer', 'Vice president'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices', 'contacts'),
    about: { en: 'Temple festivals, poojas and committee notices.', ml: 'ക്ഷേത്രത്തിലെ ഉത്സവങ്ങൾ, പൂജകൾ, കമ്മിറ്റി അറിയിപ്പുകൾ.' } },
  { key: 'church', name: 'Church committee', type: 'religious', color: '#E6F1FB', titles: ['Vicar', 'Trustee', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices', 'contacts'),
    about: { en: 'Services, feasts and parish notices.', ml: 'ആരാധന, തിരുനാളുകൾ, ഇടവക അറിയിപ്പുകൾ.' } },
  { key: 'mosque', name: 'Mosque or jamaat committee', type: 'religious', color: '#EAF3DE', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices', 'contacts'),
    about: { en: 'Prayer times, programmes and jamaat notices.', ml: 'നമസ്കാര സമയം, പരിപാടികൾ, ജമാഅത്ത് അറിയിപ്പുകൾ.' } },
  { key: 'community', name: 'Community or samudayam (NSS, SNDP and others)', type: 'community', color: '#FBEAF0', titles: ['President', 'Secretary', 'Treasurer', 'Vice president'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices', 'contacts'),
    about: { en: 'Our union or karayogam: members, meetings and programmes.', ml: 'ഞങ്ങളുടെ കരയോഗം / യൂണിയൻ: അംഗങ്ങൾ, യോഗങ്ങൾ, പരിപാടികൾ.' } },
  { key: 'school', name: 'School group', type: 'school', color: '#E6F1FB', titles: ['Principal', 'PTA president', 'Secretary'],
    vis: 'members', join: 'approval', blocks: base('notices', 'events', 'image'),
    about: { en: 'School news, events and parents together.', ml: 'സ്കൂൾ വാർത്തകൾ, പരിപാടികൾ, രക്ഷിതാക്കൾ.' } },
  { key: 'class', name: 'Class or batch', type: 'class', color: '#EAF3DE', titles: ['Class leader', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'invite', blocks: base('events', 'image'),
    about: { en: 'Our class: friends, photos and get-togethers.', ml: 'ഞങ്ങളുടെ ക്ലാസ്: കൂട്ടുകാർ, ഫോട്ടോകൾ, ഒത്തുചേരലുകൾ.' } },
  { key: 'alumni', name: 'Alumni association', type: 'alumni', color: '#FAEEDA', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices', 'image'),
    about: { en: 'Old friends, reunions and news from our college.', ml: 'പഴയ കൂട്ടുകാർ, പുനഃസമാഗമങ്ങൾ, കലാലയ വിശേഷങ്ങൾ.' } },
  { key: 'office', name: 'Office or department', type: 'office', color: '#E6F1FB', titles: ['Head', 'Secretary', 'Coordinator'],
    vis: 'members', join: 'invite', blocks: base('notices', 'contacts'),
    about: { en: 'Office notices and contact numbers for our team.', ml: 'ഞങ്ങളുടെ ഓഫീസ് അറിയിപ്പുകളും ഫോൺ നമ്പറുകളും.' } },
  { key: 'club', name: 'Sports or arts club', type: 'club', color: '#EAF3DE', titles: ['President', 'Secretary', 'Treasurer', 'Coach'],
    vis: 'members', join: 'approval', blocks: base('events', 'image'),
    about: { en: 'Matches, programmes and members of our club.', ml: 'ഞങ്ങളുടെ ക്ലബ്ബിലെ മത്സരങ്ങൾ, പരിപാടികൾ, അംഗങ്ങൾ.' } },
  { key: 'music', name: 'Bhajan or music group', type: 'music', color: '#FBEAF0', titles: ['Leader', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'image'),
    about: { en: 'Practice days, programmes and songs of our group.', ml: 'ഞങ്ങളുടെ സംഘത്തിലെ പരിശീലന ദിവസങ്ങൾ, പരിപാടികൾ, പാട്ടുകൾ.' } },
  { key: 'youth', name: 'Youth wing', type: 'youth', color: '#E6F1FB', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices'),
    about: { en: 'Programmes and activities of our youth wing.', ml: 'ഞങ്ങളുടെ യുവജന വിഭാഗത്തിലെ പരിപാടികളും പ്രവർത്തനങ്ങളും.' } },
  { key: 'women', name: "Women's wing or self-help group", type: 'women', color: '#FBEAF0', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('events', 'notices'),
    about: { en: 'Meetings, programmes and news of our group.', ml: 'ഞങ്ങളുടെ കൂട്ടായ്മയുടെ യോഗങ്ങൾ, പരിപാടികൾ, വിശേഷങ്ങൾ.' } },
  { key: 'cooperative', name: 'Cooperative or trade association', type: 'cooperative', color: '#FAEEDA', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base('notices', 'contacts'),
    about: { en: 'Notices and contacts for our members.', ml: 'ഞങ്ങളുടെ അംഗങ്ങൾക്കുള്ള അറിയിപ്പുകളും ബന്ധപ്പെടാനുള്ള നമ്പറുകളും.' } },
  { key: 'village', name: 'Village or ward committee', type: 'village', color: '#EAF3DE', titles: ['President', 'Secretary', 'Treasurer', 'Ward member'],
    vis: 'signed_in', join: 'approval', blocks: base('notices', 'events', 'contacts'),
    about: { en: 'News, meetings and help for our village or ward.', ml: 'നമ്മുടെ ഗ്രാമത്തിന്റെ / വാർഡിന്റെ വാർത്തകൾ, യോഗങ്ങൾ, സഹായം.' } },
  { key: 'blank', name: 'Blank page', type: 'other', color: '', titles: ['President', 'Secretary', 'Treasurer'],
    vis: 'members', join: 'approval', blocks: base(),
    about: { en: '', ml: '' } },
];

const byKey = (k) => TEMPLATES.find((t) => t.key === k) || null;

// the starting layout of a page made from a template (text block carries the sample "about" text)
const layoutFor = (t, lang) => ({
  bg: { color: t.color || '', image: '' },
  blocks: t.blocks.map((type, i) => ({ id: 'b' + (i + 1), type, w: type === 'notices' || type === 'events' || type === 'contacts' || type === 'image' ? 3 : 6,
    props: type === 'text' ? { text: (t.about[lang === 'ml' ? 'ml' : 'en'] || t.about.en || ''), align: 'left' } : {} })),
});

module.exports = { TEMPLATES, byKey, layoutFor };