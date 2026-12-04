/* TV receiver: pairing, pointer, and turning phone commands into real DOM events */
document.addEventListener('DOMContentLoaded', () => {
'use strict';
const { $, t, el, store, session, sanitize, cursorShape, connect, toast } = TVMX;
const apps = TVMX.apps;
const cursor = $('#cursor'), laser = $('#laser'), ctx = $('#ctx');
let settings = sanitize(store.get('tvPointer'));
// discovery is on by default only on a home network, never silently on a public host
const homeNet = /^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/.test(location.hostname);
let sock, room = session.get('tvRoom'), peer = false, paired = false, netState = 'connecting', info = null, requests = [];

/* ── pointer ── */
const pos = { x: innerWidth / 2, y: innerHeight / 2 }, drawn = { ...pos };
let hovered = null, press = null, lastClick = { t: 0, el: null };
function paintCursor() {
  const s = cursorShape(settings.shape, settings.color);
  cursor.innerHTML = s.svg;
  cursor.style.width = cursor.style.height = settings.size + 'px';
  cursor._hx = s.hx * settings.size; cursor._hy = s.hy * settings.size;
}
function frame() {
  drawn.x += (pos.x - drawn.x) * 0.55; drawn.y += (pos.y - drawn.y) * 0.55;
  cursor.style.transform = `translate3d(${drawn.x - cursor._hx}px,${drawn.y - cursor._hy}px,0)`;
  laser.style.transform = `translate3d(${drawn.x}px,${drawn.y}px,0)`;
  requestAnimationFrame(frame);
}
const under = () => document.elementFromPoint(pos.x, pos.y) || document.body;
function fire(target, type, extra = {}) {
  const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: pos.x, clientY: pos.y, ...extra };
  const C = type.startsWith('pointer') ? PointerEvent : type === 'wheel' ? WheelEvent : MouseEvent;
  return target.dispatchEvent(new C(type, type.startsWith('pointer') ? { pointerId: 99, pointerType: 'mouse', isPrimary: true, ...init } : init));
}
function setHover() {
  const e = under().closest('button,a,input,textarea,label,[data-click]');
  if (e === hovered) return;
  hovered && hovered.classList.remove('hover');
  hovered = e; e && e.classList.add('hover');
}
function moveBy(dx, dy) {
  pos.x = Math.max(0, Math.min(innerWidth - 1, pos.x + dx * settings.speed));
  pos.y = Math.max(0, Math.min(innerHeight - 1, pos.y + dy * settings.speed));
  cursor.hidden = false;
  fire(press ? press.target : under(), 'pointermove', { buttons: press ? 1 : 0 });
  if (press && Math.hypot(pos.x - press.x, pos.y - press.y) > 8) press.moved = true;
  setHover();
}
function effect() {
  if (settings.effect === 'none') return;
  const fx = el('i', { class: 'fx ' + settings.effect });
  fx.style.left = pos.x + 'px'; fx.style.top = pos.y + 'px'; fx.style.setProperty('--c', settings.color);
  if (settings.effect === 'burst') for (let i = 0; i < 8; i++) { const p = el('b'); p.style.setProperty('--a', i * 45 + 'deg'); fx.append(p); }
  document.body.append(fx); setTimeout(() => fx.remove(), 600);
}
function down() {
  if (press) return;
  const target = under();
  if (!ctx.contains(target)) ctx.hidden = true;
  press = { target, x: pos.x, y: pos.y, moved: false };
  cursor.classList.add('down');
  fire(target, 'pointerdown', { button: 0, buttons: 1 });
  fire(target, 'mousedown', { button: 0, buttons: 1 });
}
function up() {
  if (!press) return;
  const { target, moved } = press; press = null;
  cursor.classList.remove('down');
  fire(target, 'pointerup', { button: 0 });
  fire(target, 'mouseup', { button: 0 });
  const now = under();
  if (moved || !(target === now || target.contains(now) || now.contains(target))) return;
  effect();
  const field = now.closest('input:not([type=checkbox]),textarea,[contenteditable=true]');
  if (field) field.focus(); else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  (now.closest('button,a,label,input,[data-click]') || now).click();
  const stamp = performance.now();
  if (lastClick.el === target && stamp - lastClick.t < 450) { fire(now, 'dblclick', { detail: 2 }); lastClick = { t: 0, el: null }; }
  else lastClick = { t: stamp, el: target };
  sendState();
}
function click(button) {
  if (button === 2) { ctx.hidden = true; effect(); const e = under(); fire(e, 'contextmenu', { button: 2 }); return; }
  if (button === 1) { pos.x = innerWidth / 2; pos.y = innerHeight / 2; return; }
  down(); up();
}
function scroll(dx, dy) {
  const start = under();
  if (!fire(start, 'wheel', { deltaX: dx, deltaY: dy })) return;
  const scrollable = e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1;
  let target = start;
  while (target && !scrollable(target)) target = target.parentElement;
  // pointer beside the content (wide screens): scroll the open view anyway
  target = target || [...document.querySelectorAll('#stage *')].find(scrollable);
  target && target.scrollBy(dx, dy);
}

/* ── keyboard ── */
function field() {
  const a = document.activeElement;
  return a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|url|)$/.test(a.getAttribute('type') || ''))) ? a : null;
}
function insert(f, s) {
  const max = f.maxLength > 0 ? f.maxLength : 20000;
  if (f.value.length - (f.selectionEnd - f.selectionStart) + s.length > max) return;
  f.setRangeText(s, f.selectionStart, f.selectionEnd, 'end');
  f.dispatchEvent(new Event('input', { bubbles: true }));
}
function typeText(s) { const f = field(); if (!f) return toast(t('noField')); insert(f, String(s).slice(0, 2000)); }
function key(k) {
  const target = field() || document.body;
  if (!target.dispatchEvent(new KeyboardEvent('keydown', { key: k === 'Space' ? ' ' : k, bubbles: true, cancelable: true }))) return;
  const f = field();
  if (k === 'Escape') return nav('back');
  if (k === 'Tab') {
    const list = [...document.querySelectorAll('button,input,textarea')].filter(e => e.offsetParent);
    const n = list[(list.indexOf(document.activeElement) + 1) % list.length]; n && n.focus(); return;
  }
  if (!f) { if (k === 'Enter' && document.activeElement) document.activeElement.click(); return; }
  const a = f.selectionStart, b = f.selectionEnd;
  if (k === 'Backspace') {
    if (a === b && a > 0) { const prev = [...f.value.slice(0, a)].pop(); f.setSelectionRange(a - prev.length, b); }
    if (f.selectionStart !== f.selectionEnd) insert(f, '');
  } else if (k === 'Space') insert(f, ' ');
  else if (k === 'Enter') { if (f.tagName === 'TEXTAREA') insert(f, '\n'); else f.dispatchEvent(new Event('change', { bubbles: true })); }
  else if (k === 'ArrowLeft') f.setSelectionRange(Math.max(0, a - 1), Math.max(0, a - 1));
  else if (k === 'ArrowRight') f.setSelectionRange(b + 1, b + 1);
}

/* ── navigation ── */
function nav(a) {
  ctx.hidden = true;
  if (!$('#pairing').hidden) $('#pairing').hidden = true;
  if (a === 'home') apps.open('home');
  else if (a === 'back') apps.back();
  else apps.toggleMenu();
}

function showMenu(items, x = pos.x, y = pos.y) {
  ctx.replaceChildren(...items.map(([label, fn]) => el('button', { class: 'btn', onclick: () => { ctx.hidden = true; fn(); } }, label)));
  ctx.hidden = false;
  ctx.style.left = Math.min(x, innerWidth - ctx.offsetWidth - 8) + 'px';
  ctx.style.top = Math.min(y, innerHeight - ctx.offsetHeight - 8) + 'px';
}

function setSettings(s, fromPhone) {
  settings = sanitize(s); store.set('tvPointer', settings); paintCursor();
  if (!fromPhone) sendState(true);
}
let lastState = '';
function sendState(force) {
  if (!peer || !sock) return;
  const d = { settings, field: !!field(), ...apps.state() };
  const j = JSON.stringify(d);
  if (force || j !== lastState) { lastState = j; sock.send({ t: 'state', d }); }
}
Object.assign(TVMX, { tv: {
  getSettings: () => settings, setSettings: s => setSettings(s), showMenu, sendState,
  pointer: () => pos, kick: () => sock.send({ t: 'kick' }), setLaser: on => { laser.hidden = !on; },
  isDiscoverable: () => store.get('discoverable', homeNet), setDiscoverable
} });

function command(d) {
  const num = (v, lim = 600) => Math.max(-lim, Math.min(lim, Number(v) || 0));
  switch (d.k) {
    case 'move': moveBy(num(d.x), num(d.y)); break;
    case 'down': cursor.hidden = false; down(); break;
    case 'up': up(); break;
    case 'click': cursor.hidden = false; click(d.b === 2 ? 2 : d.b === 1 ? 1 : 0); break;
    case 'scroll': scroll(num(d.x), num(d.y)); break;
    case 'text': if (typeof d.s === 'string') typeText(d.s); break;
    case 'key': if (typeof d.key === 'string') key(d.key); break;
    case 'nav': nav(d.a); break;
    case 'media': apps.media(d.a); break;
    case 'pres': apps.pres(d.a); break;
    case 'pad': apps.pad(String(d.btn), d.on === true); break;
    case 'mode': if (d.m === 'game') apps.open('game'); else if (d.m === 'pres') apps.open('slides'); break;
    case 'settings': setSettings(d.s, true); break;
    case 'hello': sendState(true); break;
  }
  if (!['move', 'scroll', 'pad'].includes(d.k)) { $('#pairing').hidden = true; sendState(); }
}
function releaseAll() { if (press) { press.moved = true; up(); } apps.releasePad(); }

/* ── session ── */
function status() {
  const p = $('#status');
  const [s, k] = netState !== 'open' ? ['bad', netState === 'closed' ? 'offline' : 'connecting']
    : peer ? ['ok', 'connected'] : paired ? ['wait', 'peerLost'] : ['wait', 'waitingPhone'];
  p.dataset.s = s; p.textContent = t(k);
  $('#kickBtn').hidden = !paired;
  $('#pairStatus').textContent = t(paired ? 'connected' : 'waitingPhone');
  $('#pairStatus').dataset.s = paired ? 'ok' : 'wait';
}
function joinUrlBase() {
  if (info && info.publicUrl) return info.publicUrl.replace(/\/$/, '');
  // "localhost" is useless to a phone: use the computer's Wi-Fi address instead
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && info && info.lan[0]) return `${location.protocol}//${info.lan[0]}:${info.port}`;
  return location.origin;
}
function drawQr() {
  if (!room) return;
  const base = joinUrlBase();
  // secret goes after '#', so it is never sent to the server in a URL or logged
  const link = `${base}/remote#c=${room.code}&k=${room.token}`;
  TVMX.tv.joinLink = link;
  const m = qrMatrix(link), n = m.length, q = 4, cell = Math.max(4, Math.floor(640 / (n + q * 2))), c = $('#qr'), g = c.getContext('2d');
  c.width = c.height = (n + q * 2) * cell;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  m.forEach((r, y) => r.forEach((v, x) => v && g.fillRect((x + q) * cell, (y + q) * cell, cell, cell)));
  $('#url').textContent = base.replace(/^https?:\/\//, '') + '/remote';
  $('#code').textContent = room.code.slice(0, 3) + ' ' + room.code.slice(3);
}
function create() {
  sock.send({ t: 'create', name: 'TV ' + store.get('tvName', Math.random().toString(36).slice(2, 6).toUpperCase()), discoverable: store.get('discoverable', homeNet) });
}
function showRequest() {
  const r = requests[0];
  $('#approve').hidden = !r;
  if (r) { $('#reqName').textContent = r.name; $('#denyBtn').focus(); }
}
function answer(ok) { const r = requests.shift(); if (r) sock.send({ t: 'approve', id: r.id, ok }); showRequest(); }
function setDiscoverable(on) { store.set('discoverable', on); $('#disc').checked = on; sock.send({ t: 'discoverable', on }); }

function onMessage(m) {
  if (m.t === 'created') {
    room = { code: m.code, token: m.token, key: m.key }; session.set('tvRoom', room); drawQr();
    peer = !!m.peer; paired = peer;
    if (m.resumed) sock.send({ t: 'discoverable', on: store.get('discoverable', homeNet) });
  } else if (m.t === 'token') { room.token = m.token; session.set('tvRoom', room); drawQr(); }
  else if (m.t === 'request') { requests.push(m); showRequest(); }
  else if (m.t === 'requestGone') { requests = requests.filter(r => r.id !== m.id); showRequest(); }
  else if (m.t === 'peer') {
    peer = m.online; if (m.online) paired = true; if (m.gone) paired = false;
    if (peer) { $('#pairing').hidden = true; cursor.hidden = false; requests = []; showRequest(); sendState(true); }
    else { releaseAll(); if (!paired) { $('#pairing').hidden = false; cursor.hidden = true; laser.hidden = true; } }
  } else if (m.t === 'cmd') command(m.d);
  else if (m.t === 'error' && m.code === 'expired') {
      session.del('tvRoom'); room = null; peer = paired = false; releaseAll();
      $('#pairing').hidden = false; cursor.hidden = laser.hidden = true; create();
    }
  else if (m.t === 'error') toast(t('e_' + m.code));
  else if (m.t === 'ended') { session.del('tvRoom'); room = null; peer = paired = false; releaseAll(); $('#pairing').hidden = false; create(); }
  status();
}

/* ── wiring ── */
paintCursor(); frame(); apps.mount($('#stage')); apps.open('home'); status();
$('#disc').checked = store.get('discoverable', homeNet);
$('#disc').addEventListener('change', e => setDiscoverable(e.target.checked));
$('#explore').onclick = () => { $('#pairing').hidden = true; };
$('#pairBtn').onclick = () => { $('#pairing').hidden = !$('#pairing').hidden; };
$('#renew').onclick = () => { sock.send({ t: 'leave' }); session.del('tvRoom'); room = null; peer = paired = false; releaseAll(); create(); status(); };
$('#homeBtn').onclick = () => apps.open('home');
$('#kickBtn').onclick = () => sock.send({ t: 'kick' });
$('#allowBtn').onclick = () => answer(true);
$('#denyBtn').onclick = () => answer(false);
$('#fsBtn').onclick = () => {
  const d = document, r = d.documentElement;
  if (d.fullscreenElement) return d.exitFullscreen();
  if (!r.requestFullscreen) return toast(t('fsHint'));
  r.requestFullscreen().catch(() => toast(t('fsHint')));
};
$('#stage').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', e => { if (e.isTrusted && !ctx.contains(e.target)) ctx.hidden = true; });
addEventListener('resize', () => { pos.x = Math.min(pos.x, innerWidth - 1); pos.y = Math.min(pos.y, innerHeight - 1); });
TVMX.onLang(() => { status(); apps.refresh(); sendState(true); });

fetch('api/info').then(r => r.json()).then(i => { info = i; drawQr(); }).catch(() => {});
sock = connect({
  onStatus: s => { netState = s; if (s !== 'open') { peer = false; releaseAll(); } status(); },
  onOpen: () => room ? sock.send({ t: 'resumeTv', code: room.code, key: room.key }) : create(),
  onMessage
});
setInterval(() => sendState(), 700);
});
