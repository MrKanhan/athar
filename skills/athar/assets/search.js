/* Athar live search: one page, two engines.
 * On the website, the browser asks about 30 sites whose public APIs answer web pages, and searches 6 sites by name.
 * Served by serve.mjs on your computer, the full check runs: the Sherlock, WhatsMyName and Maigret lists, calibrated.
 * Everything a site returns is inserted as text, links are limited to http(s), and nothing is stored. */
(function () {
  'use strict';

  const GUIDE = 'https://mrkanhan.github.io/athar/athar.md';
  const MAX_BROWSER = 12;
  const MAX_LOCAL = 30;
  const TIMEOUT = 15000;

  const I18N = {
    en: {
      kicker: 'Live search', title: 'Search for a person, live',
      sub: 'Type a name and what you know. Athar works out likely usernames and checks them while you watch.',
      name: 'Name', name_ph: 'e.g. Bill Gates', desc: 'What you know about them',
      desc_ph: 'e.g. Microsoft co-founder, lives in Seattle. Handles such as @thisisbillgates help too.',
      known: 'Usernames you know', known_ph: 'e.g. thisisbillgates, gatesnotes', optional: 'optional',
      lists: 'Sites to check', lists_quick: 'Quick: the Sherlock list, about 430 sites',
      lists_std: 'Standard: all three lists, about 1,100 sites', lists_deep: 'Deep: about 2,400 sites',
      lists_all: 'Everything: about 27,000 sites (slow: about 20 minutes a username)',
      adult: 'Include adult sites', adult_tag: '18+',
      adult_local: 'Adds every adult site in the three lists, about 420, whichever sites you chose above.',
      adult_browser: 'No adult site lets a web page ask it, so only the full search on your computer checks them. The commands below include them.',
      agent_adult: 'Include adult sites.',
      search: 'Search', stop: 'Stop',
      engine_browser: 'Runs in your browser: {n} sites and {m} name searches',
      engine_local: 'Full check on this computer: Sherlock, WhatsMyName and Maigret, calibrated. Every profile found is opened and read',
      note_browser: 'For your own footprint, due diligence and legitimate research. Your browser asks each site directly. There is no Athar server, and nothing is stored.',
      note_local: 'For your own footprint, due diligence and legitimate research. Every check runs from this computer, and nothing is stored.',
      need_input: 'Type a name or at least one username.',
      variants: 'Usernames to check', variants_hint: 'Worked out from what you typed. Remove any that are wrong, or add your own.',
      variants_none: 'Type a name to see likely usernames.', add: 'Add', add_ph: 'another username', remove: 'Remove {u}',
      translit: 'The Latin spelling was guessed from the Arabic script. Add the spellings the person uses for better results.',
      loading: 'Loading the site lists…', checking: 'Checked {n} of {total}', found_n: '{n} found', possible_n: '{n} possible, being checked', eta: 'about {t} left',
      done: 'Finished in {t}', stopped: 'Stopped. These are the results so far.', failed: 'The search stopped: {msg}',
      lost: 'Lost the connection to serve.mjs. Is it still running?',
      accounts: 'Accounts found', accounts_none: 'No accounts found yet.',
      accounts_empty: 'None of these usernames has an account on the sites checked.',
      people: 'People with this name', people_sub: 'Found by searching for the name on {sites}.',
      people_none: 'No one with exactly this name on {sites}.',
      all: 'All', high: 'High', medium: 'Medium', low: 'Low', unverified: 'Not verified', checking_hit: 'checking…',
      why_name: 'name matches', why_name_part: 'part of the name matches', why_known: 'a username you gave',
      why_kw: 'mentions “{w}”', why_none: 'nothing ties it to your description yet', why_open: 'open the page to see who it is',
      open: 'Open', copy: 'Copy link', copy_short: 'Copy', copied: 'Copied', linked: 'Linked accounts:',
      st_followers: 'followers', st_posts: 'posts', st_repos: 'repositories', st_karma: 'karma', st_games: 'games',
      st_rating: 'rating', st_packages: 'packages', st_models: 'models', st_points: 'points',
      missing: 'Not found: {n}', limited: 'Could not check: {n}',
      limited_hint: 'Rate-limited, blocked or timed out. Try these again later.',
      dropped: '{n} possible hits were dropped by calibration: those sites also “find” made-up names.',
      manual: 'Check these by hand', manual_sub: 'These networks hide profiles from automated checks. Each link opens in a new tab.',
      by_name: 'By name', more: 'Show all ({n})',
      deeper: 'Go deeper: over 1,000 sites, up to 27,000',
      deeper_sub: 'A web page can only ask the sites that allow it. The full check runs on your computer with Node.js 18.3 or newer, and needs no install.',
      deeper_serve: 'This search, with every site', deeper_cli: 'Or a CSV from the command line',
      deeper_agent: 'Or let your AI agent do everything, with verification and a report',
      agent_name: 'Read {guide} and follow it to find the online accounts of {name}.', agent_desc: 'What I know: {desc}',
      agent_users: 'They may use: {users}.', download: 'Download',
      identity: 'Looking the name up on Wikidata…',
      who: 'Who this may be',
      who_sub: 'Well-known people with this name on Wikidata, with the accounts published for them. Only public figures are there.',
      who_best: 'Best match',
      who_fame: 'You gave no description, so the best-known person with this name was picked. Make sure it is the one you mean.',
      who_unsure: 'Nothing in your description points to one of them, so their accounts were not added to the search.',
      who_tie: 'Your description fits more than one of them, so the best-known was picked. Make sure it is the one you mean.',
      who_accounts: 'Accounts listed:', who_wiki: 'Wikipedia', who_wd: 'Wikidata',
      why_wikidata: 'listed on Wikidata for {w}', why_linked: 'linked from {w}', chip_wd: 'From Wikidata',
      round2: 'Also checking usernames from linked accounts: {users}', manual_found: 'found',
      read_n: '{n} profiles read',
      dossier: 'What the profiles say',
      dossier_sub: 'Put together from the {n} accounts rated high or medium. Open a profile yourself before you rely on it.',
      d_names: 'Names', d_places: 'Places', d_orgs: 'Work', d_webs: 'Websites', d_users: 'Usernames', d_photos: 'Photos',
      networks: 'Main social networks',
      networks_sub: 'Checked automatically for every username. A tick is an account that answered. A crossed-out name has no such account. A question mark means the network turned the automated check away, or answered without showing a profile, so its link is the only way to know.',
      net_none: 'no account with this username', net_refused: 'the automated check was turned away', net_wait: 'being checked',
      net_unsure: 'the page answered but showed no profile',
      jump: 'Jump to', j_search: 'Search', j_summary: 'Summary', j_accounts: 'Accounts', j_who: 'Who', j_people: 'People', j_networks: 'Networks',
      find_ph: 'Find a site, name or username', find_none: 'No account here matches “{q}”.',
    },
    ar: {
      kicker: 'بحث مباشر', title: 'ابحث عن شخص مباشرةً',
      sub: 'اكتب اسمًا وما تعرفه عن صاحبه. يستنتج أثر أسماء المستخدمين المحتملة ويفحصها أمامك.',
      name: 'الاسم', name_ph: 'مثال: Bill Gates', desc: 'ما تعرفه عنه',
      desc_ph: 'مثال: شريك مؤسس لمايكروسوفت ويعيش في سياتل. المعرّفات مثل @thisisbillgates تساعد أيضًا.',
      known: 'أسماء مستخدمين تعرفها', known_ph: 'مثال: thisisbillgates, gatesnotes', optional: 'اختياري',
      lists: 'المواقع المراد فحصها', lists_quick: 'سريع: قائمة Sherlock، نحو 430 موقعًا',
      lists_std: 'قياسي: القوائم الثلاث، نحو 1,100 موقع', lists_deep: 'معمّق: نحو 2,400 موقع',
      lists_all: 'كل شيء: نحو 27,000 موقع (بطيء: نحو 20 دقيقة لكل اسم مستخدم)',
      adult: 'تضمين مواقع البالغين', adult_tag: '18+',
      adult_local: 'يضيف كل مواقع البالغين في القوائم الثلاث، نحو 420 موقعًا، أيًّا كانت المواقع التي اخترتها أعلاه.',
      adult_browser: 'لا يسمح أي موقع للبالغين لصفحة ويب بأن تسأله، لذا لا يفحصها إلا البحث الكامل على جهازك. الأوامر أدناه تتضمنها.',
      agent_adult: 'ضمّن مواقع البالغين.',
      search: 'ابحث', stop: 'إيقاف',
      engine_browser: 'يعمل في متصفحك: {n} موقعًا و{m} عمليات بحث بالاسم',
      engine_local: 'فحص كامل على هذا الجهاز: Sherlock وWhatsMyName وMaigret مع المعايرة. يُفتح كل ملف شخصي يُعثر عليه ويُقرأ',
      note_browser: 'لفحص بصمتك الرقمية والتحقق الواجب والبحث المشروع. يتصل متصفحك بكل موقع مباشرةً. لا يوجد خادم لأثر، ولا يُحفظ شيء.',
      note_local: 'لفحص بصمتك الرقمية والتحقق الواجب والبحث المشروع. تجري كل الفحوص من هذا الجهاز، ولا يُحفظ شيء.',
      need_input: 'اكتب اسمًا أو اسم مستخدم واحدًا على الأقل.',
      variants: 'أسماء المستخدمين المراد فحصها', variants_hint: 'مستنتجة مما كتبته. احذف الخاطئ منها أو أضف أسماءك.',
      variants_none: 'اكتب اسمًا لترى أسماء المستخدمين المحتملة.', add: 'إضافة', add_ph: 'اسم مستخدم آخر', remove: 'حذف {u}',
      translit: 'خُمّنت الكتابة اللاتينية من الحروف العربية. أضف التهجئات التي يستخدمها الشخص لنتائج أفضل.',
      loading: 'جارٍ تحميل قوائم المواقع…', checking: 'فُحص {n} من {total}', found_n: 'وُجد {n}', possible_n: '{n} محتملة قيد التحقق', eta: 'يتبقى نحو {t}',
      done: 'انتهى في {t}', stopped: 'توقف البحث. هذه هي النتائج حتى الآن.', failed: 'توقف البحث: {msg}',
      lost: 'انقطع الاتصال بـ serve.mjs. هل ما زال يعمل؟',
      accounts: 'الحسابات التي وُجدت', accounts_none: 'لم يُعثر على حسابات بعد.',
      accounts_empty: 'لا يملك أيٌّ من أسماء المستخدمين هذه حسابًا في المواقع التي فُحصت.',
      people: 'أشخاص بهذا الاسم', people_sub: 'وُجدوا بالبحث عن الاسم في {sites}.',
      people_none: 'لا أحد بهذا الاسم تمامًا في {sites}.',
      all: 'الكل', high: 'عالية', medium: 'متوسطة', low: 'منخفضة', unverified: 'غير متحقَّق', checking_hit: 'جارٍ التحقق…',
      why_name: 'الاسم مطابق', why_name_part: 'جزء من الاسم مطابق', why_known: 'اسم مستخدم ذكرته',
      why_kw: 'يذكر «{w}»', why_none: 'لا شيء يربطه بوصفك بعد', why_open: 'افتح الصفحة لترى صاحبها',
      open: 'فتح', copy: 'نسخ الرابط', copy_short: 'نسخ', copied: 'تم النسخ', linked: 'حسابات مرتبطة:',
      st_followers: 'متابِع', st_posts: 'منشور', st_repos: 'مستودع', st_karma: 'نقطة كارما', st_games: 'مباراة',
      st_rating: 'تصنيف', st_packages: 'حزمة', st_models: 'نموذج', st_points: 'نقطة',
      missing: 'غير موجود: {n}', limited: 'تعذّر الفحص: {n}',
      limited_hint: 'تجاوز حد الطلبات أو حظر أو انتهاء المهلة. أعد المحاولة لاحقًا.',
      dropped: 'استُبعدت {n} نتائج محتملة بالمعايرة: هذه المواقع «تجد» أسماء مختلقة أيضًا.',
      manual: 'افحص هذه يدويًا', manual_sub: 'تخفي هذه الشبكات الملفات الشخصية عن الفحص الآلي. يُفتح كل رابط في علامة تبويب جديدة.',
      by_name: 'بالاسم', more: 'عرض الكل ({n})',
      deeper: 'تعمّق أكثر: أكثر من 1,000 موقع، حتى 27,000',
      deeper_sub: 'لا تستطيع صفحة الويب أن تسأل إلا المواقع التي تسمح بذلك. يعمل الفحص الكامل على جهازك مع Node.js 18.3 أو أحدث، دون أي تثبيت.',
      deeper_serve: 'هذا البحث نفسه، بكل المواقع', deeper_cli: 'أو ملف CSV من سطر الأوامر',
      deeper_agent: 'أو دع وكيل الذكاء الاصطناعي يتولى كل شيء، مع التحقق وتقرير',
      agent_name: 'اقرأ {guide} واتبع التعليمات للعثور على حسابات {name} على الإنترنت.', agent_desc: 'ما أعرفه: {desc}',
      agent_users: 'قد يستخدم: {users}.', download: 'تنزيل',
      identity: 'جارٍ البحث عن الاسم في ويكي بيانات…',
      who: 'من قد يكون',
      who_sub: 'أشخاص معروفون بهذا الاسم في ويكي بيانات، مع الحسابات المنشورة لهم. لا يوجد هناك إلا المشاهير.',
      who_best: 'أفضل تطابق',
      who_fame: 'لم تكتب وصفًا، لذا اختير أشهر شخص بهذا الاسم. تأكد أنه الشخص الذي تقصده.',
      who_unsure: 'لا شيء في وصفك يشير إلى أحدهم، لذا لم تُضف حساباتهم إلى البحث.',
      who_tie: 'وصفك ينطبق على أكثر من واحد منهم، لذا اختير الأشهر. تأكد أنه الشخص الذي تقصده.',
      who_accounts: 'الحسابات المدرجة:', who_wiki: 'ويكيبيديا', who_wd: 'ويكي بيانات',
      why_wikidata: 'مدرج في ويكي بيانات لـ {w}', why_linked: 'مرتبط من {w}', chip_wd: 'من ويكي بيانات',
      round2: 'يجري أيضًا فحص أسماء مستخدمين من الحسابات المرتبطة: {users}', manual_found: 'وُجد',
      read_n: 'قُرئ {n} من الملفات الشخصية',
      dossier: 'ما تقوله الملفات الشخصية',
      dossier_sub: 'جُمع من الحسابات ذات الثقة العالية أو المتوسطة وعددها {n}. افتح الملف الشخصي بنفسك قبل الاعتماد عليه.',
      d_names: 'الأسماء', d_places: 'الأماكن', d_orgs: 'العمل', d_webs: 'المواقع', d_users: 'أسماء المستخدمين', d_photos: 'الصور',
      networks: 'شبكات التواصل الرئيسية',
      networks_sub: 'تُفحص تلقائيًا لكل اسم مستخدم. علامة الصح تعني حسابًا استجاب. الاسم المشطوب يعني أنه لا يوجد حساب. علامة الاستفهام تعني أن الشبكة رفضت الفحص الآلي أو أجابت دون أن تُظهر ملفًا شخصيًا، فلا سبيل للتأكد إلا بفتح رابطها.',
      net_none: 'لا يوجد حساب بهذا الاسم', net_refused: 'رُفض الفحص الآلي', net_wait: 'قيد الفحص',
      net_unsure: 'أجابت الصفحة لكنها لم تُظهر ملفًا شخصيًا',
      jump: 'انتقل إلى', j_search: 'البحث', j_summary: 'الملخص', j_accounts: 'الحسابات', j_who: 'من هو', j_people: 'أشخاص', j_networks: 'الشبكات',
      find_ph: 'ابحث عن موقع أو اسم أو اسم مستخدم', find_none: 'لا يوجد هنا حساب يطابق «{q}».',
    },
    ckb: {
      kicker: 'گەڕانی ڕاستەوخۆ', title: 'بە ڕاستەوخۆ بەدوای کەسێکدا بگەڕێ',
      sub: 'ناوێک و ئەوەی دەیزانیت بنووسە. ئاسەوار ناوە بەکارهێنەرە گونجاوەکان دەدۆزێتەوە و لەبەردەمتدا دەیانپشکنێت.',
      name: 'ناو', name_ph: 'نموونە: Bill Gates', desc: 'ئەوەی دەربارەی دەیزانیت',
      desc_ph: 'نموونە: هاوبنیاتنەری مایکرۆسۆفت، لە سیاتڵ دەژی. ناسناوی وەک @thisisbillgates یارمەتیش دەدات.',
      known: 'ناوی بەکارهێنەر کە دەیزانیت', known_ph: 'نموونە: thisisbillgates, gatesnotes', optional: 'ئارەزوومەندانە',
      lists: 'ماڵپەڕەکانی پشکنین', lists_quick: 'خێرا: لیستی Sherlock، نزیکەی 430 ماڵپەڕ',
      lists_std: 'ئاسایی: هەر سێ لیستەکە، نزیکەی 1,100 ماڵپەڕ', lists_deep: 'قووڵ: نزیکەی 2,400 ماڵپەڕ',
      lists_all: 'هەموو: نزیکەی 27,000 ماڵپەڕ (هێواش: نزیکەی 20 خولەک بۆ هەر ناوێکی بەکارهێنەر)',
      adult: 'ماڵپەڕەکانی گەورەساڵان لەخۆبگرە', adult_tag: '18+',
      adult_local: 'هەموو ماڵپەڕەکانی گەورەساڵان لە سێ لیستەکەدا زیاد دەکات، نزیکەی 420، هەر ماڵپەڕێک بێت کە لە سەرەوە هەڵتبژاردووە.',
      adult_browser: 'هیچ ماڵپەڕێکی گەورەساڵان ڕێگە نادات پەڕەیەکی وێب لێی بپرسێت، بۆیە تەنها گەڕانی تەواو لەسەر کۆمپیوتەرەکەت دەیانپشکنێت. فەرمانەکانی خوارەوە لەخۆیان دەگرن.',
      agent_adult: 'ماڵپەڕەکانی گەورەساڵانیش لەخۆبگرە.',
      search: 'بگەڕێ', stop: 'ڕاگرتن',
      engine_browser: 'لە وێبگەڕەکەتدا کار دەکات: {n} ماڵپەڕ و {m} گەڕان بە ناو',
      engine_local: 'پشکنینی تەواو لەسەر ئەم کۆمپیوتەرە: Sherlock و WhatsMyName و Maigret لەگەڵ ڕێکخستن. هەر پرۆفایلێک بدۆزرێتەوە دەکرێتەوە و دەخوێنرێتەوە',
      note_browser: 'بۆ پشکنینی شوێنپێی دیجیتاڵی خۆت، لێکۆڵینەوەی پێویست و توێژینەوەی ڕەوا. وێبگەڕەکەت ڕاستەوخۆ لە هەر ماڵپەڕێک دەپرسێت. ئاسەوار هیچ ڕاژەکارێکی نییە و هیچ شتێک پاشەکەوت ناکرێت.',
      note_local: 'بۆ پشکنینی شوێنپێی دیجیتاڵی خۆت، لێکۆڵینەوەی پێویست و توێژینەوەی ڕەوا. هەموو پشکنینەکان لەم کۆمپیوتەرەوە دەکرێن و هیچ شتێک پاشەکەوت ناکرێت.',
      need_input: 'ناوێک یان لانیکەم یەک ناوی بەکارهێنەر بنووسە.',
      variants: 'ناوە بەکارهێنەرەکانی پشکنین', variants_hint: 'لەوەی نووسیوتە دەرهێنراون. هەڵەکان لابەرە یان هی خۆت زیاد بکە.',
      variants_none: 'ناوێک بنووسە بۆ بینینی ناوە بەکارهێنەرە گونجاوەکان.', add: 'زیادکردن', add_ph: 'ناوێکی تری بەکارهێنەر', remove: 'لابردنی {u}',
      translit: 'ڕێنووسی لاتینی لە پیتە عەرەبییەکانەوە مەزەندە کرا. بۆ ئەنجامی باشتر ئەو ڕێنووسانە زیاد بکە کە کەسەکە بەکاریان دەهێنێت.',
      loading: 'لیستی ماڵپەڕەکان باردەکرێن…', checking: '{n} لە {total} پشکنران', found_n: '{n} دۆزرایەوە', possible_n: '{n} ئەگەری، لە پشکنیندان', eta: 'نزیکەی {t} ماوە',
      done: 'لە {t} تەواو بوو', stopped: 'ڕاگیرا. ئەمانە ئەنجامەکانن تا ئێستا.', failed: 'گەڕانەکە ڕاگیرا: {msg}',
      lost: 'پەیوەندی بە serve.mjs پچڕا. هێشتا کار دەکات؟',
      accounts: 'هەژمارە دۆزراوەکان', accounts_none: 'هێشتا هیچ هەژمارێک نەدۆزراوەتەوە.',
      accounts_empty: 'هیچ کام لەم ناوانە هەژماری لەو ماڵپەڕانەی پشکنران نییە.',
      people: 'کەسانێک بەم ناوە', people_sub: 'بە گەڕان بەدوای ناوەکەدا لە {sites} دۆزرانەوە.',
      people_none: 'لە {sites} کەس بە ڕێک ئەم ناوەی نییە.',
      all: 'هەموو', high: 'بەرز', medium: 'مامناوەند', low: 'نزم', unverified: 'پشتڕاست نەکراوە', checking_hit: 'پشکنین…',
      why_name: 'ناوەکە دەگونجێت', why_name_part: 'بەشێک لە ناوەکە دەگونجێت', why_known: 'ناوێکی بەکارهێنەر کە خۆت نووسیت',
      why_kw: 'باسی «{w}» دەکات', why_none: 'هێشتا هیچ شتێک بە وەسفەکەتەوە نایبەستێتەوە', why_open: 'پەڕەکە بکەرەوە بۆ ئەوەی بزانیت کێیە',
      open: 'کردنەوە', copy: 'کۆپی بەستەر', copy_short: 'کۆپی', copied: 'کۆپی کرا', linked: 'هەژمارە بەستراوەکان:',
      st_followers: 'شوێنکەوتوو', st_posts: 'پۆست', st_repos: 'کۆگا', st_karma: 'کارما', st_games: 'یاری',
      st_rating: 'پلە', st_packages: 'پاکێج', st_models: 'مۆدێل', st_points: 'خاڵ',
      missing: 'نەدۆزرایەوە: {n}', limited: 'نەتوانرا بپشکنرێت: {n}',
      limited_hint: 'سنووردار کراو، بلۆک کراو یان کاتی بەسەرچوو. دواتر دووبارە هەوڵ بدەرەوە.',
      dropped: '{n} ئەنجامی ئەگەری بە ڕێکخستن لابران: ئەو ماڵپەڕانە ناوی دەستکردیش «دەدۆزنەوە».',
      manual: 'ئەمانە بە دەست بپشکنە', manual_sub: 'ئەم تۆڕانە پرۆفایلەکان لە پشکنینی خۆکار دەشارنەوە. هەر بەستەرێک لە بازدەرێکی نوێدا دەکرێتەوە.',
      by_name: 'بە ناو', more: 'پیشاندانی هەموو ({n})',
      deeper: 'قووڵتر بڕۆ: زیاتر لە 1,000 ماڵپەڕ، تا 27,000',
      deeper_sub: 'پەڕەیەکی وێب تەنها دەتوانێت لەو ماڵپەڕانە بپرسێت کە ڕێگە دەدەن. پشکنینی تەواو لەسەر کۆمپیوتەرەکەت بە Node.js 18.3 یان نوێتر کار دەکات و پێویستی بە دامەزراندن نییە.',
      deeper_serve: 'هەمان ئەم گەڕانە، بە هەموو ماڵپەڕەکان', deeper_cli: 'یان فایلێکی CSV لە هێڵی فەرمانەوە',
      deeper_agent: 'یان با بریکاری زیرەکی دەستکردەکەت هەموو شتێک بکات، لەگەڵ پشتڕاستکردنەوە و ڕاپۆرت',
      agent_name: '{guide} بخوێنەرەوە و جێبەجێی بکە بۆ دۆزینەوەی هەژمارە ئۆنلاینەکانی {name}.', agent_desc: 'ئەوەی دەیزانم: {desc}',
      agent_users: 'لەوانەیە ئەمانە بەکاربهێنێت: {users}.', download: 'داگرتن',
      identity: 'گەڕان بەدوای ناوەکە لە ویکیدراوە…',
      who: 'لەوانەیە کێ بێت',
      who_sub: 'کەسانی ناسراو بەم ناوە لە ویکیدراوە، لەگەڵ ئەو هەژمارانەی بۆیان بڵاوکراونەتەوە. تەنها کەسایەتییە گشتییەکان لەوێن.',
      who_best: 'باشترین گونجان',
      who_fame: 'وەسفێکت نەنووسی، بۆیە ناسراوترین کەس بەم ناوە هەڵبژێردرا. دڵنیابە کە ئەو کەسەیە کە مەبەستتە.',
      who_unsure: 'هیچ شتێک لە وەسفەکەتدا ئاماژە بە یەکێکیان ناکات، بۆیە هەژمارەکانیان نەخرانە ناو گەڕانەکە.',
      who_tie: 'وەسفەکەت لە زیاتر لە یەکێکیان دەچێت، بۆیە ناسراوترینیان هەڵبژێردرا. دڵنیابە کە ئەو کەسەیە کە مەبەستتە.',
      who_accounts: 'هەژمارە تۆمارکراوەکان:', who_wiki: 'ویکیپیدیا', who_wd: 'ویکیدراوە',
      why_wikidata: 'لە ویکیدراوە بۆ {w} تۆمارکراوە', why_linked: 'لە {w}ەوە بەستراوە', chip_wd: 'لە ویکیدراوەوە',
      round2: 'هەروەها ناوی بەکارهێنەری هەژمارە بەستراوەکان دەپشکنرێن: {users}', manual_found: 'دۆزرایەوە',
      read_n: '{n} پرۆفایل خوێنرایەوە',
      dossier: 'ئەوەی پرۆفایلەکان دەیڵێن',
      dossier_sub: 'لەو {n} هەژمارەوە کۆکراوەتەوە کە پلەی بەرز یان مامناوەندیان هەیە. پێش ئەوەی پشتی پێ ببەستیت، خۆت پرۆفایلەکە بکەرەوە.',
      d_names: 'ناوەکان', d_places: 'شوێنەکان', d_orgs: 'کار', d_webs: 'ماڵپەڕەکان', d_users: 'ناوە بەکارهێنەرەکان', d_photos: 'وێنەکان',
      networks: 'تۆڕە کۆمەڵایەتییە سەرەکییەکان',
      networks_sub: 'بۆ هەر ناوێکی بەکارهێنەر بە خۆکار دەپشکنرێن. نیشانەی ڕاست واتە هەژمارێک وەڵامی دایەوە. ناوی هێڵ بەسەرداهاتوو واتە هەژمار نییە. نیشانەی پرسیار واتە تۆڕەکە پشکنینی خۆکاری ڕەتکردەوە یان وەڵامی دایەوە بەبێ پیشاندانی پرۆفایل، بۆیە تەنها بە کردنەوەی بەستەرەکەی دەزانرێت.',
      net_none: 'هیچ هەژمارێک بەم ناوە نییە', net_refused: 'پشکنینی خۆکار ڕەتکرایەوە', net_wait: 'لە پشکنیندایە',
      net_unsure: 'پەڕەکە وەڵامی دایەوە بەڵام پرۆفایلی پیشان نەدا',
      jump: 'بچۆ بۆ', j_search: 'گەڕان', j_summary: 'پوختە', j_accounts: 'هەژمارەکان', j_who: 'کێیە', j_people: 'کەسەکان', j_networks: 'تۆڕەکان',
      find_ph: 'بەدوای ماڵپەڕ، ناو یان ناوی بەکارهێنەردا بگەڕێ', find_none: 'هیچ هەژمارێک لێرە لەگەڵ «{q}» ناگونجێت.',
    },
  };

  // ------------------------------------------------------------------------------------------ helpers

  const enc = encodeURIComponent;
  const join = (...a) => a.filter((x) => x && String(x).trim()).join(', ');
  const join2 = (a, b) => [a, b].filter((x) => x && String(x).trim()).join(' ');

  /** An http(s) URL, or null. Protocol-relative and bare-domain links (as some APIs return them) become https. */
  function safeUrl(u, base) {
    if (typeof u !== 'string' || !u.trim()) return null;
    let s = u.trim();
    if (s.startsWith('//')) s = `https:${s}`;
    else if (s.startsWith('/') && base) s = base + s;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s)) s = `https://${s}`;
      else return null;
    }
    try {
      const x = new URL(s);
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null;
    } catch {
      return null;
    }
  }
  const abs = (u, base) => safeUrl(u, base);

  /** Plain text from an HTML fragment an API returned (bios, notes). DOMParser builds an inert document. */
  function htmlText(html) {
    if (typeof html !== 'string' || !html) return '';
    const marked = html.replace(/<br\s*\/?>|<\/p>/gi, ' ');
    if (typeof DOMParser !== 'undefined') return (new DOMParser().parseFromString(marked, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
    return marked.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  }
  const mdText = (md) => (typeof md === 'string' ? md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim() : '');

  // ------------------------------------------------------------------------------------------ sites

  // read(status, json, username) -> null (no such account), a profile (found), or undefined (could not tell).
  function mastodon(host) {
    return {
      name: `Mastodon · ${host}`, re: /^[a-z0-9_]{1,30}$/i,
      api: (u) => `https://${host}/api/v1/accounts/lookup?acct=${enc(u)}`, page: (u) => `https://${host}/@${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.id ? {
        name: j.display_name, bio: htmlText(j.note), avatar: j.avatar, url: j.url,
        stats: [[j.followers_count, 'st_followers'], [j.statuses_count, 'st_posts']],
      } : undefined),
    };
  }

  const SITES = [
    {
      name: 'GitHub', re: /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i,
      api: (u) => `https://api.github.com/users/${enc(u)}`, page: (u) => `https://github.com/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.login ? {
        name: j.name, bio: j.bio, avatar: j.avatar_url, location: j.location, org: j.company, web: j.blog, url: j.html_url,
        links: j.twitter_username ? [['X', `https://x.com/${enc(j.twitter_username)}`]] : [],
        stats: [[j.followers, 'st_followers'], [j.public_repos, 'st_repos']],
      } : undefined),
    },
    {
      name: 'GitLab', re: /^[a-z0-9_.][a-z0-9_.-]{1,254}$/i,
      api: (u) => `https://gitlab.com/api/v4/users?username=${enc(u)}`, page: (u) => `https://gitlab.com/${enc(u)}`,
      read: (s, j) => (s === 200 && Array.isArray(j) ? (j[0] ? { name: j[0].name, avatar: j[0].avatar_url, url: j[0].web_url } : null) : undefined),
    },
    {
      name: 'Bitbucket', re: /^[a-z0-9_-]{1,62}$/i,
      api: (u) => `https://api.bitbucket.org/2.0/workspaces/${enc(u)}`, page: (u) => `https://bitbucket.org/${enc(u)}/`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.slug ? { name: j.name, avatar: j.links?.avatar?.href, url: j.links?.html?.href } : undefined),
    },
    {
      name: 'Gitea', re: /^[a-z0-9_.-]{1,40}$/i,
      api: (u) => `https://gitea.com/api/v1/users/${enc(u)}`, page: (u) => `https://gitea.com/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.login ? {
        name: j.full_name, bio: j.description, avatar: j.avatar_url, location: j.location, web: j.website, url: j.html_url,
        stats: [[j.followers_count, 'st_followers']],
      } : undefined),
    },
    {
      name: 'Hugging Face', re: /^[a-z0-9][a-z0-9_.-]{0,41}$/i,
      api: (u) => `https://huggingface.co/api/users/${enc(u)}/overview`, page: (u) => `https://huggingface.co/${enc(u)}`,
      read: (s, j, u) => (s === 404 ? null : s === 200 && j && j._id ? {
        name: j.fullname, avatar: abs(j.avatarUrl, 'https://huggingface.co'), url: `https://huggingface.co/${enc(u)}`,
        stats: [[j.numFollowers, 'st_followers'], [j.numModels, 'st_models']],
      } : undefined),
    },
    {
      name: 'crates.io', re: /^[a-z0-9-]{1,39}$/i,
      api: (u) => `https://crates.io/api/v1/users/${enc(u)}`, page: (u) => `https://crates.io/users/${enc(u)}`,
      read: (s, j, u) => (s === 404 ? null : s === 200 && j && j.user ? {
        name: j.user.name, avatar: j.user.avatar, web: j.user.url, url: `https://crates.io/users/${enc(u)}`,
      } : undefined),
    },
    {
      name: 'npm', re: /^[a-z0-9][a-z0-9._-]{0,213}$/,
      api: (u) => `https://registry.npmjs.org/-/v1/search?text=maintainer:${enc(u)}&size=1`, page: (u) => `https://www.npmjs.com/~${enc(u)}`,
      read: (s, j, u) => (s === 200 && j && typeof j.total === 'number' ? (j.total ? {
        url: `https://www.npmjs.com/~${enc(u)}`, stats: [[j.total, 'st_packages']],
      } : null) : undefined),
    },
    {
      name: 'DEV', re: /^[a-z0-9_]{1,30}$/i,
      api: (u) => `https://dev.to/api/users/by_username?url=${enc(u)}`, page: (u) => `https://dev.to/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.username ? {
        name: j.name, bio: j.summary, avatar: j.profile_image, location: j.location, web: j.website_url, url: `https://dev.to/${enc(j.username)}`,
        links: [j.twitter_username && ['X', `https://x.com/${enc(j.twitter_username)}`], j.github_username && ['GitHub', `https://github.com/${enc(j.github_username)}`]].filter(Boolean),
      } : undefined),
    },
    {
      name: 'Habr', re: /^[a-z0-9_-]{1,40}$/i,
      api: (u) => `https://habr.com/kek/v2/users/${enc(u)}/card`, page: (u) => `https://habr.com/users/${enc(u)}/`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.alias ? {
        name: j.fullname, bio: j.speciality, avatar: abs(j.avatarUrl), url: `https://habr.com/users/${enc(j.alias)}/`,
      } : undefined),
    },
    {
      name: 'Hacker News', re: /^[a-z0-9_-]{2,15}$/i,
      api: (u) => `https://hacker-news.firebaseio.com/v0/user/${enc(u)}.json`, page: (u) => `https://news.ycombinator.com/user?id=${enc(u)}`,
      read: (s, j) => (s !== 200 ? undefined : j === null ? null : j && j.id ? {
        bio: htmlText(j.about), url: `https://news.ycombinator.com/user?id=${enc(j.id)}`, stats: [[j.karma, 'st_karma']],
      } : undefined),
    },
    {
      name: 'Keybase', re: /^[a-z0-9_]{2,16}$/i,
      api: (u) => `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${enc(u)}&fields=basics,profile,pictures`, page: (u) => `https://keybase.io/${enc(u)}`,
      read: (s, j) => {
        if (s === 404 || j?.status?.code === 205) return null;
        if (s !== 200 || !j || j.status?.code !== 0 || !Array.isArray(j.them)) return undefined;
        const t = j.them[0];
        return t ? {
          name: t.profile?.full_name, bio: t.profile?.bio, location: t.profile?.location, avatar: t.pictures?.primary?.url,
          url: `https://keybase.io/${enc(t.basics?.username || '')}`,
        } : null;
      },
    },
    {
      name: 'Gravatar', re: /^[a-z0-9][a-z0-9._-]{0,63}$/i,
      api: (u) => `https://api.gravatar.com/v3/profiles/${enc(u)}`, page: (u) => `https://gravatar.com/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.hash ? {
        name: j.display_name, bio: j.description, location: j.location, org: join(j.job_title, j.company), avatar: j.avatar_url, url: j.profile_url,
        links: (j.verified_accounts || []).map((a) => [a.service_label, a.url]),
      } : undefined),
    },
    {
      name: 'Bluesky', re: /^[a-z0-9][a-z0-9-]{1,16}[a-z0-9]$/i,
      api: (u) => `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${enc(u.toLowerCase())}.bsky.social`,
      page: (u) => `https://bsky.app/profile/${enc(u.toLowerCase())}.bsky.social`,
      read: (s, j, u) => (s === 400 && j && /not found/i.test(j.message || '') ? null
        : s === 400 && j?.error === 'AccountTakedown' ? { bio: j.message, url: `https://bsky.app/profile/${enc(u.toLowerCase())}.bsky.social` }
        : s === 200 && j && j.did ? {
        name: j.displayName, bio: j.description, avatar: j.avatar, url: `https://bsky.app/profile/${enc(j.handle)}`,
        stats: [[j.followersCount, 'st_followers'], [j.postsCount, 'st_posts']],
      } : undefined),
    },
    mastodon('mastodon.social'),
    mastodon('fosstodon.org'),
    mastodon('infosec.exchange'),
    mastodon('hachyderm.io'),
    {
      name: 'Lemmy · lemmy.world', re: /^[a-z0-9_]{3,20}$/i,
      api: (u) => `https://lemmy.world/api/v3/user?username=${enc(u)}&limit=1`, page: (u) => `https://lemmy.world/u/${enc(u)}`,
      read: (s, j) => {
        const p = j?.person_view?.person;
        if (s === 404 || (s === 400 && /couldnt_find/.test(j?.error || ''))) return null;
        return s === 200 && p ? { name: p.display_name, bio: mdText(p.bio), avatar: p.avatar, url: p.actor_id } : undefined;
      },
    },
    {
      name: 'Lichess', re: /^[a-z0-9][a-z0-9_-]{0,28}[a-z0-9]$/i,
      api: (u) => `https://lichess.org/api/user/${enc(u)}`, page: (u) => `https://lichess.org/@/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.id ? {
        name: join2(j.profile?.firstName ?? j.profile?.realName, j.profile?.lastName), bio: j.profile?.bio, location: j.profile?.location,
        url: j.url || `https://lichess.org/@/${enc(j.username)}`, stats: [[j.count?.all, 'st_games']],
      } : undefined),
    },
    {
      name: 'Codeforces', re: /^[a-z0-9_.-]{3,24}$/i, gap: 2100, // the API allows one call every 2 seconds
      api: (u) => `https://codeforces.com/api/user.info?handles=${enc(u)}`, page: (u) => `https://codeforces.com/profile/${enc(u)}`,
      read: (s, j) => {
        const r = j?.status === 'OK' ? j.result?.[0] : null;
        if (r) {
          return {
            name: join2(r.firstName, r.lastName), location: join(r.city, r.country), org: r.organization, avatar: r.titlePhoto,
            url: `https://codeforces.com/profile/${enc(r.handle)}`, stats: [[r.rating, 'st_rating']],
          };
        }
        return j?.status === 'FAILED' && /not found/i.test(j.comment || '') ? null : undefined;
      },
    },
    {
      name: 'Codewars', re: /^[a-z0-9_.-]{1,40}$/i,
      api: (u) => `https://www.codewars.com/api/v1/users/${enc(u)}`, page: (u) => `https://www.codewars.com/users/${enc(u)}`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.username ? {
        name: j.name, org: j.clan, url: `https://www.codewars.com/users/${enc(j.username)}`, stats: [[j.honor, 'st_points']],
      } : undefined),
    },
    {
      name: 'Speedrun.com', re: /^[a-z0-9_.-]{1,40}$/i,
      api: (u) => `https://www.speedrun.com/api/v1/users?lookup=${enc(u)}`, page: (u) => `https://www.speedrun.com/users/${enc(u)}`,
      read: (s, j) => {
        if (s !== 200 || !j || !Array.isArray(j.data)) return undefined;
        const d = j.data[0];
        return d ? {
          name: d.names?.international, location: d.location?.country?.names?.international, url: d.weblink,
          links: [['Twitch', d.twitch?.uri], ['YouTube', d.youtube?.uri], ['X', d.twitter?.uri]].filter((l) => l[1]),
        } : null;
      },
    },
    {
      name: 'Monkeytype', re: /^[a-z0-9_.-]{1,16}$/i,
      api: (u) => `https://api.monkeytype.com/users/${enc(u)}/profile`, page: (u) => `https://monkeytype.com/profile/${enc(u)}`,
      read: (s, j) => {
        const d = j?.data;
        if (s === 404) return null;
        if (s !== 200 || !d || !d.name) return undefined;
        const sp = d.details?.socialProfiles || {};
        return {
          name: d.name, bio: d.details?.bio, url: `https://monkeytype.com/profile/${enc(d.name)}`,
          links: [sp.twitter && ['X', `https://x.com/${enc(sp.twitter)}`], sp.github && ['GitHub', `https://github.com/${enc(sp.github)}`], sp.website && ['Web', sp.website]].filter(Boolean),
        };
      },
    },
    {
      name: 'Mixcloud', re: /^[a-z0-9_-]{1,40}$/i,
      api: (u) => `https://api.mixcloud.com/${enc(u)}/`, page: (u) => `https://www.mixcloud.com/${enc(u)}/`,
      read: (s, j) => (s === 404 ? null : s === 200 && j && j.username ? {
        name: j.name, bio: j.biog, location: join(j.city, j.country), avatar: j.pictures?.medium, url: j.url, stats: [[j.follower_count, 'st_followers']],
      } : undefined),
    },
    {
      name: 'Dailymotion', re: /^[a-z0-9_.-]{1,40}$/i,
      api: (u) => `https://api.dailymotion.com/user/${enc(u)}?fields=screenname,username,description,avatar_120_url,url,country,followers_total`,
      page: (u) => `https://www.dailymotion.com/${enc(u)}`,
      read: (s, j, u) => (s === 404 || s === 400 ? null : s === 200 && j && j.username ? (String(j.username).toLowerCase() === u.toLowerCase() ? {
        name: j.screenname, bio: htmlText(j.description), avatar: j.avatar_120_url, location: j.country, url: j.url, stats: [[j.followers_total, 'st_followers']],
      } : null) : undefined),
    },
    {
      name: 'Trello', re: /^[a-z0-9_]{3,100}$/,
      api: (u) => `https://trello.com/1/Members/${enc(u)}?fields=fullName,username,bio,avatarUrl,url`, page: (u) => `https://trello.com/u/${enc(u)}`,
      read: (s, j) => (s === 404 || s === 400 ? null : s === 200 && j && j.username ? {
        name: j.fullName, bio: j.bio, avatar: j.avatarUrl ? `${j.avatarUrl}/170.png` : null, url: j.url,
      } : undefined),
    },
    {
      name: 'WordPress.com', re: /^[a-z0-9]{4,63}$/,
      api: (u) => `https://public-api.wordpress.com/rest/v1.1/sites/${enc(u)}.wordpress.com`, page: (u) => `https://${enc(u)}.wordpress.com/`,
      read: (s, j, u) => (s === 404 ? null : s === 200 && j && j.ID ? {
        name: j.name, bio: htmlText(j.description), avatar: j.icon?.img, url: `https://${enc(u)}.wordpress.com/`,
      } : undefined),
    },
    {
      name: 'Freesound', re: /^[a-z0-9_.@+-]{1,150}$/i, text: true,
      api: (u) => `https://freesound.org/people/${enc(u)}/`, page: (u) => `https://freesound.org/people/${enc(u)}/`,
      read: (s, j, u) => (s === 404 ? null : s === 200 ? { url: `https://freesound.org/people/${enc(u)}/` } : undefined),
    },
  ];
  for (const s of SITES) {
    s.host = new URL(s.api('x')).host;
    s.pageHost = new URL(s.page('x')).host.replace(/^www\./, '');
  }

  // Searches by name: read(json) -> profiles. `detail` names a site above whose API fills in each profile.
  const PEOPLE = [
    {
      name: 'GitHub', detail: 'GitHub', api: (q) => `https://api.github.com/search/users?q=${enc(`fullname:"${q}"`)}&per_page=4`,
      read: (j) => (Array.isArray(j?.items) ? j.items.map((i) => ({ username: i.login, avatar: i.avatar_url, url: i.html_url })) : undefined),
    },
    {
      name: 'Stack Overflow', api: (q) => `https://api.stackexchange.com/2.3/users?inname=${enc(q)}&site=stackoverflow&pagesize=6&order=desc&sort=reputation`,
      read: (j) => (Array.isArray(j?.items) ? j.items.map((i) => ({
        name: htmlText(i.display_name), avatar: i.profile_image, location: htmlText(i.location), web: i.website_url, url: i.link,
        stats: [[i.reputation, 'st_points']],
      })) : undefined),
    },
    {
      name: 'Bluesky', api: (q) => `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${enc(q)}&limit=8`,
      read: (j) => (Array.isArray(j?.actors) ? j.actors.map((a) => ({
        username: a.handle, name: a.displayName, bio: a.description, avatar: a.avatar, url: `https://bsky.app/profile/${enc(a.handle)}`,
      })) : undefined),
    },
    {
      name: 'Mastodon', api: (q) => `https://mastodon.social/api/v2/search?q=${enc(q)}&type=accounts&limit=8`,
      read: (j) => (Array.isArray(j?.accounts) ? j.accounts.map((a) => ({
        username: a.acct, name: a.display_name, bio: htmlText(a.note), avatar: a.avatar, url: a.url, stats: [[a.followers_count, 'st_followers']],
      })) : undefined),
    },
    {
      name: 'Lemmy', api: (q) => `https://lemmy.world/api/v3/search?q=${enc(q)}&type_=Users&limit=8`,
      read: (j) => (Array.isArray(j?.users) ? j.users.map((v) => v.person).filter(Boolean).map((p) => ({
        username: p.name, name: p.display_name, bio: mdText(p.bio), avatar: p.avatar, url: p.actor_id,
      })) : undefined),
    },
    {
      name: 'Hugging Face', api: (q) => `https://huggingface.co/api/quicksearch?q=${enc(q)}&type=user&limit=8`,
      read: (j) => (Array.isArray(j?.users) ? j.users.map((u) => ({
        username: u.user, name: u.fullname, avatar: abs(u.avatarUrl, 'https://huggingface.co'), url: `https://huggingface.co/${enc(u.user)}`,
      })) : undefined),
    },
  ];

  // Networks that hide profiles from automated checks: links to open by hand.
  const MANUAL = [
    ['Instagram', (u) => `https://www.instagram.com/${enc(u)}/`], ['X', (u) => `https://x.com/${enc(u)}`],
    ['TikTok', (u) => `https://www.tiktok.com/@${enc(u)}`], ['Facebook', (u) => `https://www.facebook.com/${enc(u)}`],
    ['YouTube', (u) => `https://www.youtube.com/@${enc(u)}`], ['Threads', (u) => `https://www.threads.net/@${enc(u)}`],
    ['LinkedIn', (u) => `https://www.linkedin.com/in/${enc(u)}/`], ['Reddit', (u) => `https://www.reddit.com/user/${enc(u)}/`],
    ['Twitch', (u) => `https://www.twitch.tv/${enc(u)}`], ['Telegram', (u) => `https://t.me/${enc(u)}`],
    ['Snapchat', (u) => `https://www.snapchat.com/add/${enc(u)}`], ['Pinterest', (u) => `https://www.pinterest.com/${enc(u)}/`],
  ];
  const BY_NAME = [
    ['LinkedIn', (n) => `https://www.linkedin.com/search/results/people/?keywords=${enc(n)}`],
    ['Facebook', (n) => `https://www.facebook.com/search/people/?q=${enc(n)}`],
    ['X', (n) => `https://x.com/search?q=${enc(n)}&f=user`],
    ['TikTok', (n) => `https://www.tiktok.com/search/user?q=${enc(n)}`],
    ['YouTube', (n) => `https://www.youtube.com/results?search_query=${enc(n)}`],
    ['Google', (n, kw) => `https://www.google.com/search?q=${enc(`"${n}" ${kw.slice(0, 3).join(' ')}`.trim())}`],
  ];

  // ------------------------------------------------------------------------------------------ Wikidata
  // Well-known people have their official accounts recorded on Wikidata, an open database anyone can read.
  // [property, site, profile URL from the value, kind]: 'user' values are usernames worth checking elsewhere too.

  const handle = (re) => (v) => (re.test(v) ? v : null);
  const USERISH = /^[A-Za-z0-9._-]{1,60}$/;
  const WD_PROPS = [
    ['P2002', 'X', (v) => handle(/^\w{1,15}$/)(v) && `https://x.com/${v}`, 'user'],
    ['P2003', 'Instagram', (v) => handle(/^[\w.]{1,30}$/)(v) && `https://www.instagram.com/${v}/`, 'user'],
    ['P2013', 'Facebook', (v) => USERISH.test(v) && `https://www.facebook.com/${v}`, 'user'],
    ['P7085', 'TikTok', (v) => handle(/^[\w.]{2,24}$/)(v) && `https://www.tiktok.com/@${v}`, 'user'],
    ['P11245', 'YouTube', (v) => USERISH.test(v) && `https://www.youtube.com/@${v}`, 'user'],
    ['P2397', 'YouTube', (v) => /^UC[\w-]{22}$/.test(v) && `https://www.youtube.com/channel/${v}`, 'id'],
    ['P6634', 'LinkedIn', (v) => USERISH.test(v) && `https://www.linkedin.com/in/${v}/`, 'user'],
    ['P4265', 'Reddit', (v) => handle(/^[\w-]{3,20}$/)(v) && `https://www.reddit.com/user/${v}`, 'user'],
    ['P11892', 'Threads', (v) => handle(/^[\w.]{1,30}$/)(v) && `https://www.threads.com/@${v}`, 'user'],
    ['P12361', 'Bluesky', (v) => /^[a-z0-9.-]{3,253}$/i.test(v) && `https://bsky.app/profile/${v}`, 'user'],
    ['P4033', 'Mastodon', (v) => mastodonUrl(v), 'user'],
    ['P3789', 'Telegram', (v) => handle(/^\w{4,32}$/)(v) && `https://t.me/${v}`, 'user'],
    ['P5797', 'Twitch', (v) => handle(/^\w{3,25}$/)(v) && `https://www.twitch.tv/${v}`, 'user'],
    ['P2037', 'GitHub', (v) => handle(/^[A-Za-z0-9-]{1,39}$/)(v) && `https://github.com/${v}`, 'user'],
    ['P2984', 'Snapchat', (v) => USERISH.test(v) && `https://www.snapchat.com/add/${v}`, 'user'],
    ['P3836', 'Pinterest', (v) => USERISH.test(v) && `https://www.pinterest.com/${v}/`, 'user'],
    ['P3185', 'VK', (v) => USERISH.test(v) && `https://vk.com/${v}`, 'user'],
    ['P3040', 'SoundCloud', (v) => USERISH.test(v) && `https://soundcloud.com/${v}`, 'user'],
    ['P3899', 'Medium', (v) => USERISH.test(v) && `https://medium.com/@${v}`, 'user'],
    ['P3943', 'Tumblr', (v) => /^[a-z0-9-]{1,32}$/i.test(v) && `https://${v}.tumblr.com/`, 'user'],
    ['P4175', 'Patreon', (v) => USERISH.test(v) && `https://www.patreon.com/${v}`, 'user'],
    ['P11079', 'Linktree', (v) => USERISH.test(v) && `https://linktr.ee/${v}`, 'user'],
    ['P10858', 'Truth Social', (v) => USERISH.test(v) && `https://truthsocial.com/@${v}`, 'user'],
    ['P6451', 'Zhihu', (v) => USERISH.test(v) && `https://www.zhihu.com/people/${v}`, 'user'],
    ['P3579', 'Weibo', (v) => USERISH.test(v) && `https://weibo.com/${v}`, 'id'],
    ['P11962', 'Rumble', (v) => USERISH.test(v) && `https://rumble.com/c/${v}`, 'id'],
    ['P1902', 'Spotify', (v) => /^\w{22}$/.test(v) && `https://open.spotify.com/artist/${v}`, 'id'],
    ['P2850', 'Apple Music', (v) => /^\d{1,12}$/.test(v) && `https://music.apple.com/artist/${v}`, 'id'],
    ['P4015', 'Vimeo', (v) => USERISH.test(v) && `https://vimeo.com/${v}`, 'id'],
    ['P3267', 'Flickr', (v) => /^[\w@.-]{1,60}$/.test(v) && `https://www.flickr.com/people/${v}`, 'id'],
    ['P345', 'IMDb', (v) => /^nm\d{5,10}$/.test(v) && `https://www.imdb.com/name/${v}/`, 'id'],
    ['P856', 'Website', (v) => safeUrl(v), 'web'],
    ['P1581', 'Blog', (v) => safeUrl(v), 'web'],
    ['P8604', 'OnlyFans', (v) => USERISH.test(v) && `https://onlyfans.com/${v}`, 'user', 'adult'],
  ];

  /** user@server (with or without a leading @) as a profile URL on that server. */
  function mastodonUrl(v) {
    const m = /^@?([A-Za-z0-9_]{1,30})@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(String(v));
    return m ? `https://${m[2].toLowerCase()}/@${m[1]}` : null;
  }

  /** The values of one property in their best rank, as Wikidata's own "truthy" view: no deprecated or ended ones. */
  function bestValues(claims) {
    const ok = (claims || []).filter((c) => c && c.rank !== 'deprecated' && c.mainsnak?.snaktype === 'value'
      && c.mainsnak.datavalue && !(c.qualifiers && c.qualifiers.P582));
    const pref = ok.filter((c) => c.rank === 'preferred');
    return (pref.length ? pref : ok).map((c) => c.mainsnak.datavalue.value);
  }

  /** The username a Wikidata account value stands for elsewhere, or null when it is an ID or a web address. */
  function wdUsername(pid, v) {
    if (pid === 'P12361') return /\.bsky\.social$/i.test(v) ? v.replace(/\.bsky\.social$/i, '') : null;
    if (pid === 'P4033') return /^@?([A-Za-z0-9_]{1,30})@/.exec(v)?.[1] || null;
    return /^[A-Za-z0-9._-]{2,40}$/.test(v) && !/^\d+$/.test(v) ? v : null;
  }

  /**
   * A human on Wikidata, from a wbgetentities entity: { id, label, description, born, died, image, links, wiki, accounts }.
   * null for anything that is not a person (instance of Q5: no namesake companies, houses or species).
   */
  function wdPerson(e, lang = 'en', { adult = false } = {}) {
    const c = (e && e.claims) || {};
    if (!(c.P31 || []).some((x) => x.mainsnak?.datavalue?.value?.id === 'Q5')) return null;
    const pick = (o) => o && (o[lang] || o.en || o.ar || o.ckb || Object.values(o)[0]);
    const year = (pid) => {
      const t = bestValues(c[pid])[0]?.time;
      const m = /^([+-]\d{1,6})-/.exec(t || '');
      return m ? Number(m[1]) : null;
    };
    const accounts = [];
    for (const [pid, site, toUrl, kind, flag] of WD_PROPS) {
      if (flag === 'adult' && !adult) continue;
      for (const v of bestValues(c[pid])) {
        if (typeof v !== 'string') continue;
        const url = toUrl(v.trim());
        if (!url) continue;
        let username = kind === 'user' ? wdUsername(pid, v.trim()) : null;
        if (kind === 'web') { try { username = new URL(url).hostname.replace(/^www\./, ''); } catch { continue; } }
        accounts.push({ pid, site: pid === 'P4033' ? `Mastodon · ${new URL(url).hostname}` : site, value: v.trim(), url, username, kind });
      }
    }
    const image = bestValues(c.P18)[0];
    const sl = e.sitelinks || {};
    return {
      id: e.id, label: pick(e.labels)?.value || e.id, description: pick(e.descriptions)?.value || '',
      descriptions: Object.values(e.descriptions || {}).map((d) => d.value),
      born: year('P569'), died: year('P570'),
      image: typeof image === 'string' ? `https://commons.wikimedia.org/wiki/Special:FilePath/${enc(image)}?width=160` : null,
      links: Object.keys(sl).length, wiki: { en: sl.enwiki?.title, ar: sl.arwiki?.title, ckb: sl.ckbwiki?.title }, accounts,
    };
  }

  /** The same name, ignoring case, accents and punctuation: "Bill Gates" is not "Bill Gates Sr.". */
  function sameName(a, b) {
    const key = (s) => norm(String(s || '')).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');
    return Boolean(key(a)) && key(a) === key(b);
  }

  /**
   * Which of the people is the one searched for: { best, strong, people (ranked, with ev = matching words) }.
   * People whose name is exactly the one typed (p.exact) come first, and when there are any, only they can be picked:
   * a relative's biography mentions the same company and city. With a description, only a person whose
   * Wikidata/Wikipedia text shares more of its words than any other counts (strong). Without one, a single person,
   * or one far better known than the rest, is picked (not strong).
   */
  function pickPerson(people, { kw = [] } = {}) {
    const rated = people.map((p) => {
      const hay = norm([p.description, ...(p.descriptions || []), p.extract || ''].join(' '));
      return { ...p, ev: kw.filter((k) => wordIn(hay, k)) };
    }).sort((a, b) => Number(Boolean(b.exact)) - Number(Boolean(a.exact)) || b.ev.length - a.ev.length || b.links - a.links);
    const pool = rated.some((p) => p.exact) ? rated.filter((p) => p.exact) : rated;
    const [a, b] = pool;
    if (!a) return { best: null, strong: false, people: rated };
    const famous = !b || (a.links >= 30 && a.links >= 3 * b.links);
    if (kw.length) {
      const clear = a.ev.length > 0 && (!b || a.ev.length > b.ev.length);
      if (clear) return { best: a, strong: true, people: rated };
      // The description fits two or more equally: the far better-known one, without certainty.
      const tie = a.ev.length > 0 && famous;
      return { best: tie ? a : null, strong: false, people: rated };
    }
    return { best: famous ? a : null, strong: false, people: rated };
  }

  // A link on a profile to an account elsewhere: [host, path with the username, site].
  const LINK_SITES = [
    [/^(?:www\.|mobile\.)?(?:x|twitter)\.com$/, /^\/(\w{1,15})\/?$/, 'X'],
    [/^(?:www\.)?instagram\.com$/, /^\/([\w.]{1,30})\/?$/, 'Instagram'],
    [/^(?:www\.|m\.)?tiktok\.com$/, /^\/@([\w.]{2,24})\/?$/, 'TikTok'],
    [/^(?:www\.|m\.|web\.)?facebook\.com$/, /^\/([A-Za-z0-9.]{5,50})\/?$/, 'Facebook'],
    [/^(?:www\.|m\.)?youtube\.com$/, /^\/@([\w.-]{3,30})\/?$/, 'YouTube'],
    [/^(?:www\.)?threads\.(?:net|com)$/, /^\/@([\w.]{1,30})\/?$/, 'Threads'],
    [/^(?:[a-z]{2,3}\.)?linkedin\.com$/, /^\/in\/([\w-]{3,100})\/?$/, 'LinkedIn'],
    [/^(?:www\.|old\.)?reddit\.com$/, /^\/(?:user|u)\/([\w-]{3,20})\/?$/, 'Reddit'],
    [/^(?:www\.)?twitch\.tv$/, /^\/(\w{3,25})\/?$/, 'Twitch'],
    [/^(?:t\.me|telegram\.me)$/, /^\/(\w{4,32})\/?$/, 'Telegram'],
    [/^(?:www\.)?github\.com$/, /^\/([A-Za-z0-9-]{1,39})\/?$/, 'GitHub'],
    [/^(?:www\.)?gitlab\.com$/, /^\/([\w.-]{2,255})\/?$/, 'GitLab'],
    [/^bsky\.app$/, /^\/profile\/([a-z0-9.-]{3,253})\/?$/i, 'Bluesky'],
    [/^(?:[a-z]{2}\.|www\.)?pinterest\.[a-z.]{2,6}$/, /^\/(\w{3,30})\/?$/, 'Pinterest'],
    [/^(?:www\.)?snapchat\.com$/, /^\/add\/([\w.-]{3,15})\/?$/, 'Snapchat'],
    [/^medium\.com$/, /^\/@([\w.]{1,30})\/?$/, 'Medium'],
    [/^(?:www\.|m\.)?soundcloud\.com$/, /^\/([\w-]{3,25})\/?$/, 'SoundCloud'],
    [/^keybase\.io$/, /^\/(\w{2,16})\/?$/, 'Keybase'],
    [/^(?:www\.)?patreon\.com$/, /^\/([\w-]{2,64})\/?$/, 'Patreon'],
  ];
  // Paths on those sites that are pages, not people.
  const NOT_PEOPLE = new Set(['home', 'explore', 'search', 'intent', 'share', 'sharer', 'login', 'signup', 'about', 'settings', 'i', 'hashtag',
    'watch', 'channel', 'c', 'user', 'p', 'reel', 'reels', 'stories', 'groups', 'pages', 'events', 'messages', 'notifications', 'privacy',
    'terms', 'help', 'legal', 'jobs', 'company', 'school', 'feed', 'r', 'topics', 'features', 'marketplace', 'tos', 'policies', 'profile.php',
    'people', 'login.php', 'directory', 'trending', 'videos', 'live', 'gaming', 'music', 'sponsors', 'orgs', 'organizations', 'join']);

  /** { site, username, url } for a link to an account on a known network (or a Mastodon-style /@user page), else null. */
  function accountFromUrl(href) {
    const url = safeUrl(href);
    if (!url) return null;
    let u;
    try { u = new URL(url); } catch { return null; }
    const host = u.hostname.toLowerCase();
    for (const [hostRe, pathRe, site] of LINK_SITES) {
      if (!hostRe.test(host)) continue;
      const m = pathRe.exec(u.pathname);
      if (!m || NOT_PEOPLE.has(m[1].toLowerCase())) return null;
      const username = site === 'Bluesky' ? m[1].replace(/\.bsky\.social$/i, '') : m[1];
      return { site, username, url };
    }
    const m = /^\/@(\w{1,30})\/?$/.exec(u.pathname);
    return m && host.includes('.') ? { site: `Mastodon · ${host}`, username: m[1], url } : null;
  }

  /** The main network (a MANUAL label) a checked row belongs to, by its address or, for a mirror, its name; else null. */
  function networkOf(row) {
    let host = '';
    try { host = new URL(row.url).hostname.toLowerCase(); } catch { /* by name only */ }
    const name = String(row.site || '').toLowerCase().replace(/\s*\(.*$/, '').trim();
    for (const [label] of MANUAL) {
      const link = LINK_SITES.find((l) => l[2] === label);
      if ((host && link && link[0].test(host)) || name === label.toLowerCase() || (label === 'X' && name === 'twitter')) return label;
    }
    return null;
  }

  /**
   * What the full check learned about the main networks: Map 'username|Network' -> { state, url }, where state is
   * 'found', 'none' (no such account) or 'refused' (blocked, unreliable or no answer). A clear answer beats a refusal.
   */
  function networkStatus(rows) {
    const rank = { found: 3, none: 2, refused: 1 };
    const out = new Map();
    for (const r of rows || []) {
      const label = networkOf(r);
      if (!label) continue;
      const state = r.status === 'CLAIMED' ? 'found' : r.status === 'AVAILABLE' || r.status === 'ILLEGAL' ? 'none' : 'refused';
      const key = `${String(r.username).toLowerCase()}|${label}`;
      const cur = out.get(key);
      if (!cur || rank[state] > rank[cur.state]) out.set(key, { state, url: r.url });
    }
    return out;
  }

  /**
   * A profile read from a page by serve.mjs, as the cards show it, or null when it says nothing. Accounts the page
   * declares as the same person are kept; other links to social networks only when they carry a username being
   * searched (`users`, lower case), because a page's links may be anyone's.
   */
  function pageProfile(raw, users = new Set()) {
    if (!raw || typeof raw !== 'object') return null;
    const p = { page: true };
    for (const k of ['name', 'bio', 'location', 'org']) if (typeof raw[k] === 'string' && raw[k].trim()) p[k] = raw[k].trim();
    for (const k of ['avatar', 'web']) if (safeUrl(raw[k])) p[k] = safeUrl(raw[k]);
    const links = [];
    const seen = new Set();
    const add = (href, declared) => {
      const url = safeUrl(href);
      if (!url || seen.has(url)) return;
      const a = accountFromUrl(url);
      if (!declared && !(a && users.has(a.username.toLowerCase()))) return;
      seen.add(url);
      links.push([a ? a.site : new URL(url).hostname.replace(/^www\./, ''), url]);
    };
    for (const u of Array.isArray(raw.links) ? raw.links : []) add(u, true);
    for (const u of Array.isArray(raw.mentions) ? raw.mentions : []) add(u, false);
    if (links.length) p.links = links.slice(0, 12);
    return emptyProfile(p) ? null : p;
  }
  const emptyProfile = (p) => !p || !(p.name || p.bio || p.avatar || p.location || p.org || p.web || (p.links || []).length);

  /** What the accounts rated high or medium say, counted: names, places, work, websites, usernames and photos. */
  function summarize(recs) {
    const good = recs.filter((r) => r.state === 'found' && (r.conf === 'high' || r.conf === 'medium'));
    const tally = (values, max) => {
      const by = new Map();
      for (const v of values) {
        const s = String(v ?? '').replace(/\s+/g, ' ').trim();
        if (!s) continue;
        const k = norm(s);
        const e = by.get(k) || [s.slice(0, 80), 0];
        e[1]++;
        by.set(k, e);
      }
      return [...by.values()].sort((a, b) => b[1] - a[1]).slice(0, max);
    };
    const photos = [];
    const webs = [];
    for (const r of good) {
      const src = safeUrl(r.profile?.avatar);
      if (src && src.startsWith('https:') && !r.adult && photos.length < 8 && !photos.some((p) => p.src === src)) photos.push({ src, url: safeUrl(r.profile?.url) || safeUrl(r.url), site: r.site });
      const web = safeUrl(r.profile?.web);
      if (web && webs.length < 5 && !webs.includes(web)) webs.push(web);
    }
    return {
      accounts: good.length,
      names: tally(good.map((r) => r.profile?.name).filter((n, i) => norm(String(n || '')) !== norm(String(good[i].username || ''))), 6),
      places: tally(good.map((r) => r.profile?.location), 5), orgs: tally(good.map((r) => r.profile?.org), 5),
      users: tally(good.filter((r) => r.site !== 'Website').map((r) => r.username), 8), webs, photos,
    };
  }

  // ------------------------------------------------------------------------------------------ names

  const ARABIC = /[\u0600-\u06FF]/;
  /**
   * Lower case, no accents or Arabic diacritics, one form for each Arabic/Kurdish letter that has two. Only Latin letters
   * are decomposed: decomposing Arabic would turn the Kurdish ئ into ی.
   */
  function norm(s) {
    return String(s || '').replace(/[\u00C0-\u024F\u1E00-\u1EFF]/g, (c) => c.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''))
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '').toLowerCase().replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/[\u064A\u0649]/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/\u0629/g, '\u0647');
  }

  // Common names have settled Latin spellings; other words are spelled letter by letter.
  const COMMON = {
    محمد: 'mohammed', احمد: 'ahmed', ئەحمەد: 'ahmad', علی: 'ali', عەلی: 'ali', حسن: 'hassan', حەسەن: 'hasan', حسین: 'hussein',
    حوسێن: 'hussein', عمر: 'omar', عومەر: 'omar', خالد: 'khaled', خالید: 'khalid', یوسف: 'yousef', ابراهیم: 'ibrahim',
    ئیبراهیم: 'ibrahim', عبدالله: 'abdullah', عەبدوڵا: 'abdulla', مصطفی: 'mustafa', مستەفا: 'mustafa', فاطمه: 'fatima',
    فاتیمە: 'fatima', مریم: 'maryam', مەریەم: 'maryam', زینب: 'zainab', ساره: 'sara', سارا: 'sara', نور: 'nour', لیلی: 'layla',
    کریم: 'karim', کەریم: 'karim', سامی: 'sami', رامی: 'rami', ئازاد: 'azad', ازاد: 'azad', هێوا: 'hiwa', هیوا: 'hiwa',
    شیرین: 'shirin', ڕێباز: 'rebaz', کاروان: 'karwan', دڵشاد: 'dilshad', سۆران: 'soran', بارزان: 'barzan', بەرزان: 'barzan',
    نەوزاد: 'nawzad', ژیار: 'zhyar', ئاکۆ: 'ako', ئاراس: 'aras', دیار: 'diyar', شوان: 'shwan', سیروان: 'sirwan', بەختیار: 'bakhtiar',
    جەلال: 'jalal', جلال: 'jalal', مەسعود: 'masoud', مسعود: 'masoud', صالح: 'saleh', جمال: 'jamal', کمال: 'kamal', کەمال: 'kamal',
    نادیه: 'nadia', زانا: 'zana', ئارام: 'aram', دانا: 'dana', دلێر: 'dler', گۆران: 'goran', هەردی: 'hardi', ئومێد: 'omed',
    ئاسۆ: 'aso', سەردار: 'sardar', سەلاح: 'salah', صلاح: 'salah', حمید: 'hamid', رحیم: 'rahim', ڕەحیم: 'rahim',
    عبدالرحمن: 'abdulrahman', فرهاد: 'farhad', فەرهاد: 'farhad', سەرهەنگ: 'sarhang', ئاشتی: 'ashti', بێریڤان: 'berivan',
    ڕۆژ: 'roj', کاوە: 'kawa', کاوه: 'kawa', ڕزگار: 'rizgar', ئاوات: 'awat', ڤیان: 'vian', یاسین: 'yasin', ئیسماعیل: 'ismail',
    اسماعیل: 'ismail', ادریس: 'idris', ئیدریس: 'idris', طارق: 'tariq', هادی: 'hadi', مهدی: 'mahdi', کاظم: 'kadhim', جعفر: 'jaafar',
    سلیمان: 'sulaiman', سلێمان: 'sleman', نوری: 'nouri', عادل: 'adel', ئادل: 'adil', بکر: 'bakr', عثمان: 'othman', عوسمان: 'osman',
  };
  const COMMON_N = Object.fromEntries(Object.entries(COMMON).map(([k, v]) => [norm(k), v]));
  const LETTERS = {
    ا: 'a', ب: 'b', پ: 'p', ت: 't', ث: 'th', ج: 'j', چ: 'ch', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ڕ: 'r', ز: 'z', ژ: 'zh',
    س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: '', غ: 'gh', ف: 'f', ڤ: 'v', ق: 'q', ک: 'k', گ: 'g', ل: 'l', ڵ: 'l',
    م: 'm', ن: 'n', ه: 'h', ھ: 'h', ە: 'a', ۆ: 'o', ێ: 'e', ئ: '', ء: '', ؤ: 'u',
  };
  const VOWELISH = new Set(['ا', 'ە', 'ۆ', 'ێ', 'ی', 'و', 'ئ']);

  /** One plausible Latin spelling of an Arabic-script word (Arabic or Kurdish Sorani). */
  function translitWord(word) {
    const w = norm(word);
    if (COMMON_N[w]) return COMMON_N[w];
    const cs = [...w];
    let out = '';
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      const prev = cs[i - 1];
      if (c === 'و') {
        if (cs[i + 1] === 'و') { out += 'u'; i++; } else out += i === 0 || VOWELISH.has(prev) ? 'w' : 'u';
      } else if (c === 'ی') out += i === 0 || VOWELISH.has(prev) ? 'y' : 'i';
      else if (c in LETTERS) out += LETTERS[c];
      else out += c;
    }
    return out.replace(/[^a-z0-9]/g, '');
  }

  /** The words of a name: { orig, latin } each, in order. */
  function nameParts(name) {
    return norm(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 || (w.length === 1 && !ARABIC.test(w)))
      .map((w) => ({ orig: w, latin: ARABIC.test(w) ? translitWord(w) : w.replace(/[^a-z0-9]/g, '') }));
  }

  /** Likely usernames for a full name, most likely first. */
  function nameVariants(name) {
    const t = nameParts(name).map((p) => p.latin).filter((w) => w.length >= 2 || /^[a-z]$/.test(w));
    if (!t.length) return [];
    if (t.length === 1) return t[0].length >= 3 ? [t[0]] : [];
    const f = t[0];
    const l = t[t.length - 1];
    const mid = t.slice(1, -1);
    const out = [`${f}${l}`, `${f}.${l}`, `${f}_${l}`, `${f[0]}${l}`, `${l}${f}`, `${f}${l[0]}`, `${f}-${l}`, `${l}.${f}`, `${l}_${f}`];
    if (mid.length) out.push(f + mid.join('') + l, f[0] + mid.map((m) => m[0]).join('') + l);
    out.push(`real${f}${l}`, `the${f}${l}`, `iam${f}${l}`);
    return [...new Set(out)].filter((u) => u.length >= 3 && u.length <= 30);
  }

  const PROFILE_URL = /(?:https?:\/\/)?(?:www\.|m\.)?(?:github\.com|gitlab\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com\/@|t\.me|youtube\.com\/@|reddit\.com\/u(?:ser)?|facebook\.com|linkedin\.com\/in|twitch\.tv|threads\.net\/@|bsky\.app\/profile|medium\.com\/@|dev\.to)\/@?([a-z0-9_.-]{2,40})/gi;
  const NOT_HANDLES = new Set(['home', 'search', 'explore', 'login', 'signup', 'share', 'p', 'watch', 'channel', 'user', 'in', 'profile', 'settings', 'about']);

  /** Usernames written in free text: @handles (not e-mail addresses) and profile links. */
  function handlesIn(text) {
    const s = String(text || '');
    const out = [];
    for (const m of s.matchAll(/(^|[^\w@.])@([a-z0-9_](?:[a-z0-9_.-]{0,38}[a-z0-9_])?)/gi)) out.push(m[2]);
    for (const m of s.matchAll(PROFILE_URL)) if (!NOT_HANDLES.has(m[1].toLowerCase())) out.push(m[1].replace(/\.bsky\.social$/i, ''));
    return [...new Set(out)];
  }

  /** Usernames listed by hand: separated by commas, spaces or new lines, with or without @. */
  function knownList(text) {
    return [...new Set(String(text || '').split(/[\s,;،]+/).map((u) => u.trim().replace(/^@+/, '')).filter(Boolean))];
  }

  const STOP = new Set(('the and for with from that this they them their there have has had was were are been being into onto over under '
    + 'about after before also just very more most some such than then too can could would should will may might must lives living live '
    + 'works working work worked born based near used uses use user username usernames handle handles known know knows called named name '
    + 'person people account accounts profile online maybe probably think who what when where which while his her him she its our your '
    + 'you not but does did http https www com '
    + 'في من على إلى الى عن مع هو هي هذا هذه ذلك التي الذي كان يعمل يعيش ولد اسمه لديه حساب حسابات ربما أيضا ايضا وهو وهي '
    + 'لە بۆ لەگەڵ یان کە ئەو ئەم هەیە بوو دەژی کار دەکات ناوی هەژمار لەوانەیە هەروەها لەسەر').split(' ').map(norm));

  /** Words from the description to look for in profiles: not stop words, not the name, not handles or links. */
  function keywords(desc, parts = []) {
    const skip = new Set(parts.flatMap((p) => [p.orig, p.latin]));
    const text = norm(String(desc || '').replace(/https?:\/\/\S+/g, ' ').replace(/@\S+/g, ' '));
    const out = [];
    for (const w of text.split(/[^\p{L}\p{N}]+/u)) {
      if (w.length < 3 || STOP.has(w) || skip.has(w) || /^\d+$/.test(w) || out.includes(w)) continue;
      out.push(w);
      if (out.length >= 12) break;
    }
    return out;
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** `word` starts a word in `hay` (both normalised). */
  const wordIn = (hay, word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(word)}`, 'u').test(hay);

  /** 2: every word of the name is in `display`; 1: some are; 0: none. */
  function nameMatch(display, parts) {
    const words = parts.filter((p) => p.orig.length >= 2);
    if (!words.length || !display) return 0;
    const hay = norm(display);
    const hits = words.filter((p) => wordIn(hay, p.orig) || (p.latin && wordIn(hay, p.latin))).length;
    return hits === words.length ? 2 : hits ? 1 : 0;
  }

  /**
   * How likely a profile is the person: { conf: high|medium|low|unverified, why: [[key, arg]...], score }.
   * ctx: { parts (nameParts), kw (keywords), known (Set of lower-case usernames) }.
   */
  function assess(p, ctx) {
    const why = [];
    let score = 0;
    const m = nameMatch(p.name, ctx.parts);
    if (m === 2) { score += 3; why.push(['why_name']); } else if (m === 1) { score += 1; why.push(['why_name_part']); }
    if (p.username && ctx.known.has(String(p.username).toLowerCase())) { score += 2; why.push(['why_known']); }
    // Published by a source: on the person's Wikidata entry, or linked from a profile that already matches.
    if (p.wd) { score += p.wd.strong ? 4.5 : 2.5; why.push(['why_wikidata', p.wd.person]); }
    if (p.linked) { score += p.linked.strong ? 4.5 : 2.5; why.push(['why_linked', p.linked.from]); }
    // The name is scored above; a description word only counts where the person wrote about themselves.
    const hay = norm([p.bio, p.location, p.org, p.web, ...(p.links || []).map((l) => l[1])].filter(Boolean).join(' '));
    const kws = ctx.kw.filter((k) => wordIn(hay, k)).slice(0, 4);
    // Text read from a page may be the site's own words rather than the person's, so it counts for less.
    score += p.page ? Math.min(kws.length, 2) : Math.min(kws.length, 3) * 1.5;
    for (const k of kws) why.push(['why_kw', k]);
    if (p.bare) { // only an address answered: nothing to compare yet
      if (p.wd || p.linked) return { conf: score >= 4.5 ? 'high' : 'medium', why, score };
      why.push(['why_open']);
      return { conf: 'unverified', why, score };
    }
    if (!why.length) why.push(['why_none']);
    return { conf: score >= 4.5 ? 'high' : score >= 2.5 ? 'medium' : 'low', why, score };
  }

  /** A word safe to paste into bash, zsh and PowerShell. */
  const shellWord = (u) => (/^[A-Za-z0-9._@+-]+$/.test(u) ? u : `'${u.replace(/'/g, '')}'`);
  /** A CSV cell that spreadsheets will not run as a formula. */
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function fmtTime(sec) {
    const s = Math.max(0, Math.round(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  const fmtNum = (n) => Number(n).toLocaleString('en');

  const core = {
    I18N, SITES, PEOPLE, MANUAL, BY_NAME, safeUrl, htmlText, mdText, norm, translitWord, nameParts, nameVariants,
    handlesIn, knownList, keywords, nameMatch, assess, shellWord, csvCell, fmtTime, MAX_BROWSER, MAX_LOCAL,
    WD_PROPS, bestValues, wdPerson, wdUsername, pickPerson, sameName, accountFromUrl, mastodonUrl,
    networkOf, networkStatus, pageProfile, summarize,
  };
  if (typeof document === 'undefined') { // loaded by the tests
    globalThis.AtharSearchCore = core;
    return;
  }

  // ------------------------------------------------------------------------------------------ page

  const mount = document.getElementById('athar-search');
  if (!mount) return;
  const root = document.documentElement;
  const LOCAL = root.dataset.engine === 'local';
  let lang = I18N[root.lang] ? root.lang : 'en';

  function tr(key, vars) {
    const s = String((I18N[lang] || I18N.en)[key] ?? I18N.en[key] ?? key);
    return vars ? s.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all)) : s;
  }

  /** An element; strings among the children become text (never HTML). */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const svg = (d) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'i');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    s.append(p);
    return s;
  };
  const ICON = {
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
    stop: 'M6 6h12v12H6z',
    open: 'M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5',
    copy: 'M9 9h12v12H9zM5 15V5a2 2 0 0 1 2-2h10',
    down: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    plus: 'M12 5v14M5 12h14',
    x: 'M18 6 6 18M6 6l12 12',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    pin: 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  };

  // --- static layout; [data-s] text, [data-s-ph] placeholders and [data-s-label] labels follow the language
  const css = document.createElement('style');
  css.textContent = STYLE();
  document.head.append(css);

  const f = {};
  f.name = h('input', { name: 'name', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '120', 'data-s-ph': 'name_ph', dir: 'auto' });
  f.known = h('input', { name: 'known', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '600', 'data-s-ph': 'known_ph', dir: 'auto' });
  f.desc = h('textarea', { name: 'desc', rows: '2', maxlength: '1000', 'data-s-ph': 'desc_ph', dir: 'auto' });
  f.lists = LOCAL ? h('select', { name: 'lists' },
    h('option', { value: 'std', 'data-s': 'lists_std' }), h('option', { value: 'quick', 'data-s': 'lists_quick' }), h('option', { value: 'deep', 'data-s': 'lists_deep' }), h('option', { value: 'all', 'data-s': 'lists_all' })) : null;
  f.adult = h('input', { type: 'checkbox', name: 'adult' });
  f.adultBox = h('div', { class: 'as-adult-opt as-wide' },
    h('label', { class: 'as-check' }, f.adult, h('span', { 'data-s': 'adult' })),
    h('small', { class: 'as-hint', 'data-s': LOCAL ? 'adult_local' : 'adult_browser' }));
  f.chips = h('div', { class: 'as-chips', role: 'list' });
  f.add = h('input', { type: 'text', class: 'as-addin', autocomplete: 'off', spellcheck: 'false', maxlength: '100', 'data-s-ph': 'add_ph', dir: 'ltr' });
  f.addBtn = h('button', { type: 'button', class: 'as-addbtn', 'data-s-label': 'add' }, svg(ICON.plus));
  f.translit = h('p', { class: 'as-hint as-translit', 'data-s': 'translit', hidden: true });
  f.go = h('button', { type: 'submit', class: 'btn primary as-go' }, svg(ICON.search), h('span', { 'data-s': 'search' }));
  f.stop = h('button', { type: 'button', class: 'btn as-stop', hidden: true }, svg(ICON.stop), h('span', { 'data-s': 'stop' }));
  f.engine = h('span', { class: 'as-engine' }, h('i', { class: 'as-dot' }), h('span', { class: 'as-engine-t' }));
  f.error = h('p', { class: 'as-error', role: 'alert', hidden: true });
  const field = (label, input, opt, wide) => h('label', { class: `as-field${wide ? ' as-wide' : ''}` },
    h('span', { class: 'as-label' }, h('b', { 'data-s': label }), opt ? h('i', { 'data-s': 'optional' }) : null), input);

  f.form = h('form', { class: 'card as-form', novalidate: true },
    h('div', { class: 'as-grid' },
      field('name', f.name), field('known', f.known, true), field('desc', f.desc, true, true),
      LOCAL ? field('lists', f.lists) : null, f.adultBox),
    h('div', { class: 'as-variants' },
      h('div', { class: 'as-vhead' }, h('b', { 'data-s': 'variants' }), h('small', { 'data-s': 'variants_hint' })),
      h('div', { class: 'as-chipbox' }, f.chips, h('span', { class: 'as-add' }, f.add, f.addBtn)),
      f.translit),
    h('div', { class: 'as-actions' }, f.go, f.stop, f.engine),
    h('p', { class: 'as-note', 'data-s': LOCAL ? 'note_local' : 'note_browser' }),
    f.error);

  const o = {};
  // The status bar stays in view while the page scrolls: progress, a way to stop, and jumps to each part of the results.
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const jumpTo = (el) => el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  const JUMPS = [['j_search', () => f.form], ['j_summary', () => o.dossier], ['j_accounts', () => o.accounts], ['j_who', () => o.who],
    ['j_people', () => o.people], ['j_networks', () => o.manual]];
  o.bar = h('i');
  o.ptext = h('div', { class: 'as-ptext', 'aria-live': 'polite' });
  o.stop2 = h('button', { type: 'button', class: 'as-pstop', hidden: true, onclick: () => stopRun() }, svg(ICON.stop), h('span', { 'data-s': 'stop' }));
  o.jumpBtns = JUMPS.map(([key, target]) => h('button', { type: 'button', onclick: () => jumpTo(target()) }, h('span', { 'data-s': key }), h('i')));
  o.jump = h('nav', { class: 'as-jump', 'data-s-label': 'jump' }, o.jumpBtns);
  o.progress = h('div', { class: 'card as-progress' }, h('div', { class: 'as-bar' }, o.bar),
    h('div', { class: 'as-pmain' }, h('div', { class: 'as-prow' }, o.ptext, o.stop2), o.jump));
  o.filters = h('div', { class: 'seg as-filters', role: 'group' });
  o.find = h('input', { type: 'search', class: 'as-find', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', 'data-s-ph': 'find_ph', 'data-s-label': 'find_ph', dir: 'auto', oninput: () => applyFind() });
  o.findNone = h('p', { class: 'as-empty', hidden: true });
  o.export = h('div', { class: 'as-export' },
    h('span', { 'data-s': 'download' }),
    h('button', { type: 'button', class: 'copy', onclick: () => download('json') }, svg(ICON.down), 'JSON'),
    h('button', { type: 'button', class: 'copy', onclick: () => download('csv') }, svg(ICON.down), 'CSV'));
  o.cards = h('div', { class: 'as-cards as-capped', 'data-filter': 'all' });
  o.showAll = h('button', { type: 'button', class: 'copy as-showall', hidden: true, onclick: () => { o.cards.classList.remove('as-capped'); o.showAll.hidden = true; } });
  o.empty = h('p', { class: 'as-empty' });
  o.missing = h('details', { class: 'as-more' }, h('summary'), h('div', { class: 'as-list' }));
  o.limited = h('details', { class: 'as-more' }, h('summary'), h('p', { class: 'as-hint', 'data-s': 'limited_hint' }), h('div', { class: 'as-list' }));
  o.dropped = h('p', { class: 'as-hint', hidden: true });
  o.accounts = h('section', { class: 'as-block' },
    h('div', { class: 'as-bhead' }, h('h3', { 'data-s': 'accounts' }), o.export),
    h('div', { class: 'as-tools' }, o.filters, o.find),
    o.cards, o.findNone, o.showAll, o.empty, o.missing, o.limited, o.dropped);
  o.pcards = h('div', { class: 'as-cards' });
  o.psub = h('p', { class: 'as-hint' });
  o.people = h('section', { class: 'as-block', hidden: true }, h('div', { class: 'as-bhead' }, h('h3', { 'data-s': 'people' })), o.psub, o.pcards);
  o.manualBody = h('div', { class: 'as-manual' });
  o.manual = h('section', { class: 'as-block' }, h('h3', { 'data-s': LOCAL ? 'networks' : 'manual' }), h('p', { class: 'as-hint', 'data-s': LOCAL ? 'networks_sub' : 'manual_sub' }), o.manualBody);
  o.deeperBody = h('div', { class: 'as-deeper' });
  o.deeper = h('section', { class: 'as-block' }, LOCAL ? null : h('h3', { 'data-s': 'deeper' }), LOCAL ? null : h('p', { class: 'as-hint', 'data-s': 'deeper_sub' }), o.deeperBody);
  o.wcards = h('div', { class: 'as-cards' });
  o.wnote = h('p', { class: 'as-hint', hidden: true });
  o.who = h('section', { class: 'as-block as-who', hidden: true },
    h('div', { class: 'as-bhead' }, h('h3', { 'data-s': 'who' })), h('p', { class: 'as-hint', 'data-s': 'who_sub' }), o.wnote, o.wcards);
  o.round2 = h('p', { class: 'as-hint', hidden: true });
  o.dsub = h('p', { class: 'as-hint' });
  o.dbody = h('div', { class: 'as-dossier' });
  o.dossier = h('section', { class: 'as-block', hidden: true }, h('h3', { 'data-s': 'dossier' }), o.dsub, o.dbody);
  o.out = h('div', { class: 'as-out', hidden: true }, o.progress, o.dossier, o.accounts, o.round2, o.who, o.people, o.manual, o.deeper);

  mount.classList.add('as');
  mount.replaceChildren(
    h('div', { class: 'head' }, h('span', { class: 'kicker', 'data-s': 'kicker' }), h('h2', { 'data-s': 'title' }), h('p', { 'data-s': 'sub' })),
    f.form, o.out);

  function applyStatic() {
    mount.querySelectorAll('[data-s]').forEach((n) => { n.textContent = tr(n.dataset.s); });
    mount.querySelectorAll('[data-s-ph]').forEach((n) => { n.placeholder = tr(n.dataset.sPh); });
    mount.querySelectorAll('[data-s-label]').forEach((n) => { n.title = tr(n.dataset.sLabel); n.setAttribute('aria-label', n.title); });
    f.engine.lastChild.textContent = LOCAL ? tr('engine_local') : tr('engine_browser', { n: SITES.length, m: PEOPLE.length });
  }

  // ------------------------------------------------------------------------------------------ usernames

  // wd: usernames published on the person's Wikidata entry; wdSure: the description made that person certain
  const chips = { removed: new Set(), manual: [], wd: [], wdSure: false };
  let translitUsed = false;

  function currentUsers() {
    const name = f.name.value;
    const parts = nameParts(name);
    translitUsed = parts.some((p) => ARABIC.test(p.orig));
    // A namesake picked only for being famous must not push the person's own likely usernames past the limit.
    const wdFirst = chips.wdSure ? chips.wd : [];
    const wdLast = chips.wdSure ? [] : chips.wd;
    const list = [...knownList(f.known.value), ...handlesIn(f.desc.value), ...wdFirst, ...chips.manual, ...nameVariants(name).slice(0, LOCAL ? 12 : 8), ...wdLast];
    const seen = new Set();
    const out = [];
    for (const u of list) {
      const k = u.toLowerCase();
      if (seen.has(k) || chips.removed.has(k)) continue;
      seen.add(k);
      out.push(u);
    }
    return out.slice(0, LOCAL ? MAX_LOCAL : MAX_BROWSER + 4);
  }

  function renderChips() {
    const users = currentUsers();
    const max = LOCAL ? MAX_LOCAL : MAX_BROWSER;
    const wd = new Set(chips.wd.map((u) => u.toLowerCase()));
    f.chips.replaceChildren(...(users.length ? users.map((u, i) => h('span', {
      class: `as-chip${i >= max ? ' as-over' : ''}${wd.has(u.toLowerCase()) ? ' as-chip-wd' : ''}`, role: 'listitem', title: wd.has(u.toLowerCase()) ? tr('chip_wd') : null },
      h('span', { class: 'ltr', text: u }),
      h('button', { type: 'button', 'aria-label': tr('remove', { u }), title: tr('remove', { u }), onclick: () => { chips.removed.add(u.toLowerCase()); renderChips(); } }, svg(ICON.x))))
      : [h('span', { class: 'as-hint', text: tr('variants_none') })]));
    f.translit.hidden = !translitUsed;
  }

  function addChip() {
    for (const u of knownList(f.add.value)) {
      if (!/^[^\s/?#\\]{1,100}$/u.test(u)) continue;
      chips.removed.delete(u.toLowerCase());
      if (!chips.manual.some((m) => m.toLowerCase() === u.toLowerCase())) chips.manual.push(u);
    }
    f.add.value = '';
    renderChips();
  }

  let chipTimer;
  for (const el of [f.name, f.known, f.desc]) el.addEventListener('input', () => { clearTimeout(chipTimer); chipTimer = setTimeout(renderChips, 200); });
  f.name.addEventListener('input', () => { chips.wd = []; chips.wdSure = false; }); // another person: their published usernames no longer apply
  f.addBtn.addEventListener('click', addChip);
  f.add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addChip(); } });

  // ------------------------------------------------------------------------------------------ a run

  const RANK = { high: 0, medium: 1, low: 2, unverified: 3 };
  let run = null;

  function newRun(users) {
    const name = f.name.value.trim();
    const desc = f.desc.value.trim();
    const parts = nameParts(name);
    const known = new Set([...knownList(f.known.value), ...handlesIn(desc)].map((u) => u.toLowerCase()));
    return {
      users, name, desc, parts, known, kw: keywords(desc, parts), ctl: new AbortController(), started: Date.now(),
      found: new Map(), people: [], missing: [], limited: [], dropped: 0, done: 0, total: 0, eta: null, phase: 'running',
      engineCounts: null, peopleSites: [], took: null, error: null, adult: f.adult.checked, who: null, round2: [],
      net: new Map(), netDone: false, generic: new Map(), read: 0,
    };
  }

  function score(rec) {
    Object.assign(rec, assess({ ...rec.profile, username: rec.username, wd: rec.wd, linked: rec.linked }, run));
  }

  function card(rec, people) {
    const p = rec.profile || {};
    const url = safeUrl(p.url) || safeUrl(rec.url);
    const avatar = safeUrl(p.avatar);
    const title = (p.name && String(p.name).trim()) || (p.bare && rec.wd ? rec.wd.person : '') || rec.username || p.username || rec.site;
    const ava = h('div', { class: 'as-ava', 'aria-hidden': 'true' }, h('span', { text: (rec.site || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() }));
    if (avatar && avatar.startsWith('https:') && !rec.adult) { // pictures from adult sites are not loaded
      const img = h('img', { src: avatar, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
      img.addEventListener('error', () => img.remove());
      ava.append(img);
    }
    const facts = [];
    if (p.location) facts.push(h('span', null, svg(ICON.pin), h('span', { dir: 'auto', text: String(p.location).slice(0, 80) })));
    if (p.org) facts.push(h('span', { dir: 'auto', text: String(p.org).slice(0, 80) }));
    for (const [v, k] of p.stats || []) if (typeof v === 'number' && Number.isFinite(v)) facts.push(h('span', { text: `${fmtNum(v)} ${tr(k)}` }));
    const links = (p.links || []).map(([label, href]) => [label, safeUrl(href)]).filter((l) => l[1]).slice(0, 8);
    const potential = rec.state === 'potential';
    const conf = potential ? 'potential' : rec.conf;
    const badge = h('span', { class: `as-badge c-${conf}`, text: potential ? tr('checking_hit') : tr(rec.conf) });
    const why = potential ? [] : rec.why.map(([k, w]) => h('span', { class: k === 'why_none' || k === 'why_open' ? 'as-why-no' : 'as-why-ok', text: tr(k, { w }) }));
    const copyBtn = url ? h('button', { type: 'button', class: 'copy', onclick: (e) => copyText(url, e.currentTarget) }, svg(ICON.copy), h('span', { text: tr('copy') })) : null;
    return h('article', { class: `as-card${potential ? ' as-pending' : ''}`, 'data-conf': conf },
      ava,
      h('div', { class: 'as-body' },
        h('div', { class: 'as-top' }, h('b', { class: 'as-name', dir: 'auto', text: String(title).slice(0, 90) }), badge),
        h('div', { class: 'as-meta' }, h('span', { class: 'as-site', text: rec.site }), rec.adult ? h('span', { class: 'as-18', text: tr('adult_tag') }) : null,
          rec.username && !people ? h('span', { class: 'as-user ltr', text: `@${rec.username}` }) : null,
          people && p.username ? h('span', { class: 'as-user ltr', text: `@${p.username}` }) : null),
        p.bio ? h('p', { class: 'as-bio', dir: 'auto', text: String(p.bio).slice(0, 240) }) : null,
        !p.bio && p.bare && rec.wd?.about ? h('p', { class: 'as-bio', dir: 'auto', text: rec.wd.about }) : null,
        facts.length ? h('div', { class: 'as-facts' }, facts) : null,
        links.length ? h('div', { class: 'as-links' }, h('span', { text: tr('linked') }), links.map(([label, href]) => h('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow', text: label }))) : null,
        why.length ? h('div', { class: 'as-why' }, why) : null,
        h('div', { class: 'as-acts' },
          url ? h('a', { class: 'copy as-open', href: url, target: '_blank', rel: 'noopener noreferrer nofollow' }, svg(ICON.open), h('span', { text: tr('open') })) : null,
          copyBtn)));
  }

  function place(rec) {
    const el = card(rec, false);
    if (rec.el && rec.el.parentNode) rec.el.remove();
    rec.el = el;
    const rank = rec.state === 'potential' ? 4 : RANK[rec.conf];
    el.dataset.rank = rank;
    const after = [...o.cards.children].find((c) => Number(c.dataset.rank) > rank);
    o.cards.insertBefore(el, after || null);
    const q = norm(o.find.value.trim());
    if (q) el.classList.toggle('as-nomatch', !norm(el.textContent).includes(q));
  }

  /** Show only the cards that mention what was typed in the find box: a site, a name, a username, a word of a bio. */
  function applyFind() {
    const typed = o.find.value.trim();
    const q = norm(typed);
    if (q) o.cards.classList.remove('as-capped'); // look through every card, not the first 24
    let shown = 0;
    for (const el of o.cards.children) {
      const ok = !q || norm(el.textContent).includes(q);
      el.classList.toggle('as-nomatch', !ok);
      if (ok) shown++;
    }
    o.findNone.hidden = !q || shown > 0;
    o.findNone.textContent = tr('find_none', { q: typed });
    renderFilters();
  }

  /** The jumps in the status bar: one for each part of the results that is on the page, with its count. */
  function renderJump() {
    const n = { j_accounts: counts().all, j_people: run.people.filter((r) => r.match === 2).length };
    JUMPS.forEach(([key, target], i) => {
      o.jumpBtns[i].hidden = Boolean(target().hidden);
      o.jumpBtns[i].lastChild.textContent = n[key] ? fmtNum(n[key]) : '';
    });
  }

  function stopRun() {
    if (run) { run.phase = 'stopped'; run.ctl.abort(); }
  }

  function counts() {
    const c = { all: 0, high: 0, medium: 0, low: 0, unverified: 0 };
    for (const r of run.found.values()) {
      if (r.state !== 'found') continue;
      c.all++;
      c[r.conf]++;
    }
    return c;
  }

  function renderFilters() {
    const c = counts();
    const cur = o.cards.dataset.filter;
    o.filters.replaceChildren(...['all', 'high', 'medium', 'low', 'unverified'].filter((k) => k === 'all' || c[k]).map((k) => h('button', {
      type: 'button', 'aria-pressed': String(cur === k), onclick: () => { o.cards.dataset.filter = k; renderFilters(); },
    }, `${tr(k)} ${c[k]}`)));
    o.export.hidden = !c.all;
    const n = o.cards.children.length;
    o.showAll.hidden = !(o.cards.classList.contains('as-capped') && cur === 'all' && n > 24);
    o.showAll.textContent = tr('more', { n });
  }

  function renderProgress() {
    const pct = run.total ? Math.min(100, Math.floor((run.done * 100) / run.total)) : 0;
    o.bar.style.width = `${run.phase === 'running' ? pct : 100}%`;
    o.progress.dataset.phase = run.phase;
    const found = counts().all;
    const bits = [];
    if (run.phase === 'identity') bits.push(tr('identity'));
    else if (run.phase === 'loading') bits.push(tr('loading'));
    else if (run.phase === 'running') {
      bits.push(tr('checking', { n: fmtNum(run.done), total: fmtNum(run.total) }), tr('found_n', { n: found }));
      const possible = [...run.found.values()].filter((r) => r.state === 'potential').length;
      if (possible) bits.push(tr('possible_n', { n: possible }));
      if (run.read) bits.push(tr('read_n', { n: run.read }));
      if (run.eta != null && run.done > 4) bits.push(tr('eta', { t: fmtTime(run.eta) }));
    } else if (run.phase === 'done') {
      bits.push(tr('done', { t: fmtTime(run.took) }), tr('found_n', { n: found }));
      if (run.read) bits.push(tr('read_n', { n: run.read }));
    }
    else if (run.phase === 'stopped') bits.push(tr('stopped'), tr('found_n', { n: found }));
    else if (run.phase === 'failed') bits.push(run.error === 'lost' ? tr('lost') : tr('failed', { msg: run.error }));
    o.ptext.textContent = bits.join(' · ');
    renderJump();
  }

  function renderSummary() {
    const c = counts();
    const finished = run.phase !== 'running' && run.phase !== 'loading';
    o.empty.hidden = c.all > 0 || [...run.found.values()].some((r) => r.state === 'potential');
    o.empty.textContent = finished ? tr('accounts_empty') : tr('accounts_none');
    const group = (rows) => {
      const by = new Map();
      for (const r of rows) by.set(r.username, [...(by.get(r.username) || []), r.site]);
      return [...by].map(([u, sites]) => h('p', null, h('b', { class: 'ltr', text: `${u}: ` }), h('span', { text: sites.join(', ') })));
    };
    const missN = run.engineCounts ? run.engineCounts.missing : run.missing.length;
    const limN = run.engineCounts ? run.engineCounts.limited : run.limited.length;
    o.missing.hidden = !missN;
    o.missing.firstChild.textContent = tr('missing', { n: fmtNum(missN) });
    o.missing.lastChild.replaceChildren(...(run.engineCounts ? [] : group(run.missing)));
    o.limited.hidden = !limN;
    o.limited.firstChild.textContent = tr('limited', { n: fmtNum(limN) });
    o.limited.lastChild.replaceChildren(...(run.engineCounts ? [] : group(run.limited)));
    o.dropped.hidden = !run.dropped;
    o.dropped.textContent = tr('dropped', { n: run.dropped });
    renderFilters();
    renderDossier();
  }

  /** What the accounts rated high or medium say when put side by side. */
  function renderDossier() {
    const d = summarize([...run.found.values()]);
    const rows = [['d_names', d.names], ['d_places', d.places], ['d_orgs', d.orgs], ['d_users', d.users]].filter(([, list]) => list.length);
    o.dossier.hidden = !d.accounts || !(rows.length || d.photos.length || d.webs.length);
    if (o.dossier.hidden) return;
    o.dsub.textContent = tr('dossier_sub', { n: d.accounts });
    const link = (href, ...kids) => h('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, ...kids);
    o.dbody.replaceChildren(
      d.photos.length ? h('div', { class: 'as-drow' }, h('b', { text: tr('d_photos') }), h('div', { class: 'as-dphotos' }, d.photos.map((p) => {
        const img = h('img', { src: p.src, alt: p.site, title: p.site, loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
        const a = p.url ? link(p.url, img) : h('span', null, img);
        img.addEventListener('error', () => a.remove());
        return a;
      }))) : '',
      ...rows.map(([key, list]) => h('div', { class: 'as-drow' }, h('b', { text: tr(key) }),
        h('div', { class: 'as-dvals' }, list.map(([v, n]) => h('span', { class: key === 'd_users' ? 'ltr' : null, dir: key === 'd_users' ? null : 'auto' }, v, n > 1 ? h('i', { text: `×${n}` }) : null))))),
      d.webs.length ? h('div', { class: 'as-drow' }, h('b', { text: tr('d_webs') }),
        h('div', { class: 'as-dvals' }, d.webs.map((u) => link(u, u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 60))))) : '');
  }

  function renderPeople() {
    const sites = run.peopleSites.join(', ');
    o.people.hidden = !run.peopleSites.length;
    const list = run.people.filter((r) => r.match === 2).sort((a, b) => RANK[a.conf] - RANK[b.conf]);
    o.psub.textContent = list.length ? tr('people_sub', { sites }) : tr('people_none', { sites });
    o.pcards.replaceChildren(...list.map((r) => card(r, true)));
  }

  function renderManual() {
    const users = run.users;
    const done = (u, label) => [...run.found.values()].find((r) => r.state === 'found' && r.conf !== 'low' && String(r.username).toLowerCase() === u.toLowerCase()
      && (r.site === label || r.site.toLowerCase().startsWith(`${label.toLowerCase()} `)));
    const row = (u) => h('div', { class: 'as-mrow' }, h('b', { class: 'ltr', text: u }),
      h('div', { class: 'as-mlinks' }, MANUAL.map(([label, fn]) => {
        const link = (href, cls, title, ...kids) => h('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow', class: cls, title }, ...kids);
        if (!LOCAL) {
          const rec = done(u, label);
          return link((rec && safeUrl(rec.url)) || fn(u), rec ? 'as-mfound' : null, rec ? tr('manual_found') : null, rec ? svg(ICON.check) : null, label);
        }
        // On this computer the check answers. A tick needs more than a page that answered: a profile that was read, or
        // an account published for the person. Some networks answer the same for every name.
        const rec = [...run.found.values()].find((r) => r.state === 'found' && r.site === label && String(r.username).toLowerCase() === u.toLowerCase());
        const net = run.net.get(`${u.toLowerCase()}|${label}`);
        if (rec && (rec.wd || rec.linked || (rec.profile && !rec.profile.bare))) return link(safeUrl(rec.url) || fn(u), 'as-mfound', tr('manual_found'), svg(ICON.check), label);
        if (!rec && net && net.state === 'none') return h('span', { class: 'as-mnone', title: tr('net_none'), text: label });
        if (!rec && !net && !run.netDone) return h('span', { class: 'as-mwait', title: tr('net_wait'), text: label });
        const answered = rec || (net && net.state === 'found');
        return link((rec && safeUrl(rec.url)) || (net && safeUrl(net.url)) || fn(u), 'as-mask', tr(answered ? 'net_unsure' : 'net_refused'), label, h('i', { text: '?' }));
      })));
    const rows = users.slice(0, 4).map(row);
    if (users.length > 4) {
      const rest = h('div', { hidden: true }, users.slice(4).map(row));
      const more = h('button', { type: 'button', class: 'copy', onclick: () => { rest.hidden = false; more.remove(); } }, tr('more', { n: users.length }));
      rows.push(rest, more);
    }
    const byName = run.name && !LOCAL ? h('div', { class: 'as-mrow' }, h('b', { text: tr('by_name') }),
      h('div', { class: 'as-mlinks' }, BY_NAME.map(([label, fn]) => h('a', { href: fn(run.name, run.kw), target: '_blank', rel: 'noopener noreferrer nofollow', text: label })))) : null;
    o.manualBody.replaceChildren(byName || '', ...rows);
  }

  function snippet(labelKey, text) {
    const pre = h('pre', { text, dir: 'auto' });
    return h('div', null, h('b', { class: 'as-slabel', text: tr(labelKey) }),
      h('div', { class: 'snipbox' }, pre, h('button', { type: 'button', class: 'copy', onclick: (e) => copyText(text, e.currentTarget) }, h('span', { text: tr('copy_short') }))));
  }

  function renderDeeper() {
    const users = run.users.map(shellWord).join(' ');
    const prompt = [tr('agent_name', { guide: GUIDE, name: run.name || run.users[0] }), run.desc ? tr('agent_desc', { desc: run.desc.replace(/\s+/g, ' ') }) : '',
      run.users.length ? tr('agent_users', { users: run.users.join(', ') }) : '', run.adult ? tr('agent_adult') : ''].filter(Boolean).join(' ');
    const nsfw = run.adult ? ' --nsfw' : '';
    o.deeperBody.replaceChildren(...[
      LOCAL ? null : snippet('deeper_serve', `git clone https://github.com/MrKanhan/athar\nnode athar/skills/athar/scripts/serve.mjs${nsfw}`),
      LOCAL || !run.users.length ? null : snippet('deeper_cli', `node athar/skills/athar/scripts/check.mjs ${users}${nsfw} --out results.csv`),
      snippet('deeper_agent', prompt)].filter(Boolean));
  }

  function renderAll() {
    if (!run) return;
    renderWho();
    renderRound2();
    for (const rec of run.found.values()) if (rec.el) place(rec);
    renderProgress();
    renderSummary();
    renderPeople();
    renderManual();
    renderDeeper();
  }

  async function copyText(text, btn) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const area = h('textarea', { readonly: true, style: 'position:fixed;top:-1000px;opacity:0' });
      area.value = text;
      document.body.append(area);
      area.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
    }
    if (ok && btn) {
      btn.classList.add('done');
      const label = btn.querySelector('span');
      const before = label ? label.textContent : '';
      if (label) label.textContent = tr('copied');
      setTimeout(() => { btn.classList.remove('done'); if (label) label.textContent = before; }, 1500);
    }
  }

  function download(kind) {
    if (!run) return;
    const found = [...run.found.values()].filter((r) => r.state === 'found');
    const prof = (r) => ({
      site: r.site, username: r.username, url: safeUrl(r.profile?.url) || safeUrl(r.url), confidence: r.conf, ...(r.adult ? { adult: true } : {}),
      name: r.profile?.name || '', location: r.profile?.location || '', bio: r.profile?.bio || '',
      ...(r.profile?.org ? { work: r.profile.org } : {}), ...(safeUrl(r.profile?.web) ? { website: safeUrl(r.profile.web) } : {}),
      ...((r.profile?.links || []).length ? { links: r.profile.links.map((l) => safeUrl(l[1])).filter(Boolean) } : {}),
      reasons: r.why.map(([k, w]) => I18N.en[k].replace('{w}', w || '')),
    });
    const stamp = new Date().toISOString();
    let data;
    let type;
    if (kind === 'json') {
      data = JSON.stringify({
        tool: 'athar', engine: LOCAL ? 'local' : 'browser', generated: stamp,
        query: { name: run.name, description: run.desc, usernames: run.users },
        identity: run.who?.best ? { wikidata: run.who.best.id, name: run.who.best.label, description: run.who.best.description, certain: run.who.strong } : null,
        accounts: found.map(prof), people: run.people.filter((r) => r.match === 2).map(prof),
        ...(LOCAL ? { networks: [...run.net].map(([k, v]) => ({ username: k.slice(0, k.lastIndexOf('|')), network: k.slice(k.lastIndexOf('|') + 1),
          result: v.state === 'found' && !found.some((r) => `${String(r.username).toLowerCase()}|${r.site}` === k && (r.wd || r.linked || !r.profile?.bare)) ? 'unconfirmed' : v.state,
        })) } : {}),
        not_found: run.missing.map((r) => ({ site: r.site, username: r.username })),
        could_not_check: run.limited.map((r) => ({ site: r.site, username: r.username })),
      }, null, 2);
      type = 'application/json';
    } else {
      const rows = [['username', 'site', 'url', 'status', 'confidence', 'name', 'location']];
      for (const r of found) rows.push([r.username, r.site, safeUrl(r.profile?.url) || safeUrl(r.url), 'found', r.conf, r.profile?.name || '', r.profile?.location || '']);
      for (const r of run.missing) rows.push([r.username, r.site, r.url, 'not found', '', '', '']);
      for (const r of run.limited) rows.push([r.username, r.site, r.url, 'unknown', '', '', '']);
      data = `${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
      type = 'text/csv';
    }
    const slug = (run.name || run.users[0] || 'search').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'search';
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: `${type};charset=utf-8` })), download: `athar-${slug}.${kind}` });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ------------------------------------------------------------------------------------------ fetching

  const sleep = (ms, signal) => new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });

  /** { status, json, text } or { error }. Never sends cookies or a referrer. */
  async function get(url, signal, asText) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, TIMEOUT);
    try {
      const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      const text = await res.text();
      let json;
      if (!asText) {
        try { json = JSON.parse(text); } catch { json = undefined; }
      }
      return { status: res.status, json, text };
    } catch (e) {
      return { error: e && e.name === 'AbortError' ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }

  /** Ask one site about one username: a profile, null (no account) or undefined (could not tell). */
  async function checkSite(site, user, signal) {
    const r = await get(site.api(user), signal, site.text);
    if (r.error) return undefined;
    try {
      const p = site.read(r.status, r.json, user);
      if (p === null) return null;
      return p && typeof p === 'object' ? p : undefined;
    } catch {
      return undefined;
    }
  }

  /** Run tasks with at most 8 requests at a time, 2 per host (1 for a host that needs a gap between calls). */
  async function pool(tasks, worker, signal) {
    const byHost = new Map();
    for (const t of tasks) {
      if (!byHost.has(t.host)) byHost.set(t.host, []);
      byHost.get(t.host).push(t);
    }
    let active = 0;
    const waiting = [];
    const acquire = () => (active < 8 ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
    const release = () => { const w = waiting.shift(); if (w) w(); else active--; };
    await Promise.all([...byHost.values()].map((list) => {
      const gap = list[0].gap || 0;
      return Promise.all(Array.from({ length: Math.min(gap ? 1 : 2, list.length) }, async () => {
        while (list.length && !signal.aborted) {
          const t = list.shift();
          await acquire();
          try { await worker(t); } finally { release(); }
          if (gap && list.length) await sleep(gap, signal);
        }
      }));
    }));
  }

  function tick() {
    run.done++;
    const el = (Date.now() - run.started) / 1000;
    run.eta = run.done ? (el / run.done) * (run.total - run.done) : null;
    renderProgress();
  }

  function addFound(site, username, profile, url, state = 'found', adult = false) {
    const key = `${username.toLowerCase()}|${site}`;
    const rec = run.found.get(key) || { site, username, url };
    if (adult) rec.adult = true;
    rec.profile = profile || rec.profile || { bare: true };
    rec.state = state === 'potential' && (rec.wd || rec.linked) ? 'found' : state; // published accounts stay found
    if (url) rec.url = url;
    score(rec);
    run.found.set(key, rec);
    place(rec);
    if (profile) harvest(rec);
    renderSummary();
    return rec;
  }

  /** An account published by a source rather than checked: { wd } (Wikidata) or { linked } (a link on a profile). */
  function addPublished(site, username, url, how) {
    const key = `${username.toLowerCase()}|${site}`;
    const rec = run.found.get(key);
    if (rec) {
      if (how.wd && (!rec.wd || (how.wd.strong && !rec.wd.strong))) rec.wd = how.wd;
      if (how.linked && (!rec.linked || (how.linked.strong && !rec.linked.strong))) rec.linked = how.linked;
      if (rec.state === 'potential') rec.state = 'found';
      score(rec);
      place(rec);
    } else {
      const nrec = { site, username, url, profile: { bare: true }, state: 'found', ...how };
      score(nrec);
      run.found.set(key, nrec);
      place(nrec);
    }
    renderSummary();
  }

  /** Links on a profile that matches (high or medium) to accounts on other networks become found accounts too. */
  function harvest(rec) {
    if (rec.state !== 'found' || (rec.conf !== 'high' && rec.conf !== 'medium')) return;
    const from = `${rec.site} @${rec.username}`;
    for (const [, href] of rec.profile?.links || []) {
      const a = accountFromUrl(href);
      if (!a || (a.site === rec.site && a.username.toLowerCase() === String(rec.username).toLowerCase())) continue;
      addPublished(a.site, a.username, a.url, { linked: { from, strong: rec.conf === 'high' } });
    }
  }

  const WIKIDATA = 'https://www.wikidata.org/w/api.php';
  const SORANI = /[ڕۆێڵەڤ]/;

  /**
   * Look the name up on Wikidata. The people found are shown; when one of them is clearly the person, their published
   * accounts become found accounts and their usernames join the search.
   */
  async function identify(signal) {
    const queries = [];
    if (ARABIC.test(run.name)) {
      queries.push([run.name, SORANI.test(run.name) ? 'ckb' : 'ar']);
      const latin = run.parts.map((p) => p.latin || p.orig).join(' ');
      if (latin && !ARABIC.test(latin)) queries.push([latin, 'en']);
    } else queries.push([run.name, 'en']);
    const ids = [];
    const exact = new Set(); // found under exactly the name typed (its label, or an alias such as a full legal name)
    for (const [q, l] of queries) {
      const r = await get(`${WIKIDATA}?action=wbsearchentities&search=${enc(q)}&language=${l}&uselang=${l}&type=item&limit=7&format=json&origin=*`, signal);
      for (const it of r.json?.search || []) {
        if (!/^Q\d+$/.test(it.id)) continue;
        if (!ids.includes(it.id)) ids.push(it.id);
        if (sameName(it.label, q) || sameName(it.match?.text, q)) exact.add(it.id);
      }
    }
    if (!ids.length || signal.aborted) return;
    const r = await get(`${WIKIDATA}?action=wbgetentities&ids=${ids.slice(0, 10).join('%7C')}&props=claims%7Cdescriptions%7Clabels%7Csitelinks&languages=en%7Car%7Cckb&format=json&origin=*`, signal);
    const people = ids.map((id) => r.json?.entities?.[id]).map((e) => (e ? wdPerson(e, lang, { adult: run.adult }) : null)).filter(Boolean).slice(0, 4);
    for (const p of people) p.exact = exact.has(p.id);
    if (!people.length || signal.aborted) return;
    // The Wikipedia summary says more than Wikidata's one line, for telling namesakes apart. It is read in the
    // description's language, not the page's: an English description finds nothing in an Arabic article.
    const said = run.desc || '';
    const textLang = !said ? lang : !ARABIC.test(said) ? 'en' : SORANI.test(said) ? 'ckb' : 'ar';
    const order = [...new Set([textLang, ...(textLang === 'ckb' ? ['ar'] : []), lang, 'en', 'ar', 'ckb'])];
    await Promise.all(people.map(async (p) => {
      const wiki = order.find((l) => p.wiki[l]);
      if (!wiki) return;
      const s = await get(`https://${wiki}.wikipedia.org/api/rest_v1/page/summary/${enc(p.wiki[wiki].replace(/ /g, '_'))}`, signal);
      if (s.status !== 200 || !s.json) return;
      p.extract = typeof s.json.extract === 'string' ? s.json.extract : '';
      p.thumb = safeUrl(s.json.thumbnail?.source);
      p.page = safeUrl(s.json.content_urls?.desktop?.page);
    }));
    if (signal.aborted) return;
    run.who = pickPerson(people, run);
    const best = run.who.best;
    if (best) {
      const about = [best.label, best.description].filter(Boolean).join(', ');
      for (const a of best.accounts) {
        if (a.kind === 'id' || !a.username) continue;
        addPublished(a.site, a.username, a.url, { wd: { person: best.label, strong: run.who.strong, about } });
      }
      chips.wd = [...new Set(best.accounts.filter((a) => a.kind === 'user' && a.username).map((a) => a.username))];
      chips.wdSure = run.who.strong;
      renderChips();
    }
    renderWho();
  }

  function renderWho() {
    const who = run?.who;
    o.who.hidden = !who || !who.people.length;
    if (o.who.hidden) return;
    o.wnote.hidden = Boolean(who.best && who.strong);
    o.wnote.textContent = who.best ? tr(run.kw.length ? 'who_tie' : 'who_fame') : tr('who_unsure');
    o.wcards.replaceChildren(...who.people.map((p) => {
      const best = who.best && who.best.id === p.id;
      const img = safeUrl(p.thumb || p.image);
      const ava = h('div', { class: 'as-ava', 'aria-hidden': 'true' }, h('span', { text: String(p.label).slice(0, 1).toUpperCase() }));
      if (img && img.startsWith('https:')) {
        const el = h('img', { src: img, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
        el.addEventListener('error', () => el.remove());
        ava.append(el);
      }
      const years = p.born ? ` (${p.born}${p.died ? `–${p.died}` : ''})` : '';
      const wikiPage = p.page || null;
      return h('article', { class: `as-card as-person${best ? ' as-best' : ''}`, 'data-conf': best ? 'high' : 'low' },
        ava,
        h('div', { class: 'as-body' },
          h('div', { class: 'as-top' }, h('b', { class: 'as-name', dir: 'auto', text: `${p.label}${years}` }),
            best ? h('span', { class: 'as-badge c-high', text: tr('who_best') }) : null),
          p.description ? h('p', { class: 'as-bio', dir: 'auto', text: p.description }) : null,
          p.extract && (best || !who.best) ? h('p', { class: 'as-hint', dir: 'auto', text: p.extract.length > 260 ? `${p.extract.slice(0, 257)}…` : p.extract }) : null,
          p.ev && p.ev.length ? h('div', { class: 'as-why' }, p.ev.map((w) => h('span', { class: 'as-why-ok', text: tr('why_kw', { w }) }))) : null,
          p.accounts.length ? h('div', { class: 'as-links' }, h('span', { text: tr('who_accounts') }),
            p.accounts.slice(0, 24).map((a) => h('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer nofollow', text: a.username && a.kind !== 'web' ? `${a.site} @${a.username}` : a.site }))) : null,
          h('div', { class: 'as-acts' },
            wikiPage ? h('a', { class: 'copy as-open', href: wikiPage, target: '_blank', rel: 'noopener noreferrer' }, svg(ICON.open), h('span', { text: tr('who_wiki') })) : null,
            h('a', { class: 'copy as-open', href: `https://www.wikidata.org/wiki/${p.id}`, target: '_blank', rel: 'noopener noreferrer' }, svg(ICON.open), h('span', { text: tr('who_wd') })))));
    }));
  }

  async function peopleSearch(signal) {
    if (!run.parts.length || run.name.length < 3) return;
    run.peopleSites = PEOPLE.map((p) => p.name);
    renderPeople();
    await Promise.all(PEOPLE.map(async (src) => {
      const r = await get(src.api(run.name), signal);
      let list;
      try { list = r.error || r.status !== 200 ? undefined : src.read(r.json); } catch { list = undefined; }
      if (signal.aborted) return;
      if (!LOCAL) tick();
      if (!list) return;
      const detail = src.detail && SITES.find((s) => s.name === src.detail);
      for (const [i, p] of list.slice(0, 8).entries()) {
        let prof = p;
        if (detail && p.username && i < 3) prof = (await checkSite(detail, p.username, signal)) || p;
        const rec = { site: src.name, profile: { ...prof, username: p.username }, url: p.url, state: 'found' };
        rec.match = detail ? (nameMatch(prof.name, run.parts) || 2) : nameMatch(prof.name, run.parts);
        Object.assign(rec, assess({ ...rec.profile, username: null }, run));
        run.people.push(rec);
      }
      renderPeople();
    }));
  }

  async function runBrowser() {
    const { signal } = run.ctl;
    const tasks = [];
    for (const user of run.users) {
      for (const site of SITES) {
        if (site.re.test(user)) tasks.push({ site, user, host: site.host, gap: site.gap });
      }
    }
    run.total = tasks.length + (run.parts.length && run.name.length >= 3 ? PEOPLE.length : 0);
    renderProgress();
    const work = async ({ site, user }) => {
      const p = await checkSite(site, user, signal);
      if (signal.aborted) return;
      if (p === null) run.missing.push({ site: site.name, username: user, url: site.page(user) });
      else if (p === undefined) run.limited.push({ site: site.name, username: user, url: site.page(user) });
      else addFound(site.name, user, p, p.url || site.page(user));
      tick();
      renderSummary();
    };
    await Promise.all([peopleSearch(signal), pool(tasks, work, signal)]);
    // A second round: usernames learned from links on matching profiles, checked on the same sites.
    const fresh = linkedUsernames(4);
    if (!fresh.length || signal.aborted) return;
    run.round2 = fresh;
    run.users.push(...fresh);
    const more = [];
    for (const user of fresh) for (const site of SITES) if (site.re.test(user)) more.push({ site, user, host: site.host, gap: site.gap });
    run.total += more.length;
    renderRound2();
    renderManual();
    renderDeeper();
    renderProgress();
    await pool(more, work, signal);
  }

  /** Usernames on accounts linked from matching profiles that have not been searched yet. */
  function linkedUsernames(max) {
    const seen = new Set(run.users.map((u) => u.toLowerCase()));
    return [...new Set([...run.found.values()].filter((r) => r.linked && r.state === 'found').map((r) => String(r.username)))]
      .filter((u) => /^[A-Za-z0-9._-]{2,40}$/.test(u) && !seen.has(u.toLowerCase())).slice(0, max);
  }

  function renderRound2() {
    o.round2.hidden = !run.round2.length;
    o.round2.textContent = run.round2.length ? tr('round2', { users: run.round2.join(', ') }) : '';
  }

  /** Engine rows on a site with a public API get its profile, so they can be scored like the rest. */
  async function enrich(rec, signal) {
    let host = '';
    try { host = new URL(rec.url).host.replace(/^www\./, ''); } catch { return; }
    const site = SITES.find((s) => s.pageHost === host && s.re.test(rec.username));
    if (!site) return;
    const p = await checkSite(site, rec.username, signal);
    if (p && !signal.aborted) addFound(rec.site, rec.username, p, rec.url);
  }

  /** A profile serve.mjs read from a hit's page. What a site says on every page (its own name, slogan or logo) is dropped. */
  function addProfile(ev) {
    const rec = run.found.get(`${String(ev.username).toLowerCase()}|${ev.site}`);
    if (!rec || (rec.profile && !rec.profile.bare && !rec.profile.page)) return; // gone, or already read from the site's API
    const users = new Set([...run.users.map((u) => u.toLowerCase()), ...run.known]);
    const p = pageProfile(ev.profile, users);
    if (!p) return;
    run.read++;
    const stock = run.generic.get(ev.site) || { name: new Set(), bio: new Set(), avatar: new Set() };
    run.generic.set(ev.site, stock);
    const changed = new Set();
    for (const k of ['name', 'bio', 'avatar']) {
      if (!p[k] || (k === 'name' && nameMatch(p[k], run.parts))) continue;
      for (const other of run.found.values()) {
        if (other !== rec && other.site === ev.site && other.profile?.page && other.profile[k] === p[k]) {
          stock[k].add(p[k]);
          delete other.profile[k];
          changed.add(other);
        }
      }
      if (stock[k].has(p[k])) delete p[k];
    }
    for (const other of changed) {
      if (emptyProfile(other.profile)) other.profile = { bare: true };
      score(other);
      place(other);
    }
    if (emptyProfile(p)) { renderProgress(); return; }
    addFound(ev.site, ev.username, p, rec.url, rec.state, rec.adult);
  }

  /** One pass of the full check for `users`. Resolves to true when it ran to its end (or was stopped by the server). */
  async function enginePass(users, signal) {
    const lists = { quick: { source: 'sherlock' }, std: { source: 'all' }, deep: { source: 'all', top: 2000 }, all: { source: 'all', top: 0 } }[f.lists.value] || {};
    run.phase = 'loading';
    run.done = 0;
    run.eta = null;
    renderProgress();
    let res;
    try {
      res = await fetch('/api/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ usernames: users, ...lists, nsfw: run.adult }),
      });
    } catch (e) {
      if (!signal.aborted) throw new Error('lost');
      return false;
    }
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let doneEvent = null;
    // A main network keeps its usual name, so a hit joins the account already listed from Wikidata or a link.
    const labels = new Map();
    const label = (r) => {
      if (!labels.has(r.site)) labels.set(r.site, networkOf(r) || r.site);
      return labels.get(r.site);
    };
    const handle = (ev) => {
      if (ev.type === 'start') { run.phase = 'running'; run.total = ev.total + ev.calibration; } else if (ev.type === 'hit') {
        addFound(label(ev), ev.username, null, ev.url, 'potential', ev.adult);
      } else if (ev.type === 'profile') addProfile({ ...ev, site: labels.get(ev.site) || ev.site });
      else if (ev.type === 'progress') {
        run.phase = 'running';
        run.done = ev.n;
        run.total = ev.total;
        run.eta = ev.eta;
      } else if (ev.type === 'done') doneEvent = ev;
      else if (ev.type === 'error') throw new Error(ev.message);
      renderProgress();
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (line) handle(JSON.parse(line));
        }
      }
    } catch (e) {
      if (signal.aborted) return false;
      throw e.name === 'TypeError' ? new Error('lost') : e;
    }
    if (!doneEvent) {
      if (!signal.aborted) throw new Error('lost');
      return false;
    }
    const claimed = new Set();
    for (const r of doneEvent.rows) {
      if (r.status === 'CLAIMED') {
        claimed.add(`${r.username.toLowerCase()}|${label(r)}`);
        addFound(label(r), r.username, null, r.url, 'found', r.adult);
      } else if (r.status === 'AVAILABLE') run.missing.push({ site: r.site, username: r.username, url: r.url });
      else if (r.status === 'WAF' || r.status === 'UNKNOWN') run.limited.push({ site: r.site, username: r.username, url: r.url });
    }
    for (const [key, rec] of run.found) {
      if (rec.state === 'potential' && !claimed.has(key)) {
        rec.el?.remove();
        run.found.delete(key);
        run.dropped++;
      }
    }
    for (const [key, v] of networkStatus(doneEvent.rows)) run.net.set(key, v);
    const before = run.engineCounts || { missing: 0, limited: 0 };
    run.engineCounts = {
      missing: before.missing + (doneEvent.counts.AVAILABLE || 0), limited: before.limited + (doneEvent.counts.WAF || 0) + (doneEvent.counts.UNKNOWN || 0),
    };
    if (doneEvent.interrupted) run.phase = 'stopped';
    // Now that calibration has confirmed them, the accounts that matching profiles link to count too.
    for (const rec of [...run.found.values()]) if (rec.state === 'found' && rec.profile && !rec.profile.bare) harvest(rec);
    renderSummary();
    const mine = new Set(users.map((u) => u.toLowerCase()));
    await Promise.all([...run.found.values()].filter((rec) => mine.has(String(rec.username).toLowerCase())).map((rec) => enrich(rec, signal)));
    return !doneEvent.interrupted;
  }

  async function runLocal() {
    const { signal } = run.ctl;
    const people = peopleSearch(signal);
    const finished = await enginePass(run.users, signal);
    await people;
    // A second round: usernames learned from accounts that matching profiles link to, on every site as well.
    const fresh = finished && !signal.aborted ? linkedUsernames(3) : [];
    if (fresh.length) {
      run.round2 = fresh;
      run.users.push(...fresh);
      renderRound2();
      renderManual();
      renderDeeper();
      await enginePass(fresh, signal);
    }
    run.netDone = true;
  }

  async function start() {
    f.error.hidden = true;
    const users = currentUsers().slice(0, LOCAL ? MAX_LOCAL : MAX_BROWSER);
    if (!users.length && (LOCAL || !f.name.value.trim())) { f.error.textContent = tr('need_input'); f.error.hidden = false; return; }
    if (run) run.ctl.abort();
    run = newRun(users);
    const mine = run;
    o.cards.replaceChildren();
    o.find.value = '';
    o.findNone.hidden = true;
    o.cards.dataset.filter = 'all';
    o.cards.classList.add('as-capped');
    o.out.hidden = false;
    f.go.disabled = true;
    f.stop.hidden = false;
    o.stop2.hidden = false;
    renderAll();
    // On a phone the form fills the screen: bring the results up. On a wide screen, only as far as needed.
    o.progress.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: matchMedia('(max-width:720px)').matches ? 'start' : 'nearest' });
    try {
      if (mine.name.length >= 3 && mine.parts.length) { // first, who the name may belong to; their published accounts join in
        mine.phase = 'identity';
        renderProgress();
        try { await identify(mine.ctl.signal); } catch { /* Wikidata only adds to the search */ }
        if (run !== mine) return;
        if (!mine.ctl.signal.aborted) {
          const next = currentUsers().slice(0, LOCAL ? MAX_LOCAL : MAX_BROWSER);
          if (next.length) mine.users = next;
          mine.phase = LOCAL ? 'loading' : 'running';
          renderAll();
        }
      }
      if (!mine.ctl.signal.aborted) {
        if (LOCAL) await runLocal();
        else await runBrowser();
      }
      if (mine.phase !== 'stopped') mine.phase = mine.ctl.signal.aborted ? 'stopped' : 'done';
    } catch (e) {
      mine.phase = 'failed';
      mine.error = e.message;
    }
    if (run !== mine) return;
    for (const rec of run.found.values()) {
      if (rec.state === 'potential') {
        rec.state = 'found';
        score(rec);
      }
    }
    run.took = (Date.now() - run.started) / 1000;
    run.netDone = true;
    f.go.disabled = false;
    f.stop.hidden = true;
    o.stop2.hidden = true;
    renderAll();
  }

  f.form.addEventListener('submit', (e) => { e.preventDefault(); start(); });
  f.stop.addEventListener('click', stopRun);

  // ------------------------------------------------------------------------------------------ language

  function setLang(next) {
    lang = I18N[next] ? next : 'en';
    applyStatic();
    renderChips();
    if (run) renderAll();
  }
  new MutationObserver(() => { if (root.lang !== lang) setLang(root.lang); }).observe(root, { attributes: true, attributeFilter: ['lang'] });

  // The page served by serve.mjs has its own language and theme buttons (the website has its own script for them).
  if (LOCAL) {
    const store = (k, v) => { try { localStorage.setItem(`athar.${k}`, v); } catch { /* storage blocked */ } };
    const load = (k) => { try { return localStorage.getItem(`athar.${k}`); } catch { return null; } };
    const q = new URLSearchParams(location.search);
    let theme = ['auto', 'light', 'dark'].includes(q.get('theme') || load('theme')) ? (q.get('theme') || load('theme')) : 'auto';
    const media = matchMedia('(prefers-color-scheme: dark)');
    const paint = () => { root.dataset.scheme = theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme; };
    const setPageLang = (l) => {
      root.lang = l;
      if (l !== 'en') root.setAttribute('data-plain', ''); else root.removeAttribute('data-plain');
      document.querySelectorAll('[data-as-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.asLang === l)));
    };
    const first = q.get('lang') || load('lang');
    setPageLang(I18N[first] ? first : 'en');
    paint();
    media.addEventListener?.('change', paint);
    document.querySelectorAll('[data-as-lang]').forEach((b) => b.addEventListener('click', () => { store('lang', b.dataset.asLang); setPageLang(b.dataset.asLang); }));
    document.getElementById('as-theme')?.addEventListener('click', () => {
      theme = { auto: 'light', light: 'dark', dark: 'auto' }[theme];
      store('theme', theme);
      paint();
    });
    lang = root.lang;
  }

  if (LOCAL) {
    fetch('/api/info', { cache: 'no-store' }).then((r) => r.json()).then((info) => { if (info.nsfw === true) f.adult.checked = true; }, () => {});
  }

  applyStatic();
  renderChips();
  window.AtharSearch = { setLang, core };

  // ------------------------------------------------------------------------------------------ style

  function STYLE() {
    return `
.as .as-form{gap:18px}
.as-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}
.as-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.as-wide{grid-column:1/-1}
.as-label{display:flex;gap:8px;align-items:baseline;font-size:14px}
.as-label i{font-style:normal;color:var(--faint);font-size:12.5px}
.as input,.as textarea,.as select{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--line2);border-radius:12px;padding:11px 13px;min-height:46px;width:100%;min-width:0}
.as textarea{resize:vertical;min-height:72px;line-height:1.5}
.as input:focus,.as textarea:focus,.as select:focus{outline:2px solid color-mix(in srgb,var(--brand) 55%,transparent);outline-offset:1px;border-color:var(--brand)}
.as-variants{border-top:1px dashed var(--line2);padding-top:14px}
.as-vhead{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin-bottom:10px}
.as-vhead small,.as-hint{color:var(--muted);font-size:13.5px}
.as-hint{margin:6px 0 0}
.as-chipbox{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.as-adult-opt{display:flex;flex-direction:column;gap:4px}
.as-check{display:inline-flex;align-items:center;gap:10px;font-weight:600;cursor:pointer;width:fit-content}
.as-check input{width:18px;height:18px;margin:0;accent-color:var(--brand)}
.as-18{font:700 11px/1.6 var(--mono);color:#b42318;background:color-mix(in srgb,#b42318 12%,transparent);border-radius:6px;padding:0 6px}
.as-chip.as-chip-wd{box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--brand) 55%,transparent)}
.as-mlinks a.as-mfound{color:var(--ok,#15803d);display:inline-flex;align-items:center;gap:3px}
.as-mlinks a.as-mfound svg.i{width:14px;height:14px}
.as-who .as-cards{align-items:start;margin-top:12px}
.as-person.as-best{border-color:color-mix(in srgb,var(--ok,#15803d) 55%,var(--line))}
.as-person .as-links a{white-space:nowrap}
.as-chips{display:contents}
.as-chip{display:inline-flex;align-items:center;gap:2px;background:var(--brand-soft);color:var(--brand);border-radius:99px;padding:3px 4px 3px 12px;font:600 13.5px/1.6 var(--mono)}
.as-chip.as-over{opacity:.45;text-decoration:line-through}
.as-chip button{border:0;background:transparent;color:inherit;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;cursor:pointer;padding:0}
.as-chip button:hover{background:color-mix(in srgb,var(--brand) 18%,transparent)}
.as-chip svg.i{width:14px;height:14px}
.as-add{display:inline-flex;align-items:center;gap:4px}
.as .as-addin{width:170px;min-height:34px;padding:5px 10px;border-radius:99px;font:13.5px var(--mono)}
.as-addbtn{width:34px;height:34px;border-radius:50%;border:1px solid var(--line2);background:var(--card);display:grid;place-items:center;cursor:pointer;color:var(--text)}
.as-addbtn svg.i{width:16px;height:16px}
.as-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.as-go[disabled]{opacity:.6;cursor:progress;transform:none}
.as-stop[hidden]{display:none}
.as-engine{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:13.5px;font-weight:600}
.as-dot{width:9px;height:9px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 4px var(--ok-soft);flex:none}
.as-note{margin:0;color:var(--faint);font-size:13px}
.as-error{margin:0;color:var(--bad);font-weight:700}
.as-out{margin-top:22px;display:flex;flex-direction:column;gap:22px}
.as-out[hidden],.as-block[hidden]{display:none}
.as .as-progress{padding:0;gap:0;position:sticky;top:calc(var(--top,64px) + 8px);z-index:5;overflow:hidden;border-radius:16px;scroll-margin-top:calc(var(--top,64px) + 8px);
  background:color-mix(in srgb,var(--card) 90%,transparent);backdrop-filter:saturate(1.4) blur(14px);-webkit-backdrop-filter:saturate(1.4) blur(14px)}
.as-bar{height:4px;background:var(--bg2);overflow:hidden}
.as-pmain{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:10px 14px}
.as-prow{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 300px}
.as-pstop{display:inline-flex;align-items:center;gap:6px;flex:none;border:1px solid color-mix(in srgb,var(--bad) 35%,var(--line));background:color-mix(in srgb,var(--bad) 10%,var(--card));color:var(--bad);border-radius:99px;padding:5px 13px;min-height:36px;font-size:13px;font-weight:700;cursor:pointer}
.as-pstop[hidden]{display:none}
.as-pstop svg.i{width:13px;height:13px}
.as-jump{display:flex;gap:6px;flex:0 1 auto;max-width:100%;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
.as-jump::-webkit-scrollbar,.as-filters::-webkit-scrollbar,.as-dphotos::-webkit-scrollbar{display:none}
.as-jump button{flex:none;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--bg2);color:var(--text);border-radius:99px;padding:5px 13px;min-height:36px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
.as-jump button:hover{border-color:var(--brand);color:var(--brand)}
.as-jump button[hidden]{display:none}
.as-jump i{font-style:normal;font-size:12px;color:var(--muted)}
.as-jump i:empty{display:none}
.as-block,.as .as-form{scroll-margin-top:calc(var(--top,64px) + 84px)}
.as-bar i{display:block;height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--brand),var(--brand2));transition:width .3s ease}
.as-progress[data-phase=loading] .as-bar i,.as-progress[data-phase=running] .as-bar i{background-size:200% 100%;animation:as-flow 1.4s linear infinite;background-image:linear-gradient(90deg,var(--brand),var(--brand2),var(--brand))}
.as-progress[data-phase=loading] .as-bar i{width:100%!important;opacity:.45}
.as-progress[data-phase=failed] .as-ptext{color:var(--bad)}
@keyframes as-flow{to{background-position:-200% 0}}
.as-ptext{font-weight:700;font-size:14px;line-height:1.4;min-width:0;flex:1}
.as .as-block{display:flex;flex-direction:column;padding:0}
.as-block h3{font-size:20px;margin:0;letter-spacing:-.01em}
.as-bhead{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:12px}
.as-tools{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:center;margin-bottom:14px}
.as .as-filters{flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:none;overscroll-behavior-x:contain}
.as .as-filters button{flex:none;white-space:nowrap;min-height:38px}
.as .as-find{flex:1 1 220px;width:auto;min-height:44px;padding:8px 14px}
.as-card.as-nomatch{display:none!important}
.as-bhead h3{margin-inline-end:auto}
.as-filters button{min-width:0;font-weight:700}
.as-export{display:flex;gap:6px;align-items:center;color:var(--muted);font-size:13px;font-weight:700}
.as-export[hidden]{display:none}
.as-export .copy{min-height:34px;padding:5px 10px}
.as-export svg.i{width:16px;height:16px}
.as-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.as-cards[data-filter]:not([data-filter=all]) .as-card:not([data-conf=potential]){display:none}
.as-capped[data-filter=all]>.as-card:nth-child(n+25){display:none}
.as-showall{align-self:flex-start;margin-top:14px}
.as-showall[hidden]{display:none}
.as-cards[data-filter=high] .as-card[data-conf=high],.as-cards[data-filter=medium] .as-card[data-conf=medium],
.as-cards[data-filter=low] .as-card[data-conf=low],.as-cards[data-filter=unverified] .as-card[data-conf=unverified]{display:flex}
.as-card{display:flex;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;box-shadow:var(--shadow);min-width:0;animation:as-in .35s ease both}
.as-card[data-conf=high]{border-color:color-mix(in srgb,var(--ok) 45%,var(--line))}
.as-card.as-pending{opacity:.75;border-style:dashed}
@keyframes as-in{from{opacity:0;transform:translateY(6px)}}
.as-ava{width:52px;height:52px;border-radius:14px;flex:none;position:relative;overflow:hidden;background:linear-gradient(135deg,var(--brand),var(--brand2));display:grid;place-items:center;color:#fff;font-weight:800;font-size:20px}
.as-ava img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:var(--bg2)}
.as-body{min-width:0;flex:1;display:flex;flex-direction:column;gap:5px}
.as-top{display:flex;gap:8px;align-items:flex-start;justify-content:space-between}
.as-name{font-size:16px;line-height:1.35;overflow-wrap:anywhere}
.as-badge{flex:none;font-size:11.5px;font-weight:800;border-radius:99px;padding:2px 9px;text-transform:uppercase;letter-spacing:.04em}
:lang(ar) .as-badge,:lang(ckb) .as-badge{text-transform:none;letter-spacing:0}
.c-high{background:var(--ok-soft);color:var(--ok)}.c-medium{background:var(--warn-soft);color:var(--warn)}
.c-low,.c-unverified{background:var(--gray-soft);color:var(--gray)}.c-potential{background:var(--brand-soft);color:var(--brand)}
.as-meta{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:13px;color:var(--muted)}
.as-site{font-weight:700;color:var(--text)}
.as-user{font-family:var(--mono);font-size:12.5px;overflow-wrap:anywhere}
.as-bio{margin:2px 0 0;font-size:14px;color:var(--text);overflow-wrap:anywhere}
.as-facts,.as-links,.as-why{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px;color:var(--muted)}
.as-facts span{display:inline-flex;gap:4px;align-items:center}
.as-facts svg.i{width:14px;height:14px}
.as-links a{font-weight:700}
.as-why span{border-radius:8px;padding:1px 8px;font-size:12.5px;font-weight:700}
.as-why-ok{background:var(--ok-soft);color:var(--ok)}
.as-why-no{background:var(--gray-soft);color:var(--gray)}
.as-acts{display:flex;gap:8px;margin-top:6px}
.as-acts .copy{min-height:34px;padding:5px 11px;font-size:13px}
.as-acts svg.i{width:15px;height:15px}
.as-open:hover{text-decoration:none}
.as-empty{color:var(--muted);margin:0}
.as-empty[hidden],.as-more[hidden],.as-hint[hidden]{display:none}
.as-more{margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--card)}
.as-more summary{cursor:pointer;font-weight:700;font-size:14px}
.as-list p{margin:8px 0 0;font-size:13.5px;color:var(--muted)}
.as-manual{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.as-mrow{display:grid;grid-template-columns:160px minmax(0,1fr);gap:8px 14px;align-items:baseline;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px}
.as-mrow b{font-size:13.5px;overflow-wrap:anywhere}
.as-mrow b.ltr{font-family:var(--mono)}
.as-mlinks{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px;font-weight:600}
.as-manual>.copy{align-self:flex-start}
.as-mlinks .as-mnone{color:var(--faint);text-decoration:line-through;font-weight:500}
.as-mlinks .as-mwait{color:var(--faint);font-weight:500}
.as-mlinks a.as-mask{color:var(--muted);display:inline-flex;align-items:center;gap:4px}
.as-mlinks a.as-mask i{font-style:normal;font-size:11px;font-weight:800;width:16px;height:16px;border-radius:50%;display:grid;place-items:center;background:var(--warn-soft);color:var(--warn)}
.as-dossier{display:flex;flex-direction:column;gap:12px;margin-top:12px;background:var(--card);border:1px solid color-mix(in srgb,var(--brand) 35%,var(--line));border-radius:16px;padding:16px 18px;box-shadow:var(--shadow)}
.as-drow{display:grid;grid-template-columns:130px minmax(0,1fr);gap:6px 14px;align-items:center}
.as-drow>b{font-size:13.5px;color:var(--muted)}
.as-dvals{display:flex;flex-wrap:wrap;gap:6px 8px;font-size:14px}
.as-dvals>span,.as-dvals>a{background:var(--bg2);border-radius:99px;padding:3px 11px;font-weight:600;overflow-wrap:anywhere;display:inline-flex;gap:6px;align-items:baseline}
.as-dvals>span.ltr{font-family:var(--mono);font-size:13px}
.as-dvals i{font-style:normal;color:var(--muted);font-size:12px;font-weight:700}
.as-dphotos{display:flex;flex-wrap:wrap;gap:8px}
.as-dphotos a,.as-dphotos span{width:56px;height:56px;border-radius:14px;overflow:hidden;background:var(--bg2);display:block;border:1px solid var(--line)}
.as-dphotos img{width:100%;height:100%;object-fit:cover;display:block}
.as-deeper{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin-top:12px}
.as-slabel{display:block;font-size:14px;margin-bottom:6px}
.as-deeper .snipbox{margin-top:0}
.as-deeper pre{white-space:pre-wrap}
.as-engine{align-items:flex-start;line-height:1.45;flex:1 1 260px;min-width:0}
.as-dot{margin-top:6px}
.as-bio{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;line-clamp:4;overflow:hidden}
.as-links{gap:6px;align-items:center}
.as-links a{background:var(--bg2);border:1px solid var(--line);border-radius:99px;padding:1px 10px;font-size:12.5px;font-weight:600;white-space:nowrap}
.as-links a:hover{text-decoration:none;border-color:var(--brand)}
.as-mlinks{gap:6px 8px;font-size:13.5px}
.as-mlinks>a,.as-mlinks>span{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:4px 12px;border-radius:99px;border:1px solid var(--line);background:var(--bg2);color:var(--text);font-weight:600}
.as-mlinks>a:hover{text-decoration:none;border-color:var(--brand)}
.as-mlinks>a.as-mfound{background:var(--ok-soft);border-color:transparent;color:var(--ok)}
.as-mlinks>.as-mnone,.as-mlinks>.as-mwait{background:transparent;border-style:dashed;color:var(--faint);font-weight:500}
.as-mlinks>a.as-mask{color:var(--text)}
@media (pointer:coarse){
  .as-chip button{width:32px;height:32px}
  .as-addbtn{width:42px;height:42px}
  .as .as-addin{min-height:42px}
  .as-mlinks>a,.as-mlinks>span{min-height:38px}
}
@media (max-width:720px){
  .as-actions{gap:10px}
  .as-actions .as-go{flex:1 1 0;min-width:0}
  .as-engine{flex:1 1 100%}
  .as-add{flex:1 1 100%}
  .as .as-addin{flex:1;width:auto}
  .as-card{padding:14px;gap:12px;border-radius:14px}
  .as-ava{width:44px;height:44px;border-radius:12px;font-size:17px}
  .as-acts .copy{flex:1 1 0;justify-content:center;min-height:42px}
  .as-showall{align-self:stretch;justify-content:center;min-height:46px}
  .as-block h3{font-size:18px}
  .as-pmain{padding:8px 12px;gap:6px}
  .as-prow{flex-basis:100%}
  .as-ptext{font-size:13px}
  .as-jump button{min-height:34px;padding:4px 12px}
  .as-block,.as .as-form{scroll-margin-top:calc(var(--top,64px) + 112px)}
  .as-dossier{padding:14px}
  .as-dphotos{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
  .as-dphotos a,.as-dphotos span{flex:none}
  .as-mrow{padding:12px}
  .as-out{gap:18px}
  .as-grid{grid-template-columns:1fr}
  .as-cards{grid-template-columns:1fr}
  .as-mrow{grid-template-columns:1fr}
  .as-drow{grid-template-columns:1fr}
  .as .as-progress{top:calc(var(--top,64px) + 4px);border-radius:14px}
  .as-export span{display:none}
}`;
  }
}());
