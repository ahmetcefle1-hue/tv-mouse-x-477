#!/usr/bin/env node
/* TV MOUSE X receiver agent (optional, Node 22+): drives the REAL system of a device.
 *   node agent/agent.js http://SERVER:8080              Linux desktop / HTPC on X11 (needs xdotool)
 *   node agent/agent.js http://SERVER:8080 --adb        Android TV over ADB (keys and text; no mouse pointer)
 */
'use strict';
const { execFile } = require('child_process');
const readline = require('readline');

const server = process.argv[2], adb = process.argv.includes('--adb');
if (!server || !/^https?:\/\//.test(server)) { console.log('Usage: node agent/agent.js http://SERVER:PORT [--adb]'); process.exit(1); }
if (typeof WebSocket === 'undefined') { console.log('Node 22 or newer is required.'); process.exit(1); }

let queue = Promise.resolve(), backlog = 0;
function run(cmd, args) {
  if (backlog > 60) return;
  backlog++;
  queue = queue.then(() => new Promise(done => execFile(cmd, args, { timeout: 5000 }, err => {
    if (err) console.error(`${cmd}: ${err.code === 'ENOENT' ? 'not installed' : err.message.split('\n')[0]}`);
    backlog--; done();
  })));
}
const xdo = (...a) => run('xdotool', a);
const shell = (...a) => run('adb', ['shell', 'input', ...a]);
const q = s => `'${s.replace(/'/g, `'\\''`)}'`;     // adb passes arguments through a device shell
const int = (v, lim = 600) => Math.round(Math.max(-lim, Math.min(lim, Number(v) || 0)));

const X = {
  nav: { home: 'super', back: 'alt+Left', menu: 'Menu' },
  media: { play: 'XF86AudioPlay', next: 'XF86AudioNext', prev: 'XF86AudioPrev', volup: 'XF86AudioRaiseVolume', voldown: 'XF86AudioLowerVolume', mute: 'XF86AudioMute' },
  pres: { next: 'Right', prev: 'Left', first: 'Home', start: 'F5', blank: 'b' },
  pad: { up: 'Up', down: 'Down', left: 'Left', right: 'Right', a: 'Return', b: 'Escape', x: 'x', y: 'y', start: 'p', select: 'Tab' },
  key: { Enter: 'Return', Backspace: 'BackSpace', Space: 'space', Escape: 'Escape', Tab: 'Tab', ArrowLeft: 'Left', ArrowRight: 'Right' }
};
const A = {
  nav: { home: 3, back: 4, menu: 82 }, media: { play: 85, next: 87, prev: 88, volup: 24, voldown: 25, mute: 164 },
  pres: { next: 22, prev: 21 }, pad: { up: 19, down: 20, left: 21, right: 22, a: 23, b: 4, x: 99, y: 100, start: 108, select: 109 },
  key: { Enter: 66, Backspace: 67, Space: 62, Escape: 111, Tab: 61, ArrowLeft: 21, ArrowRight: 22 }
};
const pick = (table, k) => Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined;
let settings = { speed: 1.4 }, scrollAcc = 0, padAcc = { x: 0, y: 0 };

function command(d) {
  const T = adb ? A : X;
  const keyFor = (group, name) => { const k = pick(T[group], name); if (k !== undefined) adb ? shell('keyevent', String(k)) : xdo('key', '--clearmodifiers', k); };
  switch (d.k) {
    case 'settings': if (d.s && d.s.speed > 0) settings.speed = Math.min(4, d.s.speed); break;
    case 'move':
      if (!adb) xdo('mousemove_relative', '--', String(int(d.x * settings.speed)), String(int(d.y * settings.speed)));
      else {                                         // Android has no pointer: swipes become D-pad steps
        padAcc.x += int(d.x); padAcc.y += int(d.y);
        if (Math.abs(padAcc.x) > 70) { keyFor('pad', padAcc.x > 0 ? 'right' : 'left'); padAcc = { x: 0, y: 0 }; }
        else if (Math.abs(padAcc.y) > 70) { keyFor('pad', padAcc.y > 0 ? 'down' : 'up'); padAcc = { x: 0, y: 0 }; }
      }
      break;
    case 'down': if (!adb) xdo('mousedown', '1'); break;
    case 'up': if (!adb) xdo('mouseup', '1'); break;
    case 'click':
      if (adb) keyFor(d.b === 2 ? 'nav' : 'pad', d.b === 2 ? 'menu' : 'a');
      else xdo('click', d.b === 2 ? '3' : d.b === 1 ? '2' : '1');
      break;
    case 'scroll':
      scrollAcc += int(d.y);
      while (Math.abs(scrollAcc) >= 40) {
        const downward = scrollAcc > 0; scrollAcc -= downward ? 40 : -40;
        adb ? keyFor('pad', downward ? 'down' : 'up') : xdo('click', downward ? '5' : '4');
      }
      break;
    case 'text': {
      const s = String(d.s || '').slice(0, 500);
      if (!adb) xdo('type', '--clearmodifiers', '--', s);
      else if (/^[\x20-\x7e]+$/.test(s)) shell('text', q(s.replace(/ /g, '%s')));
      else console.log('ADB cannot type non-ASCII text (Arabic needs a TV-side keyboard app).');
      break;
    }
    case 'key': keyFor('key', d.key); break;
    case 'nav': keyFor('nav', d.a); break;
    case 'media': keyFor('media', d.a); break;
    case 'pres': keyFor('pres', d.a); break;
    case 'pad': if (d.on) keyFor('pad', d.btn); break;
  }
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const url = server.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
let ws, room = null, asking = null;
const send = o => ws.readyState === 1 && ws.send(JSON.stringify(o));
function connect() {
  ws = new WebSocket(url);
  ws.onopen = () => send(room ? { t: 'resumeTv', code: room.code, key: room.key } : { t: 'create', name: adb ? 'Android TV (agent)' : 'Computer (agent)', kind: 'agent' });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'created') {
      room = { code: m.code, key: m.key };
      console.log(`\nPairing code: ${m.code}\nPhone: ${server.replace(/\/$/, '')}/remote\nCtrl+C ends the session.\n`);
    } else if (m.t === 'request') {
      asking = m.id;
      rl.question(`Allow "${m.name}" to control this device? [y/N] `, a => { if (asking === m.id) send({ t: 'approve', id: m.id, ok: /^y/i.test(a.trim()) }); asking = null; });
    } else if (m.t === 'peer') console.log(m.online ? 'Phone connected.' : 'Phone disconnected.');
    else if (m.t === 'cmd' && m.d) command(m.d);
    else if (m.t === 'ended' || (m.t === 'error' && m.code === 'expired')) { room = null; send({ t: 'create', name: 'Agent', kind: 'agent' }); }
  };
  ws.onclose = () => { console.log('Connection lost, retrying…'); setTimeout(connect, 2000); };
  ws.onerror = () => {};
}
setInterval(() => send({ t: 'ping' }), 10000);
process.on('SIGINT', () => { send({ t: 'leave' }); xdoRelease(); setTimeout(() => process.exit(0), 200); });
function xdoRelease() { if (!adb) xdo('mouseup', '1'); }
connect();
