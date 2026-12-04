/* Shared: storage, i18n, icons, cursor, resilient socket */
(function () {
'use strict';
const store = {
  get(k, d) { try { const v = localStorage.getItem('tvmx.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tvmx.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('tvmx.' + k); } catch {} }
};
const session = {
  get(k) { try { return JSON.parse(sessionStorage.getItem('tvmx.' + k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem('tvmx.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { sessionStorage.removeItem('tvmx.' + k); } catch {} }
};

/* ── i18n: [ar, en] ── */
const D = {
  tagline:['هاتفك. تلفازك. تحكّمك.','YOUR PHONE. YOUR TV. YOUR CONTROL.'],
  start:['ابدأ الآن','START NOW'], openTv:['افتح شاشة التلفاز','Open TV screen'], openRemote:['استخدم هذا الهاتف كماوس','Use this phone as a mouse'],
  heroTitle:['ماوس حقيقي لشاشتك، من جيبك','A real mouse for your big screen, from your pocket'],
  heroText:['امسح رمز QR أو أدخل 6 أرقام، وحرّك المؤشر على التلفاز فوراً. بلا تطبيقات على الهاتف، وبلا اشتراكات.','Scan a QR code or type 6 digits and move the pointer on your TV instantly. No phone app, no subscription.'],
  how:['طريقة الاستخدام','How it works'],
  s1t:['افتح على التلفاز','Open on the TV'], s1:['افتح صفحة التلفاز في متصفح التلفاز أو حاسوب موصول به.','Open the TV page in your TV browser, or on a computer plugged into the TV.'],
  s2t:['اقرن هاتفك','Pair your phone'], s2:['امسح رمز QR، أو أدخل الرمز ثم وافق من التلفاز.','Scan the QR code, or enter the code and approve it on the TV.'],
  s3t:['تحكّم','Take control'], s3:['لوحة لمس، لوحة مفاتيح، ريموت وسائط، عروض وألعاب.','Touchpad, keyboard, media remote, presentations and games.'],
  features:['كل ما تحتاجه','Everything you need'],
  f1:['لوحة لمس بإيماءات','Gesture touchpad'], f1d:['نقر، نقر مزدوج، زر أيمن، سحب وإفلات وتمرير.','Tap, double tap, right click, drag and drop, scroll.'],
  f2:['لوحة مفاتيح عربية وإنجليزية','Arabic & English keyboard'], f2d:['اكتب في حقول شاشة الاستقبال مباشرة.','Type straight into fields on the receiver screen.'],
  f3:['ستة أوضاع','Six modes'], f3d:['ماوس، لمس، كتابة، وسائط، عرض تقديمي، يد ألعاب.','Mouse, touchpad, keyboard, media, presentation, gamepad.'],
  f4:['اقتران آمن','Secure pairing'], f4d:['جلسة مؤقتة، موافقة من التلفاز، وإنهاء فوري.','Temporary sessions, on-TV approval, instant disconnect.'],
  limitTitle:['بصراحة: ما الذي يمكن التحكم به؟','Straight talk: what can it control?'],
  limit:['صفحة الويب تتحكم بالمؤشر داخل شاشة TV MOUSE X فقط. لا يسمح المتصفح بتحريك مؤشر نظام التلفاز أو التحكم بتطبيقات أخرى؛ هذا يتطلب تطبيق استقبال أو تكاملاً متوافقاً مع الجهاز. أرفقنا برنامج استقبال اختيارياً (agent) للحاسوب بنظام Linux ولأجهزة Android TV عبر ADB.','A web page can only drive the pointer inside the TV MOUSE X screen. Browsers do not allow moving the TV system pointer or controlling other apps; that needs a receiver app or a compatible TV integration. An optional receiver agent is included for Linux computers and for Android TV over ADB.'],
  privacy:['لا حسابات، لا تتبّع، ولا تخزين لما تكتبه. الإعدادات تبقى على جهازك.','No accounts, no tracking, nothing you type is stored. Settings stay on your device.'],
  scan:['امسح الرمز بكاميرا هاتفك','Scan with your phone camera'], orCode:['أو افتح هذا العنوان وأدخل الرمز','Or open this address and enter the code'],
  code:['رمز الاقتران','Pairing code'], waitingPhone:['بانتظار الهاتف…','Waiting for a phone…'],
  connected:['متصل','Connected'], connecting:['جارٍ الاتصال…','Connecting…'], offline:['انقطع الاتصال، نعيد المحاولة…','Offline, retrying…'],
  notPaired:['غير مقترن','Not paired'], peerLost:['الطرف الآخر غير متصل مؤقتاً','The other side is temporarily away'],
  explore:['استكشف الشاشة','Explore the screen'], pair:['اقتران','Pair'], disconnect:['قطع الاتصال','Disconnect'], newSession:['جلسة جديدة','New session'],
  fullscreen:['ملء الشاشة','Full screen'], fsHint:['اضغط زر ملء الشاشة بريموت التلفاز نفسه (المتصفح يشترط ذلك).','Press Full screen with the TV’s own remote (browsers require it).'],
  discoverable:['إظهار هذا التلفاز للأجهزة على نفس الشبكة','Show this TV to devices on the same network'],
  allow:['سماح','Allow'], deny:['رفض','Deny'], wantsControl:['يطلب التحكم بهذه الشاشة','wants to control this screen'],
  enterCode:['أدخل رمز التلفاز','Enter the TV code'], connect:['اتصال','Connect'], find:['البحث عن أجهزة','Find devices'],
  noDevices:['لا توجد أجهزة ظاهرة. فعّل «إظهار التلفاز» أو استخدم الرمز.','No visible devices. Enable “Show this TV” or use the code.'],
  discNote:['المتصفحات لا تفحص الشبكة بنفسها؛ يعرض الخادم الشاشات التي سمحت بالظهور من نفس الشبكة.','Browsers cannot scan networks; the server lists screens that opted in from the same network.'],
  approveOnTv:['وافق على الطلب من شاشة التلفاز','Approve the request on the TV'], cancel:['إلغاء','Cancel'],
  e_notfound:['الرمز غير صحيح','Wrong code'], e_badtoken:['انتهت صلاحية رمز QR، امسحه من جديد','QR code expired, scan again'],
  e_busy:['هناك هاتف آخر متصل بهذه الشاشة','Another phone is already connected'], e_denied:['رُفض الطلب من التلفاز','The TV denied the request'],
  e_rate:['محاولات كثيرة، انتظر دقيقة','Too many attempts, wait a minute'], e_expired:['انتهت الجلسة','Session expired'],
  e_tvoffline:['التلفاز غير متصل','The TV is offline'], e_full:['الخادم ممتلئ','Server is full'],
  ended_kicked:['أنهى التلفاز الجلسة','The TV ended the session'], ended_tvclosed:['أغلق التلفاز الجلسة','The TV closed the session'],
  ended_expired:['انتهت الجلسة','Session expired'], ended_left:['تم قطع الاتصال','Disconnected'],
  m_mouse:['ماوس','Mouse'], m_touch:['لمس','Touchpad'], m_keys:['كتابة','Keyboard'], m_media:['وسائط','Media'], m_pres:['عرض','Present'], m_game:['ألعاب','Gamepad'],
  left:['أيسر','Left'], right:['أيمن','Right'], middle:['وسط','Center'], dragLock:['تثبيت السحب','Drag lock'],
  gestures:['إصبع: تحريك · نقرة: ضغط · إصبعان: تمرير / زر أيمن · نقرة ثم سحب: سحب وإفلات · ضغطة مطوّلة: زر أيمن','1 finger: move · tap: click · 2 fingers: scroll / right click · tap then drag: drag & drop · long press: right click'],
  scroll:['تمرير','Scroll'], home:['الرئيسية','HOME'], back:['رجوع','BACK'], menu:['القائمة','MENU'],
  volup:['رفع الصوت','VOLUME UP'], voldown:['خفض الصوت','VOLUME DOWN'], mute:['كتم','MUTE'], play:['تشغيل / إيقاف','PLAY / PAUSE'], next:['التالي','NEXT'], prev:['السابق','PREVIOUS'],
  mediaNote:['تتحكم هذه الأزرار بمشغّل الوسائط داخل شاشة الاستقبال، لا بصوت نظام التلفاز.','These control the media player on the receiver screen, not the TV system volume.'],
  agentNote:['أنت متصل ببرنامج استقبال: الأوامر تذهب إلى نظام الجهاز.','Connected to a receiver agent: commands go to the device’s system.'],
  typeHere:['اكتب هنا ثم أرسل','Type here, then send'], send:['إرسال','Send'], live:['كتابة مباشرة','Live typing'],
  startShow:['ابدأ العرض','Start'], blank:['شاشة سوداء','Blank'], laser:['مؤشر ليزر','Laser'], timer:['المؤقت','Timer'], reset:['تصفير','Reset'], slide:['شريحة','Slide'],
  gameNote:['يتحكم بلعبة «صائد النجوم» على شاشة التلفاز.','Controls the Star Catcher game on the TV.'],
  settings:['الإعدادات','Settings'], color:['لون المؤشر','Pointer color'], size:['حجم المؤشر','Pointer size'], speed:['سرعة المؤشر','Pointer speed'], shape:['شكل المؤشر','Pointer shape'], effect:['تأثير النقر','Click effect'],
  vibrate:['اهتزاز عند النقر','Vibrate on click'], noVibrate:['هذا المتصفح لا يدعم الاهتزاز (مثل Safari على iPhone).','This browser does not support vibration (e.g. iPhone Safari).'],
  natural:['تمرير طبيعي','Natural scrolling'], language:['اللغة','Language'], close:['إغلاق','Close'],
  fx_ripple:['موجة','Ripple'], fx_burst:['انفجار','Burst'], fx_ring:['حلقة','Ring'], fx_none:['بدون','None'],
  sh_arrow:['سهم','Arrow'], sh_dot:['نقطة','Dot'], sh_ring:['حلقة','Ring'], sh_cross:['تصويب','Crosshair'], sh_hand:['يد','Hand'],
  a_home:['الرئيسية','Home'], a_desk:['سطح المكتب','Desktop'], a_notes:['الملاحظات','Notes'], a_media:['الوسائط','Media'], a_slides:['العرض التقديمي','Slides'], a_game:['صائد النجوم','Star Catcher'], a_guide:['الدليل','Guide'], a_set:['الإعدادات','Settings'],
  d_hint:['اسحب الملفات إلى المجلد أو سلة المحذوفات. انقر مزدوجاً للفتح، وبالزر الأيمن للقائمة.','Drag files to the folder or trash. Double-click to open, right-click for a menu.'],
  folder:['مجلد','Folder'], trash:['سلة المحذوفات','Trash'], open:['فتح','Open'], rename:['إعادة تسمية','Rename'], del:['حذف','Delete'], restore:['استعادة الكل','Restore all'], newFile:['ملف جديد','New file'], file:['ملف','File'], items:['عناصر','items'],
  n_title:['العنوان','Title'], n_body:['انقر هنا ثم اكتب من لوحة مفاتيح الهاتف…','Click here, then type from your phone keyboard…'], n_privacy:['لا تُحفظ الملاحظات؛ تختفي بإغلاق الصفحة.','Notes are not saved; they vanish when the page closes.'], clear:['مسح','Clear'],
  openFile:['فتح ملف من هذا الجهاز','Open a file from this device'], openFileNote:['فتح الملفات يتطلب ريموت أو ماوس الجهاز نفسه.','Opening files needs the device’s own remote or mouse.'], url:['رابط مباشر لملف فيديو أو صوت (https)','Direct video or audio link (https)'], load:['تحميل','Load'],
  enableSound:['انقر هنا بريموت التلفاز مرة لتفعيل الصوت','Click once with the TV remote to enable sound'], mediaErr:['تعذّر تشغيل الوسائط','Could not play this media'],
  editSlides:['حرّر الشرائح (افصل بينها بـ ---)','Edit slides (separate with ---)'], apply:['تطبيق','Apply'], addImages:['إضافة صور','Add images'],
  score:['النقاط','Score'], lives:['المحاولات','Lives'], gameHelp:['الأسهم للحركة · A للإطلاق · B للدرع · START للبدء والإيقاف','D-pad moves · A fires · B shield · START begins / pauses'], over:['انتهت اللعبة','Game over'], paused:['متوقفة','Paused'],
  noField:['انقر على حقل كتابة في التلفاز أولاً','Click a text field on the TV first']
};
let lang = store.get('lang', /^ar/i.test(navigator.language || '') ? 'ar' : 'en');
const t = k => (D[k] ? D[k][lang === 'ar' ? 0 : 1] : k);
const langListeners = [];
function applyI18n(root = document) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  root.querySelectorAll('[data-i18n]').forEach(e => e.textContent = t(e.dataset.i18n));
  root.querySelectorAll('[data-i18n-ph]').forEach(e => e.placeholder = t(e.dataset.i18nPh));
  root.querySelectorAll('[data-i18n-label]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.i18nLabel)); e.title = t(e.dataset.i18nLabel); });
  root.querySelectorAll('[data-lang-btn]').forEach(e => e.textContent = lang === 'ar' ? 'EN' : 'عربي');
}
function toggleLang() { lang = lang === 'ar' ? 'en' : 'ar'; store.set('lang', lang); applyI18n(); langListeners.forEach(f => f()); }

/* ── icons (24px stroke set) ── */
const P = {
  logo:'<rect x="2" y="4" width="20" height="13" rx="2.5"/><path d="M8 21h8M10 8l6 3-2.6.8L12.4 14z"/>',
  phone:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>', tv:'<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 22h8M12 18v4"/>',
  home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>', back:'<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  volup:'<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M19 6a8 8 0 010 12"/>', voldown:'<path d="M5 9v6h4l5 4V5L9 9zM17 9a4 4 0 010 6"/>', mute:'<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  play:'<path d="M5 5l9 7-9 7zM17 5v14M21 5v14"/>', next:'<path d="M5 5l10 7-10 7zM19 5v14"/>', prev:'<path d="M19 5L9 12l10 7zM5 5v14"/>',
  mouse:'<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/>', touch:'<path d="M9 11V5a1.5 1.5 0 013 0v6l5 1.2c1.2.3 2 1.4 1.8 2.6L18 21H10l-5-6c-.8-1 .4-2.600 2-1.5l2 1.500"/>',
  keys:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>', media:'<circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z"/>',
  pres:'<path d="M3 4h18M5 4v10h14V4M12 14v3M8 21l4-4 4 4"/>', game:'<path d="M7 8h10a5 5 0 014.8 6.400c-1 3.600-3.800 3.600-6 .6H8.200c-2.200 3-5 3-6-.6A5 5 0 017 8zM7 10v4M5 12h4M16 11h.01M18 13h.01"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', power:'<path d="M12 3v9M6.300 7a8 8 0 1011.400 0"/>',
  full:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', shield:'<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>', qr:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-4M14 21h.01"/>',
  file:'<path d="M6 2h8l5 5v15H6zM14 2v5h5"/>', folder:'<path d="M3 6h6l2 2h10v11H3z"/>', trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  note:'<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/>', book:'<path d="M4 4h6a2 2 0 012 2v14a2 2 0 00-2-2H4zM20 4h-6a2 2 0 00-2 2v14a2 2 0 012-2h6z"/>', desk:'<path d="M3 4h18v12H3zM8 20h8M12 16v4"/>',
  up:'<path d="M6 15l6-6 6 6"/>', down:'<path d="M6 9l6 6 6-6"/>', lf:'<path d="M15 6l-6 6 6 6"/>', rt:'<path d="M9 6l6 6-6 6"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>'
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
const paintIcons = (root = document) => root.querySelectorAll('[data-icon]').forEach(e => e.innerHTML = icon(e.dataset.icon));

/* ── pointer settings & shapes ── */
const DEFAULTS = { color: '#3b9cff', size: 40, speed: 1.4, shape: 'arrow', effect: 'ripple' };
const COLORS = ['#3b9cff', '#ffffff', '#22e0a1', '#ffd54a', '#ff5d73', '#b07cff'];
const SHAPES = ['arrow', 'dot', 'ring', 'cross', 'hand'];
const EFFECTS = ['ripple', 'burst', 'ring', 'none'];
function sanitize(s) {
  const o = { ...DEFAULTS };
  if (s && /^#[0-9a-f]{6}$/i.test(s.color)) o.color = s.color;
  if (s && s.size >= 16 && s.size <= 120) o.size = +s.size;
  if (s && s.speed >= 0.4 && s.speed <= 4) o.speed = +s.speed;
  if (s && SHAPES.includes(s.shape)) o.shape = s.shape;
  if (s && EFFECTS.includes(s.effect)) o.effect = s.effect;
  return o;
}
/* returns {svg, hx, hy} — hx/hy = hotspot as a fraction of size */
function cursorShape(shape, c) {
  const w = inner => `<svg viewBox="0 0 32 32" width="100%" height="100%">${inner}</svg>`;
  switch (shape) {
    case 'dot': return { svg: w(`<circle cx="16" cy="16" r="9" fill="${c}" stroke="#05070b" stroke-width="2"/>`), hx: .5, hy: .5 };
    case 'ring': return { svg: w(`<circle cx="16" cy="16" r="13" fill="none" stroke="${c}" stroke-width="3"/><circle cx="16" cy="16" r="2.5" fill="${c}"/>`), hx: .5, hy: .5 };
    case 'cross': return { svg: w(`<path d="M16 2v10M16 20v10M2 16h10M20 16h10" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`), hx: .5, hy: .5 };
    case 'hand': return { svg: w(`<path d="M11 3c1.4 0 2.4 1 2.4 2.4V15l1-4c1.6-.8 3 .2 3 1.6 1.4-1 3.2-.2 3.2 1.4 1.6-.8 3.4.2 3.4 1.8V22c0 4-3 8-7.5 8S10 28 8 24l-3.500-6c-.8-1.8 1.600-3.2 3-1.6L8.600 18V5.400C8.600 4 9.600 3 11 3z" fill="${c}" stroke="#05070b" stroke-width="1.6"/>`), hx: .34, hy: .1 };
    default: return { svg: w(`<path d="M5 2l22 15-10 1.500 6 10-5 2.800-5.500-10.300L5 28z" fill="${c}" stroke="#05070b" stroke-width="1.800" stroke-linejoin="round"/>`), hx: 5 / 32, hy: 2 / 32 };
  }
}

/* ── resilient WebSocket ── */
function connect({ onOpen, onMessage, onStatus }) {
  let ws, tries = 0, timer, stopped = false, lastSeen = 0;
  const api = {
    send(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; },
    close() { stopped = true; clearTimeout(timer); ws && ws.close(); },
    retryNow() { if (!ws || ws.readyState === 3) { clearTimeout(timer); open(); } }
  };
  function open() {
    if (stopped) return;
    clearTimeout(timer);
    onStatus('connecting');
    const sock = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    sock.onopen = () => { tries = 0; lastSeen = Date.now(); onStatus('open'); onOpen(); };
    sock.onmessage = e => { lastSeen = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; } onMessage(m); };
    sock.onclose = () => {
      if (stopped || sock !== ws) return;
      onStatus('closed');
      timer = setTimeout(open, Math.min(8000, 500 * 2 ** tries++) + Math.random() * 300);
    };
  }
  // heartbeat: detect half-open links (Wi-Fi drops) quickly
  setInterval(() => {
    if (!ws || ws.readyState !== 1) return;
    if (Date.now() - lastSeen > 12000) { const dead = ws; dead.onclose(); dead.onclose = null; dead.close(); return; }
    api.send({ t: 'ping', ts: Date.now() });
  }, 4000);
  addEventListener('online', api.retryNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) api.retryNow(); });
  open();
  return api;
}

function toast(msg) {
  let box = document.getElementById('toast');
  if (!box) { box = document.createElement('div'); box.id = 'toast'; box.setAttribute('role', 'status'); document.body.append(box); }
  box.textContent = msg; box.classList.add('show');
  clearTimeout(box._t); box._t = setTimeout(() => box.classList.remove('show'), 2800);
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; // html: trusted static markup only
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  e.append(...kids); return e;
}

window.TVMX = { store, session, t, get lang() { return lang; }, applyI18n, toggleLang, onLang: f => langListeners.push(f),
  icon, paintIcons, DEFAULTS, COLORS, SHAPES, EFFECTS, sanitize, cursorShape, connect, toast, $, $$, el };
document.addEventListener('DOMContentLoaded', () => {
  applyI18n(); paintIcons();
  document.addEventListener('click', e => { if (e.target.closest('[data-lang-btn]')) toggleLang(); });
});
})();
