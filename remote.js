/* Phone controller */
document.addEventListener('DOMContentLoaded', () => {
'use strict';
const { $, $$, el, t, store, session, sanitize, connect, toast, icon } = TVMX;
let settings = sanitize(store.get('pointer')), opts = store.get('opts', { vibrate: true, natural: true });
let sock, sess = session.get('phone'), paired = false, tvOnline = false, net = 'connecting', mode = store.get('mode', 'mouse'), tv = {}, tvName = '', msgKey = '';
let pending = null;   // join request waiting for the socket

// QR link: secrets arrive in the fragment and are scrubbed from the address bar at once
const hash = new URLSearchParams(location.hash.slice(1));
if (/^\d{6}$/.test(hash.get('c') || '')) {
  pending = { t: 'join', code: hash.get('c'), token: hash.get('k') || undefined };
  sess = null; session.del('phone');
}
if (location.hash) history.replaceState(null, '', location.pathname);

const deviceName = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Browser';
const send = d => paired && tvOnline && sock.send({ t: 'cmd', d });
const buzz = (ms = 12) => opts.vibrate && navigator.vibrate && navigator.vibrate(ms);

/* ── movement is batched to one message per animation frame ── */
let mx = 0, my = 0, sx = 0, sy = 0, queued = false;
function flush() {
  queued = false;
  if (mx || my) send({ k: 'move', x: +mx.toFixed(1), y: +my.toFixed(1) });
  if (sx || sy) send({ k: 'scroll', x: Math.round(sx), y: Math.round(sy) });
  mx = my = sx = sy = 0;
}
function queue() { if (!queued) { queued = true; requestAnimationFrame(flush); } }
const move = (x, y) => { mx += x; my += y; queue(); };
const scroll = (x, y) => { const k = opts.natural ? -2.2 : 2.2; sx += x * k; sy += y * k; queue(); };
const cmd = d => { flush(); send(d); };           // keeps ordering: motion first, then the button
const click = b => { cmd({ k: 'click', b }); buzz(b === 2 ? 30 : 12); };

/* ── drag lock ── */
let locked = false;
function setLock(on) {
  if (locked === on) return;
  locked = on; cmd({ k: on ? 'down' : 'up' }); buzz(25);
  $$('[data-lock]').forEach(b => b.classList.toggle('on', on));
}
$$('[data-lock]').forEach(b => b.onclick = () => setLock(!locked));

/* ── touchpad gestures ── */
function touchpad(pad) {
  const pts = new Map();
  let start = 0, travel = 0, fingers = 0, lastTap = 0, tapDrag = false, dragging = false, longTimer, longDone = false;
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { pad.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    clearTimeout(longTimer);
    if (pts.size === 1) {
      start = e.timeStamp; travel = 0; fingers = 1; longDone = false;
      tapDrag = e.timeStamp - lastTap < 280;
      if (!tapDrag && !locked) longTimer = setTimeout(() => { if (travel < 8 && pts.size === 1) { longDone = true; click(2); } }, 600);
    } else fingers = Math.max(fingers, pts.size);
    pad.classList.add('touching');
  });
  pad.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(8, e.timeStamp - p.t);
    p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    travel += Math.hypot(dx, dy);
    if (travel > 8) clearTimeout(longTimer);
    if (pts.size >= 2) { scroll(dx / pts.size, dy / pts.size); return; }
    if (fingers > 1) return;                                   // lifting one of two fingers must not jump
    if (tapDrag && !dragging && travel > 8 && !locked) { dragging = true; cmd({ k: 'down' }); buzz(25); }
    const accel = Math.min(2.2, 0.8 + Math.hypot(dx, dy) / dt);  // precise when slow, quick when flicked
    move(dx * accel, dy * accel);
  });
  const end = e => {
    if (!pts.delete(e.pointerId) || pts.size) return;
    clearTimeout(longTimer); pad.classList.remove('touching');
    const quick = e.timeStamp - start < 260 && travel < 10 * fingers && e.type === 'pointerup';
    if (dragging) { dragging = false; cmd({ k: 'up' }); }
    else if (quick && !longDone) {
      if (fingers === 2) click(2);
      else if (locked) setLock(false);
      else { click(0); lastTap = e.timeStamp; return; }
    }
    lastTap = 0;
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('contextmenu', e => e.preventDefault());
}
$$('[data-pad]').forEach(touchpad);

let stripY = null;
const strip = $('#strip');
strip.addEventListener('pointerdown', e => { stripY = e.clientY; try { strip.setPointerCapture(e.pointerId); } catch {} });
strip.addEventListener('pointermove', e => { if (stripY !== null) { scroll(0, (e.clientY - stripY) * 1.6); stripY = e.clientY; } });
['pointerup', 'pointercancel'].forEach(n => strip.addEventListener(n, () => stripY = null));

// press-and-hold buttons (left button, gamepad)
function hold(btn, on, off) {
  let held = false;
  const release = () => { if (held) { held = false; btn.classList.remove('pressed'); off(); } };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch {} if (!held) { held = true; btn.classList.add('pressed'); buzz(); on(); } });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => btn.addEventListener(n, release));
  btn.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); on(); off(); } });
  btn.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', release);
}
$$('[data-hold]').forEach(b => hold(b, () => cmd({ k: 'down' }), () => { cmd({ k: 'up' }); locked = false; $$('[data-lock]').forEach(x => x.classList.remove('on')); }));
$$('[data-pad-btn]').forEach(b => hold(b, () => cmd({ k: 'pad', btn: b.dataset.padBtn, on: true }), () => cmd({ k: 'pad', btn: b.dataset.padBtn, on: false })));
const tapSend = (attr, make) => $$(`[data-${attr}]`).forEach(b => b.onclick = () => { buzz(); cmd(make(b.dataset[attr])); });
$$('.clicks [data-click]').forEach(b => b.onclick = () => click(+b.dataset.click));
tapSend('nav', a => ({ k: 'nav', a }));
tapSend('media', a => ({ k: 'media', a }));
tapSend('pres', a => { if (a === 'start') timerStart = Date.now(); if (a === 'first') timerStart = 0; return { k: 'pres', a }; });
let timerStart = 0;
setInterval(() => { const s = timerStart ? Math.floor((Date.now() - timerStart) / 1000) : 0; $('#clock').textContent = `${String(s / 60 | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 500);

/* ── keyboard ── */
const LAYOUTS = {
  en: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  ar: ['١٢٣٤٥٦٧٨٩٠', 'ضصثقفغعهخحج', 'شسيبلاتنمكطد', 'ئءؤرىةوزظذ', 'أإآـ،؛؟ًٌٍَُِّْ'],
  sym: ['1234567890', '@#$%&*-+()', '!"\':;/?_=', '.,<>[]{}\\|', '~^`€£¥•…']
};
let layout = TVMX.lang, shift = false;
function keyboard() {
  const key = (label, fn, cls = '') => el('button', { class: 'btn key ' + cls, type: 'button', onclick: () => { buzz(8); fn(); } }, label);
  const special = (label, k, cls) => key(label, () => cmd({ k: 'key', key: k }), cls);
  const rows = LAYOUTS[layout].map(r => el('div', { class: 'kr' }, ...[...r].map(c => {
    const ch = shift ? c.toUpperCase() : c;
    // combining marks are shown on a tatweel so they are visible on the keycap
    return key(/[ً-ْ]/.test(c) ? 'ـ' + c : ch, () => { cmd({ k: 'text', s: ch }); if (shift) { shift = false; keyboard(); } });
  })));
  $('#kb').replaceChildren(...rows,
    el('div', { class: 'kr' }, key('⇧', () => { shift = !shift; keyboard(); }, shift ? 'on' : ''), key(layout === 'en' ? 'ع' : 'EN', () => { layout = layout === 'en' ? 'ar' : 'en'; keyboard(); }), key(layout === 'sym' ? 'abc' : '?123', () => { layout = layout === 'sym' ? 'en' : 'sym'; keyboard(); }), special('⌫ Backspace', 'Backspace', 'wide')),
    el('div', { class: 'kr' }, special('Esc', 'Escape'), special('Tab', 'Tab'), special('Space', 'Space', 'space'), special('Enter ↵', 'Enter', 'wide primary')),
    el('div', { class: 'kr' }, special('←', 'ArrowLeft'), special('→', 'ArrowRight')));
}
$('#sendText').onclick = () => {
  const box = $('#text');
  if (!box.value) return;
  if (!tv.field && tv.app) return toast(t('noField'));
  if (!$('#live').checked) cmd({ k: 'text', s: box.value.slice(0, 2000) });
  box.value = ''; previous = ''; buzz();
};
let previous = '';
$('#live').onchange = () => { $('#text').value = ''; previous = ''; };
$('#text').addEventListener('input', () => {
  if (!$('#live').checked) return;
  const a = [...previous], b = [...$('#text').value];
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  for (let j = a.length; j > i; j--) cmd({ k: 'key', key: 'Backspace' });
  if (b.length > i) cmd({ k: 'text', s: b.slice(i).join('') });
  previous = b.join('');
});

/* ── modes, settings ── */
function setMode(m, tell) {
  if (!$('#p-' + m)) m = 'mouse';
  setLock(false);
  mode = m; store.set('mode', m);
  $$('.panel').forEach(p => p.hidden = p.id !== 'p-' + m);
  $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (tell) cmd({ k: 'mode', m });
}
$$('#modes button').forEach(b => b.onclick = () => { buzz(); setMode(b.dataset.mode, true); });
function applySettings(s) { settings = sanitize(s); store.set('pointer', settings); send({ k: 'settings', s: settings }); }
$('#gear').onclick = () => { TVMX.pointerControls($('#pointerSet'), () => settings, applySettings); $('#sheet').showModal(); };
$('#closeSheet').onclick = () => $('#sheet').close();
$('#vib').checked = opts.vibrate; $('#natural').checked = opts.natural;
if (!navigator.vibrate) { $('#vib').disabled = true; $('#vib').checked = false; $('#noVib').hidden = false; }
$('#vib').onchange = e => { opts.vibrate = e.target.checked; store.set('opts', opts); buzz(40); };
$('#natural').onchange = e => { opts.natural = e.target.checked; store.set('opts', opts); };

/* ── session ── */
function render() {
  $('#join').hidden = paired; $('#ctl').hidden = !paired; $('#leave').hidden = !paired;
  document.body.classList.toggle('paired', paired);
  const p = $('#status');
  const [s, text] = net !== 'open' ? ['bad', t(net === 'closed' ? 'offline' : 'connecting')]
    : !paired ? ['wait', t('notPaired')] : tvOnline ? ['ok', `${t('connected')} · ${tvName}`] : ['wait', t('peerLost')];
  p.dataset.s = s; p.textContent = text;
  $('#msg').textContent = msgKey ? t(msgKey) : '';
  if (net !== 'open') $('#latency').textContent = '';
  $('#mediaState').textContent = tv.volume === undefined ? '' : `${tv.playing ? '▶' : '❚❚'}  ${tv.muted ? '🔇' : '🔊 ' + tv.volume + '%'}`;
  $('#slideState').textContent = tv.total ? `${t('slide')} ${tv.slide} / ${tv.total}` : '';
}
let wake = null;
async function keepAwake() { try { if (paired && !document.hidden && navigator.wakeLock && (!wake || wake.released)) wake = await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.hidden) setLock(false); else keepAwake(); });

function join(msg) {
  msgKey = ''; render();
  const m = { ...msg, name: deviceName() };
  if (!sock.send(m)) pending = m;
}
function reset(key) {
  paired = false; sess = null; session.del('phone'); locked = false; tv = {}; msgKey = key || '';
  $('#waiting').hidden = true; $$('[data-lock]').forEach(x => x.classList.remove('on')); render();
}
function onMessage(m) {
  if (m.t === 'joined') {
    paired = true; tvOnline = m.tvOnline; tvName = m.tvName; msgKey = '';
    sess = { code: m.code, key: m.key }; session.set('phone', sess);
    $('#waiting').hidden = true; $('#agentNote').hidden = m.kind !== 'agent';
    if (!m.resumed) { send({ k: 'settings', s: settings }); buzz(60); } else send({ k: 'hello' });
    keepAwake();
  } else if (m.t === 'waiting') $('#waiting').hidden = false;
  else if (m.t === 'peer') { tvOnline = m.online; if (m.online) send({ k: 'hello' }); }
  else if (m.t === 'state') { tv = m.d; if (m.d.settings) { settings = sanitize(m.d.settings); store.set('pointer', settings); } }
  else if (m.t === 'pong') { if (m.ts) $('#latency').textContent = (Date.now() - m.ts) + ' ms'; return; }
  else if (m.t === 'ended') reset('ended_' + m.reason);
  else if (m.t === 'error') reset('e_' + m.code);
  else if (m.t === 'devices') {
    $('#devices').replaceChildren(...(m.list.length ? m.list.map(d => el('button', { class: 'btn device', type: 'button', onclick: () => join({ t: 'join', code: d.code }) }, el('span', { html: icon('tv') }), d.name))
      : [el('p', { class: 'muted' }, t('noDevices'))]));
  }
  render();
}
$('#codeInput').addEventListener('input', e => {
  const digits = e.target.value.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/\D/g, '').slice(0, 6);
  e.target.value = digits.replace(/(\d{3})(?=\d)/, '$1 ');
});
$('#form').addEventListener('submit', e => {
  e.preventDefault();
  const code = $('#codeInput').value.replace(/\D/g, '');
  if (code.length !== 6) { msgKey = 'e_notfound'; return render(); }
  join({ t: 'join', code });
});
$('#cancel').onclick = () => { sock.send({ t: 'leave' }); reset(); };
$('#find').onclick = () => sock.send({ t: 'discover' });
$('#leave').onclick = () => { setLock(false); sock.send({ t: 'leave' }); reset('ended_left'); };

TVMX.onLang(() => { keyboard(); render(); });
keyboard(); setMode(mode); render();
sock = connect({
  onStatus: s => { net = s; if (s !== 'open') { tvOnline = false; locked = false; $('#waiting').hidden = true; } render(); },
  onOpen: () => {
    if (pending) { const m = pending; pending = null; join(m); }
    else if (sess) sock.send({ t: 'resume', code: sess.code, key: sess.key });
  },
  onMessage
});
});
