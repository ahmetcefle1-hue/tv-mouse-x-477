/* The receiver's built-in environment: every remote button acts on something real here */
(function () {
'use strict';
const { t, el, icon, toast, $ } = TVMX;
let stage, current = 'home', history = [], cleanup = null;
const btn = (label, fn, extra = {}) => el('button', { class: 'btn', type: 'button', onclick: fn, ...extra }, label);
const ico = n => el('span', { class: 'ico', html: icon(n) });

/* ── media engine (tracks are synthesised locally: no downloads, no licences) ── */
function wav(notes, beat) {
  const rate = 22050, n = Math.floor(rate * beat * notes.length), b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const time = i / rate, k = Math.floor(time / beat), x = (time % beat) / beat, f = 440 * 2 ** ((notes[k % notes.length] - 69) / 12);
    const env = Math.min(1, x * 20) * (1 - x) ** 1.5;
    v.setInt16(44 + i * 2, (Math.sin(2 * Math.PI * f * time) + .35 * Math.sin(2 * Math.PI * f / 2 * time)) * env * 9000, true);
  }
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
const seq = a => Array.from({ length: 6 }, () => a).flat();
const tracks = [
  { name: 'Blue Horizon', make: () => wav(seq([60, 64, 67, 72, 67, 64, 62, 65]), .32) },
  { name: 'Night Drive', make: () => wav(seq([57, 57, 60, 64, 55, 59, 62, 59]), .26) },
  { name: 'Glass Rain', make: () => wav(seq([72, 76, 79, 83, 81, 77, 74, 71]), .4) }
];
const player = el('video', { playsinline: '', preload: 'auto' });
let track = 0, loaded = false;
function load(i, autoplay) {
  track = (i + tracks.length) % tracks.length;
  const tr = tracks[track]; tr.src = tr.src || tr.make();
  player.src = tr.src; loaded = true;
  if (autoplay) play();
  draw();
}
function play() {
  if (!loaded) return load(track, true);
  player.play().catch(e => {
    if (e.name === 'NotAllowedError') $('#sound').hidden = false; else toast(t('mediaErr'));
  });
}
function media(a) {
  if (a === 'play') { if (current !== 'media' && current !== 'slides') open('media'); player.paused ? play() : player.pause(); }
  else if (a === 'next') load(track + 1, true);
  else if (a === 'prev') load(track - 1, true);
  else if (a === 'volup') { player.volume = Math.min(1, +(player.volume + .1).toFixed(2)); player.muted = false; }
  else if (a === 'voldown') player.volume = Math.max(0, +(player.volume - .1).toFixed(2));
  else if (a === 'mute') player.muted = !player.muted;
  if (/vol|mute/.test(a)) toast(player.muted ? '🔇' : '🔊 ' + Math.round(player.volume * 100) + '%');
  draw();
}
let draw = () => {};
['play', 'pause', 'volumechange', 'loadedmetadata'].forEach(e => player.addEventListener(e, () => { draw(); TVMX.tv && TVMX.tv.sendState(); }));
player.addEventListener('ended', () => load(track + 1, true));
player.addEventListener('error', () => loaded && toast(t('mediaErr')));
document.addEventListener('click', e => { if (e.target.id === 'sound' && e.isTrusted) { $('#sound').hidden = true; play(); } });

function filePicker(accept, multiple, onPick) {
  const input = el('input', { type: 'file', accept, hidden: '', ...(multiple ? { multiple: '' } : {}) });
  input.addEventListener('change', () => input.files.length && onPick([...input.files]));
  // browsers open file dialogs only for a real local gesture
  return [btn(t(accept === 'image/*' ? 'addImages' : 'openFile'), e => e.isTrusted ? input.click() : toast(t('openFileNote'))), input];
}

/* ── presentation ── */
const show = { i: 0, images: [], text: null, blank: false, laser: false, started: 0 };
const defaultText = () => TVMX.lang === 'ar'
  ? 'TV MOUSE X\nهاتفك. تلفازك. تحكّمك.\n---\nالاقتران\nامسح رمز QR أو أدخل 6 أرقام\n---\nالتحكم\nلمس · كتابة · وسائط · عروض · ألعاب\n---\nشكراً لكم'
  : 'TV MOUSE X\nYOUR PHONE. YOUR TV. YOUR CONTROL.\n---\nPairing\nScan the QR code or type 6 digits\n---\nControl\nTouch · Type · Media · Slides · Games\n---\nThank you';
const slides = () => [...(show.text ?? defaultText()).split(/^---$/m).map(s => s.trim()).filter(Boolean).map(s => ({ text: s })), ...show.images.map(src => ({ src }))];
function pres(a) {
  if (current !== 'slides') open('slides');
  const n = slides().length;
  if (a === 'next') show.i = Math.min(n - 1, show.i + 1);
  else if (a === 'prev') show.i = Math.max(0, show.i - 1);
  else if (a === 'first') { show.i = 0; show.started = 0; }
  else if (a === 'start') { show.started = Date.now(); show.blank = false; }
  else if (a === 'blank') show.blank = !show.blank;
  else if (a === 'laser') { show.laser = !show.laser; TVMX.tv.setLaser(show.laser); }
  draw(); TVMX.tv.sendState();
}

/* ── game ── */
const game = { keys: new Set(), press: null };
function gameView() {
  const c = el('canvas', { class: 'game', width: 1280, height: 640 }), g = c.getContext('2d');
  let s, raf, last = 0;
  const reset = () => s = { x: 640, y: 560, shots: [], rocks: [], score: 0, lives: 3, mode: 'ready', shield: 0, cool: 0, spawn: 0 };
  reset();
  game.press = b => {
    if (b === 'start') { if (s.mode === 'over') reset(); s.mode = s.mode === 'run' ? 'pause' : 'run'; }
    if (b === 'select') reset();
    if (b === 'b' && s.mode === 'run' && s.shield <= -3) s.shield = 2;
  };
  function step(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    const k = game.keys;
    if (s.mode === 'run') {
      s.x = Math.max(30, Math.min(1250, s.x + (k.has('right') - k.has('left')) * 620 * dt));
      s.y = Math.max(40, Math.min(600, s.y + (k.has('down') - k.has('up')) * 480 * dt));
      s.cool -= dt; s.shield -= dt; s.spawn -= dt;
      if ((k.has('a') || k.has('x')) && s.cool <= 0) { s.shots.push({ x: s.x, y: s.y - 30 }); s.cool = .22; }
      if (s.spawn <= 0) { s.rocks.push({ x: 40 + Math.random() * 1200, y: -30, v: 130 + Math.random() * 120 + s.score, r: 18 + Math.random() * 22 }); s.spawn = .75; }
      s.shots.forEach(b => b.y -= 800 * dt);
      s.rocks.forEach(r => {
        r.y += r.v * dt;
        s.shots.forEach(b => { if (!r.dead && Math.hypot(b.x - r.x, b.y - r.y) < r.r) { r.dead = b.dead = true; s.score += 10; } });
        if (!r.dead && Math.hypot(s.x - r.x, s.y - r.y) < r.r + 20) { r.dead = true; if (s.shield <= 0) s.lives--; }
      });
      s.shots = s.shots.filter(b => !b.dead && b.y > -20); s.rocks = s.rocks.filter(r => !r.dead && r.y < 680);
      if (s.lives <= 0) s.mode = 'over';
    }
    g.fillStyle = '#070a12'; g.fillRect(0, 0, 1280, 640);
    g.fillStyle = '#ffffff55'; for (let i = 0; i < 70; i++) g.fillRect((i * 197) % 1280, (i * 89 + now / (20 + i % 5 * 8)) % 640, 2, 2);
    g.fillStyle = '#ffd54a'; s.shots.forEach(b => g.fillRect(b.x - 3, b.y - 10, 6, 18));
    g.fillStyle = '#7d879a'; s.rocks.forEach(r => { g.beginPath(); g.arc(r.x, r.y, r.r, 0, 7); g.fill(); });
    g.fillStyle = '#3b9cff'; g.beginPath(); g.moveTo(s.x, s.y - 30); g.lineTo(s.x + 28, s.y + 22); g.lineTo(s.x, s.y + 10); g.lineTo(s.x - 28, s.y + 22); g.fill();
    if (s.shield > 0) { g.strokeStyle = '#22e0a1'; g.lineWidth = 4; g.beginPath(); g.arc(s.x, s.y, 46, 0, 7); g.stroke(); }
    g.fillStyle = '#fff'; g.font = 'bold 28px system-ui'; g.textAlign = 'center';
    g.fillText(`${t('score')}: ${s.score}   ·   ${t('lives')}: ${s.lives}`, 640, 38);
    if (s.mode !== 'run') {
      g.font = 'bold 54px system-ui'; g.fillText(s.mode === 'over' ? t('over') : s.mode === 'pause' ? t('paused') : 'STAR CATCHER', 640, 300);
      g.font = '26px system-ui'; g.fillText(t('gameHelp'), 640, 360);
    }
    c.dataset.mode = s.mode; c.dataset.x = Math.round(s.x);
    raf = requestAnimationFrame(step);
  }
  raf = requestAnimationFrame(step);
  // physical keyboard works too
  const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'a', Enter: 'start', Shift: 'b' };
  const kd = e => { const b = map[e.key]; if (b && e.isTrusted) { e.preventDefault(); if (!e.repeat) pad(b, true); } };
  const ku = e => { const b = map[e.key]; if (b) pad(b, false); };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  cleanup = () => { cancelAnimationFrame(raf); game.press = null; game.keys.clear(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
  return el('div', { class: 'gamewrap' }, c, el('div', { class: 'row' }, btn('START', () => game.press('start')), btn(t('reset'), () => game.press('select'))));
}
function pad(b, on) {
  if (current !== 'game') {
    // outside the game the d-pad moves focus, A activates, B goes back
    if (!on) return;
    if (b === 'a') return document.activeElement.click();
    if (b === 'b') return back();
    const list = [...document.querySelectorAll('#stage button')];
    const d = b === 'right' || b === 'down' ? 1 : b === 'left' || b === 'up' ? -1 : 0;
    if (d && list.length) list[(list.indexOf(document.activeElement) + d + list.length) % list.length].focus();
    return;
  }
  if (on) { if (!game.keys.has(b)) game.press && game.press(b); game.keys.add(b); } else game.keys.delete(b);
}

/* ── desktop state ── */
let files = null, dragging = null;
const freshFiles = () => [1, 2, 3, 4].map(i => ({ id: i, name: `${t('file')} ${i}`, x: .04 + (i - 1) * .13, y: .08, in: 'desk' }));
function deskView() {
  files = files || freshFiles();
  const area = el('div', { class: 'desk' });
  const rerender = () => {
    const zone = (key, ic, label) => {
      const list = files.filter(f => f.in === key);
      return el('div', { class: 'zone glass', 'data-zone': key, ondblclick: () => toast(list.map(f => f.name).join('، ') || `0 ${t('items')}`) }, ico(ic), el('b', {}, t(label)), el('small', {}, `${list.length} ${t('items')}`));
    };
    area.replaceChildren(el('p', { class: 'muted hint' }, t('d_hint')), zone('folder', 'folder', 'folder'), zone('trash', 'trash', 'trash'),
      ...files.filter(f => f.in === 'desk').map(f => {
        const node = el('div', { class: 'file', 'data-click': '', 'data-id': f.id }, ico('file'), el('span', {}, f.name));
        node.style.left = f.x * 100 + '%'; node.style.top = `calc(60px + ${f.y * 60}%)`;
        node.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          e.preventDefault();
          const r = node.getBoundingClientRect();
          dragging = { f, node, dx: e.clientX - r.left, dy: e.clientY - r.top };
        });
        node.addEventListener('dblclick', () => openFile(f));
        node.addEventListener('contextmenu', e => {
          e.preventDefault(); e.stopPropagation();
          TVMX.tv.showMenu([[t('open'), () => openFile(f)], [t('rename'), () => renameFile(f, node)], [t('del'), () => { f.in = 'trash'; rerender(); }]], e.clientX, e.clientY);
        });
        return node;
      }));
  };
  const openFile = f => toast(`${t('open')}: ${f.name}`);
  const renameFile = (f, node) => {
    const input = el('input', { class: 'field', value: f.name, maxlength: 30 });
    const done = () => { f.name = input.value.trim() || f.name; rerender(); };
    input.addEventListener('change', done);
    input.addEventListener('blur', () => input.isConnected && done());
    node.querySelector('span').replaceWith(input); input.focus(); input.select();
  };
  area.addEventListener('contextmenu', e => {
    e.preventDefault();
    TVMX.tv.showMenu([[t('newFile'), () => { const id = Date.now(); files.push({ id, name: `${t('file')} ${files.length + 1}`, x: .1 + Math.random() * .6, y: .2 + Math.random() * .4, in: 'desk' }); rerender(); }],
      [t('restore'), () => { files = freshFiles(); rerender(); }]], e.clientX, e.clientY);
  });
  const move = e => {
    if (!dragging) return;
    const a = area.getBoundingClientRect();
    dragging.node.style.left = Math.max(0, e.clientX - a.left - dragging.dx) + 'px';
    dragging.node.style.top = Math.max(0, e.clientY - a.top - dragging.dy) + 'px';
    dragging.node.classList.add('drag'); dragging.moved = true;
  };
  const drop = e => {
    const d = dragging; dragging = null;
    if (!d || !d.moved) return;
    d.node.style.pointerEvents = 'none';
    const z = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-zone]');
    if (z) d.f.in = z.dataset.zone;
    else {
      const a = area.getBoundingClientRect(), r = d.node.getBoundingClientRect();
      d.f.x = Math.min(.9, Math.max(0, (r.left - a.left) / a.width));
      d.f.y = Math.min(1.3, Math.max(0, (r.top - a.top - 60) / (a.height * .6)));
    }
    rerender();
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', drop);
  cleanup = () => { dragging = null; document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', drop); };
  rerender();
  return area;
}

/* ── views ── */
const note = { title: '', body: '' };
const views = {
  home() {
    draw = () => {};
    return el('div', { class: 'tiles' }, ...[['desk', 'desk'], ['notes', 'note'], ['media', 'media'], ['slides', 'pres'], ['game', 'game'], ['guide', 'book'], ['set', 'gear']]
      .map(([id, ic]) => el('button', { class: 'tile glass btn', 'data-app': id, onclick: () => open(id) }, ico(ic), el('span', {}, t('a_' + id)))));
  },
  desk: deskView,
  notes() {
    const title = el('input', { class: 'field', id: 'noteTitle', placeholder: t('n_title'), maxlength: 80, autocomplete: 'off' });
    const body = el('textarea', { class: 'field', id: 'noteBody', placeholder: t('n_body'), dir: 'auto' });
    title.dir = 'auto'; title.value = note.title; body.value = note.body;
    title.oninput = () => note.title = title.value; body.oninput = () => note.body = body.value;
    return el('div', { class: 'notes' }, title, body, el('div', { class: 'row' }, el('small', { class: 'muted grow' }, t('n_privacy')), btn(t('clear'), () => { title.value = body.value = note.title = note.body = ''; })));
  },
  media() {
    const name = el('h2'), time = el('span', { dir: 'ltr' }), vol = el('span', { dir: 'ltr' }), bar = el('i'), toggle = btn('', () => media('play'), { class: 'btn primary', id: 'playBtn' });
    const progress = el('div', { class: 'progress', 'data-click': '', dir: 'ltr' }, bar);
    progress.onclick = e => { const r = progress.getBoundingClientRect(); if (player.duration) player.currentTime = player.duration * (e.clientX - r.left) / r.width; };
    const url = el('input', { class: 'field grow', type: 'url', placeholder: t('url'), dir: 'ltr' });
    const addUrl = (src, label) => { tracks.push({ name: label, src }); load(tracks.length - 1, true); };
    const fmt = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';
    const art = el('div', { class: 'art' }, player, el('div', { class: 'eq' }, ...Array.from({ length: 24 }, (_, i) => { const b = el('b'); b.style.animationDelay = -i * 137 % 900 + 'ms'; return b; })));
    draw = () => {
      name.textContent = tracks[track].name;
      time.textContent = `${fmt(player.currentTime)} / ${fmt(player.duration)}`;
      vol.textContent = player.muted ? '🔇' : `🔊 ${Math.round(player.volume * 100)}%`;
      bar.style.width = (player.duration ? player.currentTime / player.duration * 100 : 0) + '%';
      toggle.textContent = player.paused ? '▶' : '❚❚';
      art.classList.toggle('playing', !player.paused);
      art.classList.toggle('video', !!player.videoWidth);
    };
    const tick = setInterval(() => draw(), 500); cleanup = () => { clearInterval(tick); player.pause(); };
    draw();
    return el('div', { class: 'media' }, art, name, progress,
      el('div', { class: 'row', dir: 'ltr' }, btn('⏮', () => media('prev')), toggle, btn('⏭', () => media('next')), btn('−', () => media('voldown')), vol, btn('+', () => media('volup')), btn('🔇', () => media('mute')), time),
      el('div', { class: 'row' }, url, btn(t('load'), () => /^https:\/\//.test(url.value) ? addUrl(url.value, url.value.split('/').pop()) : toast(t('mediaErr'))),
        ...filePicker('video/*,audio/*', false, ([f]) => addUrl(URL.createObjectURL(f), f.name))));
  },
  slides() {
    const screen = el('div', { class: 'slide glass' }), count = el('span', { dir: 'ltr' }), clock = el('span', { dir: 'ltr' });
    const editor = el('textarea', { class: 'field', rows: 5, dir: 'auto', id: 'slideText' }); editor.value = show.text ?? defaultText();
    const edit = el('details', {}, el('summary', { 'data-click': '' }, t('editSlides')), editor,
      el('div', { class: 'row' }, btn(t('apply'), () => { show.text = editor.value; show.i = 0; draw(); }),
        ...filePicker('image/*', true, fs => { fs.forEach(f => show.images.push(URL.createObjectURL(f))); draw(); })));
    draw = () => {
      const all = slides(); show.i = Math.min(show.i, Math.max(0, all.length - 1));
      const s = all[show.i];
      screen.classList.toggle('blank', show.blank);
      if (!s) screen.replaceChildren();
      else if (s.src) screen.replaceChildren(el('img', { src: s.src, alt: '' }));
      else { const [head, ...rest] = s.text.split('\n'); screen.replaceChildren(el('h1', { dir: 'auto' }, head), ...rest.map(l => el('p', { dir: 'auto' }, l))); }
      count.textContent = `${t('slide')} ${show.i + 1} / ${all.length}`;
      const sec = show.started ? Math.floor((Date.now() - show.started) / 1000) : 0;
      clock.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    };
    const tick = setInterval(() => draw(), 1000);
    cleanup = () => { clearInterval(tick); show.laser = false; show.blank = false; TVMX.tv.setLaser(false); };
    draw();
    return el('div', { class: 'show' }, screen, el('div', { class: 'row' }, btn(t('prev'), () => pres('prev')), count, btn(t('next'), () => pres('next')),
      btn(t('startShow'), () => pres('start')), clock, btn(t('blank'), () => pres('blank')), btn(t('laser'), () => pres('laser'))), edit);
  },
  game: gameView,
  guide() {
    return el('article', { class: 'guide' }, el('h1', {}, 'TV MOUSE X'), ...['how', 'gestures', 's1', 's2', 's3', 'd_hint', 'mediaNote', 'openFileNote', 'fsHint', 'discNote', 'limit', 'privacy', 'gameHelp', 'f4d']
      .map(k => el(k === 'how' ? 'h2' : 'p', { class: k === 'how' ? '' : 'glass' }, t(k))));
  },
  set() {
    const host = el('div');
    TVMX.pointerControls(host, TVMX.tv.getSettings, TVMX.tv.setSettings);
    const check = el('input', { type: 'checkbox' }); check.checked = TVMX.tv.isDiscoverable(); check.onchange = () => TVMX.tv.setDiscoverable(check.checked);
    return el('div', { class: 'settings glass' }, host, el('label', { class: 'check' }, check, t('discoverable')),
      el('div', { class: 'row' }, btn(t('language'), () => TVMX.toggleLang()), btn(t('disconnect'), () => TVMX.tv.kick(), { class: 'btn danger' })));
  }
};
function render() {
  cleanup && cleanup(); cleanup = null; draw = () => {};
  stage.replaceChildren(el('div', { class: 'view view-' + current }, current === 'home' ? '' : el('div', { class: 'viewhead' }, btn(t('back'), () => back()), el('h2', {}, t('a_' + current))), views[current]()));
}
function open(id) {
  if (!views[id]) return;
  if (id !== current) history.push(current);
  history = history.slice(-20);
  if (id === current && stage.firstChild) return;
  current = id; render(); TVMX.tv && TVMX.tv.sendState();
}
function back() { current = history.pop() || 'home'; render(); TVMX.tv.sendState(); }
function toggleMenu() {
  const c = $('#ctx');
  if (!c.hidden) { c.hidden = true; return; }
  TVMX.tv.showMenu([['home'], ['desk'], ['notes'], ['media'], ['slides'], ['game'], ['guide'], ['set']].map(([id]) => [t('a_' + id), () => open(id)]), innerWidth / 2 - 120, innerHeight * .15);
}
TVMX.apps = {
  mount: s => { stage = s; }, open, back, toggleMenu, media, pres, pad, releasePad: () => game.keys.clear(), refresh: render,
  state: () => ({ app: current, playing: !player.paused, volume: Math.round(player.volume * 100), muted: player.muted, slide: show.i + 1, total: slides().length })
};
})();
