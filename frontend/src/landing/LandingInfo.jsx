import { useState, useEffect } from 'react';

// The "what is ClanDeck and why join" part of the public Login page.
// Only true things are said here: numbers come from the server, testimonials are added by the admin, and features that are not built yet say "coming soon".
// Malayalam and Hindi wording is a first draft for a native speaker to check.
const LANGS = [['en', 'English'], ['ml', 'മലയാളം'], ['hi', 'हिन्दी']];

const TXT = {
  en: {
    h1: 'Your family, and every group you belong to, in one place.',
    sub: 'Family tree, scrap wall, groups, pages and news. Free, and easy on your phone.',
    chips: ['Free to join', 'Works on your phone', 'English · മലയാളം · हिन्दी'],
    join: 'Create free account', login: 'I already have an account',
    nMembers: 'members joined', nPeople: 'people in family trees', nPages: 'group pages', nCountries: 'countries',
    insideT: 'What is inside ClanDeck',
    inside: [
      ['🌳', 'Family tree', 'Add your parents, children and relatives, and see how everyone is connected.'],
      ['💬', 'Scrap wall', 'Messages, photos, GIFs, voice notes and handwriting from family and friends. You choose what is shown.'],
      ['👥', 'Groups and chat', 'Keep in touch with relatives and friends in groups and private chats.'],
      ['📄', 'Pages for groups', 'A digital directory for a residents association, temple, school, class, club and more.'],
      ['📰', 'News in your language', 'Latest headlines from leading newspapers in 12 Indian languages.'],
      ['🎬', 'Photos and videos', 'Keep your family’s pictures and short videos in one safe place.'],
    ],
    forT: 'Who is it for?',
    tabs: ['Residents associations', 'Family groups', 'Schools, temples, clubs and more'],
    why: [
      { t: 'Why a residents association should be on ClanDeck', p: [
        'A digital directory of every house and family, always up to date. No more lost lists or old WhatsApp files.',
        'The president, secretary and treasurer are shown clearly, and they can share the work of running the page.',
        'Add members with their phone numbers and share one link in your WhatsApp group. People tap the link, log in and join.',
        'Residents are listed with their family members, so neighbours know each other. Members choose what they show.',
        'One tap to call a neighbour. The committee can download the member list any time.',
        'Notices, events and polls: coming soon.'] },
      { t: 'Why a family group should be on ClanDeck', p: [
        'Bring every branch of the family together: grandparents, uncles, cousins, in-laws and the next generation.',
        'See the family tree and a directory of all members with their families, in one place.',
        'Keep the family’s history safe for children and grandchildren, long after old WhatsApp chats are gone.',
        'Post greetings, photos and voice notes on each other’s scrap walls.',
        'Relatives living in other cities and countries stay connected, and nobody is left out.',
        'You decide who can see what: only family, only friends, or everyone.'] },
      { t: 'Why other groups should be on ClanDeck', p: [
        'Temple, church and mosque committees, community and caste organisations, school and alumni groups, class batches, clubs, offices, cooperatives, youth and women’s wings, villages and wards.',
        'Choose a ready-made template for your kind of group. Name, logo, office-bearers and members are set up for you.',
        'Anyone can start a page. It takes about two minutes, with no technical knowledge.',
        'The admin can give office-bearers their own permissions, so the work is shared.',
        'Choose who sees the member list: public, signed-in people, or members only. Approve who joins.',
        'Members find each other again, even after years, because the directory stays in one place.'] },
    ],
    startPage: 'Start your group page',
    getT: 'Everything you get when you join',
    get: ['Free to join', 'Works on your phone, no app to install', 'English, മലയാളം and हिन्दी', 'Family tree with parents, children and relatives', 'Scrap wall with photos, GIFs, voice and handwriting', 'You approve what appears on your wall, and replies can be public or private', 'Groups and private chat', 'Pages with ready-made templates for 17 kinds of groups', 'Share a page on WhatsApp with one link', 'Latest news from leading newspapers in 12 languages', 'Photos and videos of your family', 'You choose who sees your profile: public, family or private'],
    usedIn: 'Used in', says: 'What members say',
    stepsT: 'Start in three steps',
    steps: [['1', 'Create your account', 'It is free and takes a minute.'], ['2', 'Add your family or start a page', 'Add relatives, or choose a template for your group.'], ['3', 'Share the link on WhatsApp', 'Your people tap the link and join.']],
    privacy: 'Your information stays yours. You choose who can see your profile and your family.',
    final: 'Ready to bring your people together?',
  },
  ml: {
    h1: 'നിങ്ങളുടെ കുടുംബവും നിങ്ങൾ അംഗമായ എല്ലാ കൂട്ടായ്മകളും ഒരേ സ്ഥലത്ത്.',
    sub: 'ഫാമിലി ട്രീ, സ്ക്രാപ്പ് വാൾ, ഗ്രൂപ്പുകൾ, പേജുകൾ, വാർത്ത. സൗജന്യം, ഫോണിൽ എളുപ്പം.',
    chips: ['ചേരാൻ സൗജന്യം', 'ഫോണിൽ പ്രവർത്തിക്കും', 'English · മലയാളം · हिन्दी'],
    join: 'സൗജന്യ അക്കൗണ്ട് തുടങ്ങൂ', login: 'എനിക്ക് അക്കൗണ്ട് ഉണ്ട്',
    nMembers: 'അംഗങ്ങൾ', nPeople: 'ഫാമിലി ട്രീയിലെ ആളുകൾ', nPages: 'ഗ്രൂപ്പ് പേജുകൾ', nCountries: 'രാജ്യങ്ങൾ',
    insideT: 'ClanDeck-ൽ എന്തെല്ലാം ഉണ്ട്',
    inside: [
      ['🌳', 'ഫാമിലി ട്രീ', 'അച്ഛനമ്മമാർ, മക്കൾ, ബന്ധുക്കൾ എന്നിവരെ ചേർത്ത് എല്ലാവരും തമ്മിലുള്ള ബന്ധം കാണാം.'],
      ['💬', 'സ്ക്രാപ്പ് വാൾ', 'കുടുംബക്കാരുടെയും കൂട്ടുകാരുടെയും സന്ദേശം, ഫോട്ടോ, GIF, ശബ്ദസന്ദേശം, കൈയെഴുത്ത്. എന്ത് കാണിക്കണമെന്ന് നിങ്ങൾ തീരുമാനിക്കും.'],
      ['👥', 'ഗ്രൂപ്പുകളും ചാറ്റും', 'ബന്ധുക്കളോടും കൂട്ടുകാരോടും ഗ്രൂപ്പിലും സ്വകാര്യ ചാറ്റിലും ബന്ധം നിലനിർത്തൂ.'],
      ['📄', 'ഗ്രൂപ്പുകൾക്കുള്ള പേജുകൾ', 'റസിഡന്റ്സ് അസോസിയേഷൻ, ക്ഷേത്രം, സ്കൂൾ, ക്ലാസ്, ക്ലബ്ബ് തുടങ്ങിയവയ്ക്ക് ഡിജിറ്റൽ ഡയറക്ടറി.'],
      ['📰', 'നിങ്ങളുടെ ഭാഷയിൽ വാർത്ത', '12 ഇന്ത്യൻ ഭാഷകളിൽ പ്രമുഖ പത്രങ്ങളുടെ പുതിയ തലക്കെട്ടുകൾ.'],
      ['🎬', 'ഫോട്ടോയും വീഡിയോയും', 'കുടുംബത്തിന്റെ ചിത്രങ്ങളും ചെറിയ വീഡിയോകളും ഒരിടത്ത് സുരക്ഷിതമായി.'],
    ],
    forT: 'ആർക്കെല്ലാം ഉപയോഗിക്കാം?',
    tabs: ['റസിഡന്റ്സ് അസോസിയേഷൻ', 'കുടുംബ ഗ്രൂപ്പുകൾ', 'സ്കൂൾ, ക്ഷേത്രം, ക്ലബ്ബ് തുടങ്ങിയവ'],
    why: [
      { t: 'റസിഡന്റ്സ് അസോസിയേഷൻ എന്തിന് ClanDeck-ൽ വരണം', p: [
        'ഓരോ വീടിന്റെയും കുടുംബത്തിന്റെയും ഡിജിറ്റൽ ഡയറക്ടറി, എപ്പോഴും പുതുക്കിയത്. പഴയ ലിസ്റ്റുകളും WhatsApp ഫയലുകളും തേടേണ്ട.',
        'പ്രസിഡന്റ്, സെക്രട്ടറി, ട്രഷറർ എന്നിവർ വ്യക്തമായി കാണിക്കും. പേജ് നടത്തുന്ന ജോലി അവർക്ക് പങ്കിടാം.',
        'ഫോൺ നമ്പർ സഹിതം അംഗങ്ങളെ ചേർത്ത് WhatsApp ഗ്രൂപ്പിൽ ഒരു ലിങ്ക് പങ്കിടൂ. ലിങ്കിൽ തൊട്ട് ലോഗിൻ ചെയ്ത് ചേരാം.',
        'താമസക്കാരെ കുടുംബാംഗങ്ങൾ സഹിതം കാണാം, അയൽക്കാർ പരസ്പരം അറിയും. എന്ത് കാണിക്കണമെന്ന് ഓരോരുത്തർക്കും തീരുമാനിക്കാം.',
        'അയൽക്കാരെ ഒറ്റ തൊടലിൽ വിളിക്കാം. കമ്മിറ്റിക്ക് അംഗങ്ങളുടെ ലിസ്റ്റ് എപ്പോൾ വേണമെങ്കിലും ഡൗൺലോഡ് ചെയ്യാം.',
        'അറിയിപ്പുകൾ, പരിപാടികൾ, വോട്ടെടുപ്പ്: ഉടൻ വരുന്നു.'] },
      { t: 'കുടുംബ ഗ്രൂപ്പ് എന്തിന് ClanDeck-ൽ വരണം', p: [
        'കുടുംബത്തിന്റെ എല്ലാ ശാഖകളും ഒന്നിക്കട്ടെ: മുത്തശ്ശിമാർ, അമ്മാവന്മാർ, കസിൻസ്, ബന്ധുക്കൾ, പുതിയ തലമുറ.',
        'ഫാമിലി ട്രീയും എല്ലാ അംഗങ്ങളുടെയും കുടുംബങ്ങൾ സഹിതമുള്ള ഡയറക്ടറിയും ഒരിടത്ത്.',
        'പഴയ WhatsApp ചാറ്റുകൾ പോയാലും കുടുംബത്തിന്റെ ചരിത്രം മക്കൾക്കും കൊച്ചുമക്കൾക്കുമായി സുരക്ഷിതം.',
        'പരസ്പരം സ്ക്രാപ്പ് വാളിൽ ആശംസകളും ഫോട്ടോയും ശബ്ദസന്ദേശവും പോസ്റ്റ് ചെയ്യാം.',
        'മറ്റ് നഗരങ്ങളിലും രാജ്യങ്ങളിലും താമസിക്കുന്നവരും ബന്ധത്തിൽ തുടരും, ആരും വിട്ടുപോകില്ല.',
        'ആർക്ക് എന്ത് കാണാമെന്ന് നിങ്ങൾ തീരുമാനിക്കും: കുടുംബം മാത്രം, കൂട്ടുകാർ മാത്രം, അല്ലെങ്കിൽ എല്ലാവരും.'] },
      { t: 'മറ്റ് ഗ്രൂപ്പുകൾ എന്തിന് ClanDeck-ൽ വരണം', p: [
        'ക്ഷേത്രം, പള്ളി കമ്മിറ്റികൾ, സമുദായ സംഘടനകൾ, സ്കൂൾ-പൂർവവിദ്യാർഥി കൂട്ടായ്മകൾ, ക്ലാസ് ബാച്ചുകൾ, ക്ലബ്ബുകൾ, ഓഫീസുകൾ, സഹകരണ സംഘങ്ങൾ, യൂത്ത്-വനിതാ വിഭാഗങ്ങൾ, ഗ്രാമം, വാർഡ്.',
        'നിങ്ങളുടെ ഗ്രൂപ്പിനുള്ള തയ്യാറായ ടെംപ്ലേറ്റ് തിരഞ്ഞെടുക്കൂ. പേര്, ലോഗോ, ഭാരവാഹികൾ, അംഗങ്ങൾ എല്ലാം ഒരുങ്ങും.',
        'ആർക്കും പേജ് തുടങ്ങാം. രണ്ട് മിനിറ്റ് മതി, സാങ്കേതിക അറിവ് വേണ്ട.',
        'അഡ്മിന് ഭാരവാഹികൾക്ക് പ്രത്യേക അനുമതി നൽകി ജോലി പങ്കിടാം.',
        'അംഗങ്ങളുടെ ലിസ്റ്റ് ആർക്ക് കാണാമെന്ന് തിരഞ്ഞെടുക്കാം: പൊതു, ലോഗിൻ ചെയ്തവർ, അംഗങ്ങൾ മാത്രം. ആര് ചേരണമെന്ന് അംഗീകരിക്കാം.',
        'വർഷങ്ങൾക്കു ശേഷവും അംഗങ്ങൾക്ക് പരസ്പരം കണ്ടെത്താം, ഡയറക്ടറി ഒരിടത്ത് തന്നെയുണ്ട്.'] },
    ],
    startPage: 'നിങ്ങളുടെ ഗ്രൂപ്പ് പേജ് തുടങ്ങൂ',
    getT: 'ചേരുമ്പോൾ നിങ്ങൾക്ക് കിട്ടുന്നത്',
    get: ['ചേരാൻ സൗജന്യം', 'ഫോണിൽ പ്രവർത്തിക്കും, ആപ്പ് ഇൻസ്റ്റാൾ വേണ്ട', 'English, മലയാളം, हिन्दी', 'അച്ഛനമ്മമാർ, മക്കൾ, ബന്ധുക്കൾ ഉൾപ്പെടെ ഫാമിലി ട്രീ', 'ഫോട്ടോ, GIF, ശബ്ദം, കൈയെഴുത്ത് സഹിതം സ്ക്രാപ്പ് വാൾ', 'വാളിൽ എന്ത് വരണമെന്ന് നിങ്ങൾ അംഗീകരിക്കും, മറുപടികൾ പൊതുവോ സ്വകാര്യമോ ആകാം', 'ഗ്രൂപ്പുകളും സ്വകാര്യ ചാറ്റും', '17 തരം ഗ്രൂപ്പുകൾക്ക് തയ്യാറായ ടെംപ്ലേറ്റുള്ള പേജുകൾ', 'ഒറ്റ ലിങ്കിൽ പേജ് WhatsApp-ൽ പങ്കിടാം', '12 ഭാഷകളിൽ പ്രമുഖ പത്രങ്ങളിലെ പുതിയ വാർത്ത', 'കുടുംബത്തിന്റെ ഫോട്ടോയും വീഡിയോയും', 'നിങ്ങളുടെ പ്രൊഫൈൽ ആർക്ക് കാണാമെന്ന് തിരഞ്ഞെടുക്കാം: പൊതു, കുടുംബം, സ്വകാര്യം'],
    usedIn: 'ഉപയോഗിക്കുന്ന രാജ്യങ്ങൾ', says: 'അംഗങ്ങൾ പറയുന്നത്',
    stepsT: 'മൂന്ന് ഘട്ടത്തിൽ തുടങ്ങാം',
    steps: [['1', 'അക്കൗണ്ട് തുടങ്ങൂ', 'സൗജന്യം, ഒരു മിനിറ്റ് മതി.'], ['2', 'കുടുംബത്തെ ചേർക്കൂ, അല്ലെങ്കിൽ പേജ് തുടങ്ങൂ', 'ബന്ധുക്കളെ ചേർക്കൂ, അല്ലെങ്കിൽ ഗ്രൂപ്പിന്റെ ടെംപ്ലേറ്റ് തിരഞ്ഞെടുക്കൂ.'], ['3', 'WhatsApp-ൽ ലിങ്ക് പങ്കിടൂ', 'നിങ്ങളുടെ ആളുകൾ ലിങ്കിൽ തൊട്ട് ചേരും.']],
    privacy: 'നിങ്ങളുടെ വിവരങ്ങൾ നിങ്ങളുടേത് തന്നെ. പ്രൊഫൈലും കുടുംബവും ആർക്ക് കാണാമെന്ന് നിങ്ങൾ തീരുമാനിക്കും.',
    final: 'നിങ്ങളുടെ ആളുകളെ ഒന്നിപ്പിക്കാൻ തയ്യാറാണോ?',
  },
  hi: {
    h1: 'आपका परिवार और आपके सभी समूह, एक ही जगह।',
    sub: 'फ़ैमिली ट्री, स्क्रैप वॉल, ग्रुप, पेज और ख़बरें। मुफ़्त, और फ़ोन पर आसान।',
    chips: ['जुड़ना मुफ़्त', 'फ़ोन पर चलता है', 'English · മലയാളം · हिन्दी'],
    join: 'मुफ़्त खाता बनाएँ', login: 'मेरा खाता पहले से है',
    nMembers: 'सदस्य जुड़े', nPeople: 'फ़ैमिली ट्री में लोग', nPages: 'ग्रुप पेज', nCountries: 'देश',
    insideT: 'ClanDeck में क्या-क्या है',
    inside: [
      ['🌳', 'फ़ैमिली ट्री', 'माता-पिता, बच्चे और रिश्तेदार जोड़ें और देखें कि सब कैसे जुड़े हैं।'],
      ['💬', 'स्क्रैप वॉल', 'परिवार और दोस्तों के संदेश, फ़ोटो, GIF, आवाज़ और हाथ की लिखावट। क्या दिखे, यह आप तय करें।'],
      ['👥', 'ग्रुप और चैट', 'रिश्तेदारों और दोस्तों से ग्रुप और निजी चैट में जुड़े रहें।'],
      ['📄', 'ग्रुप के लिए पेज', 'रेज़िडेंट्स एसोसिएशन, मंदिर, स्कूल, क्लास, क्लब आदि के लिए डिजिटल डायरेक्टरी।'],
      ['📰', 'अपनी भाषा में ख़बरें', '12 भारतीय भाषाओं में प्रमुख अख़बारों की ताज़ा सुर्खियाँ।'],
      ['🎬', 'फ़ोटो और वीडियो', 'परिवार की तस्वीरें और छोटे वीडियो एक सुरक्षित जगह।'],
    ],
    forT: 'यह किसके लिए है?',
    tabs: ['रेज़िडेंट्स एसोसिएशन', 'पारिवारिक ग्रुप', 'स्कूल, मंदिर, क्लब आदि'],
    why: [
      { t: 'रेज़िडेंट्स एसोसिएशन को ClanDeck पर क्यों होना चाहिए', p: [
        'हर घर और परिवार की डिजिटल डायरेक्टरी, हमेशा अपडेट। पुरानी सूचियाँ और WhatsApp फ़ाइलें ढूँढने की ज़रूरत नहीं।',
        'अध्यक्ष, सचिव और कोषाध्यक्ष साफ़ दिखते हैं, और वे पेज चलाने का काम बाँट सकते हैं।',
        'फ़ोन नंबर के साथ सदस्य जोड़ें और WhatsApp ग्रुप में एक लिंक भेजें। लोग लिंक दबाकर लॉग इन करें और जुड़ें।',
        'निवासी अपने परिवार के सदस्यों के साथ दिखते हैं, पड़ोसी एक-दूसरे को जानते हैं। क्या दिखे, यह हर कोई तय करता है।',
        'पड़ोसी को एक टैप में कॉल करें। समिति कभी भी सदस्यों की सूची डाउनलोड कर सकती है।',
        'सूचनाएँ, कार्यक्रम और पोल: जल्द आ रहे हैं।'] },
      { t: 'पारिवारिक ग्रुप को ClanDeck पर क्यों होना चाहिए', p: [
        'परिवार की सभी शाखाएँ एक साथ: दादा-दादी, चाचा-मामा, कज़िन, ससुराल और नई पीढ़ी।',
        'फ़ैमिली ट्री और सभी सदस्यों की परिवारों सहित डायरेक्टरी एक जगह।',
        'पुराने WhatsApp चैट चले जाएँ तब भी परिवार का इतिहास बच्चों और पोते-पोतियों के लिए सुरक्षित।',
        'एक-दूसरे की स्क्रैप वॉल पर शुभकामनाएँ, फ़ोटो और आवाज़ भेजें।',
        'दूसरे शहरों और देशों में रहने वाले भी जुड़े रहते हैं, कोई छूटता नहीं।',
        'कौन क्या देखे, यह आप तय करें: सिर्फ़ परिवार, सिर्फ़ दोस्त, या सब।'] },
      { t: 'दूसरे ग्रुप को ClanDeck पर क्यों होना चाहिए', p: [
        'मंदिर, चर्च और मस्जिद समितियाँ, सामुदायिक संगठन, स्कूल और पूर्व छात्र समूह, क्लास बैच, क्लब, दफ़्तर, सहकारी समितियाँ, युवा और महिला विंग, गाँव और वार्ड।',
        'अपने ग्रुप का तैयार टेम्पलेट चुनें। नाम, लोगो, पदाधिकारी और सदस्य आपके लिए तैयार होंगे।',
        'कोई भी पेज शुरू कर सकता है। लगभग दो मिनट, तकनीकी जानकारी नहीं चाहिए।',
        'एडमिन पदाधिकारियों को अलग अनुमति देकर काम बाँट सकता है।',
        'सदस्य सूची कौन देखे, चुनें: सबके लिए, लॉग इन लोग, या सिर्फ़ सदस्य। कौन जुड़े, यह आप मंज़ूर करें।',
        'सालों बाद भी सदस्य एक-दूसरे को ढूँढ पाते हैं, क्योंकि डायरेक्टरी एक ही जगह है।'] },
    ],
    startPage: 'अपना ग्रुप पेज शुरू करें',
    getT: 'जुड़ने पर आपको क्या मिलता है',
    get: ['जुड़ना मुफ़्त', 'फ़ोन पर चलता है, ऐप इंस्टॉल नहीं करना', 'English, മലയാളം और हिन्दी', 'माता-पिता, बच्चे और रिश्तेदारों के साथ फ़ैमिली ट्री', 'फ़ोटो, GIF, आवाज़ और लिखावट के साथ स्क्रैप वॉल', 'आपकी वॉल पर क्या आए, यह आप मंज़ूर करते हैं, जवाब सार्वजनिक या निजी हो सकते हैं', 'ग्रुप और निजी चैट', '17 तरह के ग्रुप के लिए तैयार टेम्पलेट वाले पेज', 'एक लिंक से पेज WhatsApp पर शेयर करें', '12 भाषाओं में प्रमुख अख़बारों की ताज़ा ख़बरें', 'परिवार के फ़ोटो और वीडियो', 'आपकी प्रोफ़ाइल कौन देखे, यह आप चुनें: सबके लिए, परिवार या निजी'],
    usedIn: 'इन देशों में उपयोग', says: 'सदस्य क्या कहते हैं',
    stepsT: 'तीन कदम में शुरू करें',
    steps: [['1', 'खाता बनाएँ', 'मुफ़्त है और एक मिनट लगता है।'], ['2', 'परिवार जोड़ें या पेज शुरू करें', 'रिश्तेदार जोड़ें, या अपने ग्रुप का टेम्पलेट चुनें।'], ['3', 'WhatsApp पर लिंक शेयर करें', 'आपके लोग लिंक दबाकर जुड़ेंगे।']],
    privacy: 'आपकी जानकारी आपकी ही रहती है। आपकी प्रोफ़ाइल और परिवार कौन देखे, यह आप तय करते हैं।',
    final: 'अपने लोगों को जोड़ने के लिए तैयार हैं?',
  },
};

const CSS = `
.lpi { font-family: Arial, Helvetica, sans-serif; background: #f7f4ef; color: #1a1a1a; padding: 32px 16px 48px; }
.lpi * { box-sizing: border-box; font-family: inherit; }
.lpi-in { max-width: 1040px; margin: 0 auto; }
.lpi h2 { font-size: 24px; margin: 0 0 16px; text-align: center; }
.lpi-sec { margin-top: 48px; }
.lpi-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.lpi-logo { height: 46px; width: auto; object-fit: contain; display: block; }
.lpi-langs { display: flex; gap: 6px; flex-wrap: wrap; }
.lpi-lang { min-height: 36px; padding: 6px 12px; border-radius: 999px; border: 1px solid #d8c5a3; background: #fff; cursor: pointer; font-size: 13px; }
.lpi-lang[aria-pressed="true"] { background: #1a1a1a; color: #fff; border-color: #1a1a1a; }
.lpi-hero { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: 40px; align-items: center; padding: 28px 0 8px; }
.lpi-hero h1 { font-size: 36px; line-height: 44px; margin: 0 0 12px; }
.lpi-hero p.sub { margin: 0 0 22px; color: #555; font-size: 17px; line-height: 26px; max-width: 520px; }
.lpi-btns { display: flex; gap: 10px; flex-wrap: wrap; }
.lpi-btn { min-height: 48px; padding: 12px 22px; border-radius: 999px; border: none; background: #1a1a1a; color: #fff; font-weight: 700; font-size: 15px; cursor: pointer; }
.lpi-btn.light { background: #fff; color: #1a1a1a; border: 1px solid #d8c5a3; }
.lpi-points { display: flex; gap: 8px 16px; flex-wrap: wrap; margin-top: 18px; font-size: 13px; color: #555; }
.lpi-points span::before { content: '✓ '; color: #1f8f4a; font-weight: 700; }
.lpi-formcard { background: #fff; border: 1px solid #e9e2d6; border-radius: 18px; padding: 28px 22px; box-shadow: 0 8px 28px rgba(60, 45, 20, 0.08); scroll-margin-top: 12px; }
.lpi-formcard .form-container { margin: 0 auto; }
.lpi-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.lpi-stat { background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 18px 10px; text-align: center; }
.lpi-stat b { display: block; font-size: 32px; color: #1a1a1a; }
.lpi-stat span { font-size: 13px; color: #666; }
.lpi-chips { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; margin-top: 12px; font-size: 13px; color: #666; align-items: center; }
.lpi-chip { background: #f3efe6; border-radius: 999px; padding: 3px 12px; }
.lpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 14px; }
.lpi-card { background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 18px; }
.lpi-card .ic { font-size: 28px; }
.lpi-card h3 { margin: 6px 0 4px; font-size: 17px; }
.lpi-card p { margin: 0; color: #555; font-size: 14px; line-height: 21px; }
.lpi-tabs { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-bottom: 14px; }
.lpi-tab { min-height: 44px; padding: 10px 18px; border-radius: 999px; border: 1px solid #d8c5a3; background: #fff; cursor: pointer; font-weight: 700; font-size: 14px; }
.lpi-tab[aria-selected="true"] { background: #1a1a1a; color: #fff; border-color: #1a1a1a; }
.lpi-why { background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 22px; }
.lpi-why h3 { margin: 0 0 12px; font-size: 20px; }
.lpi-why ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.lpi-why li { display: flex; gap: 10px; font-size: 15px; line-height: 22px; }
.lpi-why li::before { content: '✓'; color: #1f8f4a; font-weight: 700; flex-shrink: 0; }
.lpi-get { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 8px 24px; background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 20px; }
.lpi-get div { display: flex; gap: 10px; font-size: 14.5px; line-height: 21px; }
.lpi-get div::before { content: '✓'; color: #1f8f4a; font-weight: 700; flex-shrink: 0; }
.lpi-quote { background: #fffefb; border: 1px solid #e9e2d6; border-radius: 14px; padding: 22px; max-width: 640px; margin: 0 auto; text-align: center; }
.lpi-quote q { display: block; font-size: 18px; line-height: 28px; font-style: italic; }
.lpi-quote cite { display: block; margin-top: 10px; font-size: 13px; color: #666; font-style: normal; }
.lpi-dots { display: flex; gap: 6px; justify-content: center; margin-top: 12px; }
.lpi-dot { width: 12px; height: 12px; border-radius: 99px; border: none; background: #d8c5a3; cursor: pointer; padding: 0; }
.lpi-dot[aria-current="true"] { background: #1a1a1a; }
.lpi-steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
.lpi-step .n { width: 36px; height: 36px; border-radius: 99px; background: #c9ad83; color: #1a1a1a; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-bottom: 8px; }
.lpi-final { text-align: center; margin-top: 48px; padding: 28px 16px; border-radius: 14px; background: #1a1a1a; color: #fff; }
.lpi-final h2 { color: #fff; }
.lpi-final .lpi-btn { background: #c9ad83; color: #1a1a1a; }
.lpi-priv { text-align: center; margin: 18px 0 0; font-size: 13px; color: #666; }
@media (max-width: 860px) { .lpi-hero { grid-template-columns: minmax(0, 1fr); gap: 24px; text-align: center; } .lpi-hero p.sub { margin-left: auto; margin-right: auto; } .lpi-btns, .lpi-points { justify-content: center; } .lpi-logo { height: 40px; } }
@media (max-width: 600px) { .lpi-hero h1 { font-size: 26px; line-height: 33px; } .lpi h2 { font-size: 21px; } .lpi { padding-top: 18px; } }
`;

export default function LandingInfo({ api, logo, form, onJoin, onLogin }) {
  const [lang, setLang] = useState(() => { try { const l = localStorage.getItem('clandeck_lang'); return TXT[l] ? l : 'en'; } catch { return 'en'; } });
  const [data, setData] = useState(null);
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState(0);
  const X = TXT[lang];
  useEffect(() => { let dead = false; fetch(`${api}/api/public/landing`).then((r) => r.json()).then((j) => { if (!dead && j && j.success) setData(j); }).catch(() => {}); return () => { dead = true; }; }, [api]);
  const quotes = data ? data.testimonials : [];
  useEffect(() => { if (quotes.length < 2) return undefined; const t = setInterval(() => setQ((i) => (i + 1) % quotes.length), 7000); return () => clearInterval(t); }, [quotes.length]);
  const pick = (l) => { setLang(l); try { localStorage.setItem('clandeck_lang', l); } catch { /* ignore */ } };
  const fmt = (n) => new Intl.NumberFormat(lang === 'en' ? 'en-IN' : lang).format(n);
  // only real, non-zero numbers; "countries" needs at least two to be worth saying
  const stats = data ? [
    [data.members, X.nMembers], [data.people, X.nPeople], [data.pages, X.nPages], [data.countries.length >= 2 ? data.countries.length : 0, X.nCountries],
  ].filter(([n]) => n > 0) : [];
  // go to the sign-in card (it sits in the first screen, so on a phone it is just under the headline)
  const toTop = (fn) => () => {
    fn();
    try { setTimeout(() => { const f = document.getElementById('lp-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); } catch { /* ignore */ }
  };
  const why = X.why[tab];

  return (
    <section className="lpi" id="clandeck-about" aria-label="About ClanDeck">
      <style>{CSS}</style>
      <div className="lpi-in">
        <div className="lpi-bar">
          {logo && <img src={logo} alt="ClanDeck" className="lpi-logo" />}
          <div className="lpi-langs" role="group" aria-label="Language">
            {LANGS.map(([c, n]) => <button key={c} type="button" className="lpi-lang" aria-pressed={lang === c} onClick={() => pick(c)}>{n}</button>)}
          </div>
        </div>

        <div className="lpi-hero">
          <div>
            <h1>{X.h1}</h1>
            <p className="sub">{X.sub}</p>
            <div className="lpi-btns">
              <button type="button" className="lpi-btn" onClick={toTop(onJoin)}>{X.join}</button>
              <button type="button" className="lpi-btn light" onClick={toTop(onLogin)}>{X.login}</button>
            </div>
            <div className="lpi-points">{X.chips.map((c) => <span key={c}>{c}</span>)}</div>
          </div>
          <div className="lpi-formcard" id="lp-form">{form}</div>
        </div>

        {stats.length > 0 && (
          <div className="lpi-sec">
            <div className="lpi-stats">{stats.map(([n, l]) => <div className="lpi-stat" key={l}><b>{fmt(n)}</b><span>{l}</span></div>)}</div>
            {data.countries.length >= 2 && <div className="lpi-chips"><span>{X.usedIn}:</span>{data.countries.slice(0, 12).map((c) => <span className="lpi-chip" key={c.name}>{c.name}</span>)}</div>}
          </div>
        )}

        <div className="lpi-sec">
          <h2>{X.insideT}</h2>
          <div className="lpi-grid">{X.inside.map(([ic, t, d]) => <div className="lpi-card" key={t}><div className="ic" aria-hidden="true">{ic}</div><h3>{t}</h3><p>{d}</p></div>)}</div>
        </div>

        <div className="lpi-sec">
          <h2>{X.forT}</h2>
          <div className="lpi-tabs" role="tablist">
            {X.tabs.map((t, i) => <button key={t} type="button" role="tab" className="lpi-tab" aria-selected={tab === i} onClick={() => setTab(i)}>{t}</button>)}
          </div>
          <div className="lpi-why" role="tabpanel">
            <h3>{why.t}</h3>
            <ul>{why.p.map((p) => <li key={p}>{p}</li>)}</ul>
            <div style={{ marginTop: 16 }}><button type="button" className="lpi-btn" onClick={toTop(onJoin)}>{tab === 0 || tab === 2 ? X.startPage : X.join}</button></div>
          </div>
        </div>

        <div className="lpi-sec">
          <h2>{X.getT}</h2>
          <div className="lpi-get">{X.get.map((g) => <div key={g}>{g}</div>)}</div>
        </div>

        {quotes.length > 0 && (
          <div className="lpi-sec">
            <h2>{X.says}</h2>
            <div className="lpi-quote" aria-live="polite">
              <q>{quotes[q % quotes.length].quote}</q>
              <cite>{quotes[q % quotes.length].name}{quotes[q % quotes.length].place ? `, ${quotes[q % quotes.length].place}` : ''}</cite>
            </div>
            {quotes.length > 1 && <div className="lpi-dots">{quotes.map((t, i) => <button key={t.id} type="button" className="lpi-dot" aria-label={`${i + 1}`} aria-current={i === q % quotes.length} onClick={() => setQ(i)} />)}</div>}
          </div>
        )}

        <div className="lpi-sec">
          <h2>{X.stepsT}</h2>
          <div className="lpi-steps">{X.steps.map(([n, t, d]) => <div className="lpi-card lpi-step" key={n}><div className="n">{n}</div><h3>{t}</h3><p>{d}</p></div>)}</div>
        </div>

        <div className="lpi-final">
          <h2>{X.final}</h2>
          <button type="button" className="lpi-btn" onClick={toTop(onJoin)}>{X.join}</button>
        </div>
        <p className="lpi-priv">🔒 {X.privacy}</p>
      </div>
    </section>
  );
}