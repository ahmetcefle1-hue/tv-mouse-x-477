#!/usr/bin/env node
/* TV MOUSE X — static server + WebSocket pairing relay. Zero dependencies (Node 18+). */
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.join(__dirname, 'public');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const GRACE_MS = Number(process.env.GRACE_MS || 120000);   // how long a dropped TV room survives
const MAX_ROOMS = 2000;
const MAX_MSG = 8 * 1024;

/* ───────── minimal RFC 6455 WebSocket ───────── */
class Socket {
  constructor(sock) {
    this.sock = sock; this.buf = Buffer.alloc(0); this.frags = []; this.fragLen = 0;
    this.closed = false; this.alive = true; this.onmessage = () => {}; this.onclose = () => {};
    sock.setNoDelay(true);
    sock.on('data', d => this._data(d));
    sock.on('error', () => this.destroy());
    sock.on('close', () => this.destroy());
    sock.on('end', () => this.destroy());
  }
  _frame(op, payload) {
    if (this.closed) return;
    const n = payload.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n])
      : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null;
    if (!head) return;
    if (this.sock.writableLength > 1 << 20) return this.destroy(); // stuck consumer
    this.sock.write(Buffer.concat([head, payload]));
  }
  send(obj) { this._frame(1, Buffer.from(JSON.stringify(obj))); }
  ping() { this._frame(9, Buffer.alloc(0)); }
  close(code = 1000) { const b = Buffer.alloc(2); b.writeUInt16BE(code); this._frame(8, b); this.destroy(); }
  destroy() {
    if (this.closed) return;
    this.closed = true; this.sock.end(); setTimeout(() => this.sock.destroy(), 500).unref();
    this.onclose();
  }
  _data(d) {
    if (this.closed) return;
    this.buf = Buffer.concat([this.buf, d]);
    while (!this.closed && this.buf.length >= 2) {
      const fin = this.buf[0] & 0x80, op = this.buf[0] & 0x0f, masked = this.buf[1] & 0x80;
      let len = this.buf[1] & 0x7f, off = 2;
      if ((this.buf[0] & 0x70) || !masked) return this.close(1002);
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) return this.close(1009);
      if (len > MAX_MSG) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4); off += 4;
      const data = Buffer.from(this.buf.subarray(off, off + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + len);
      if (op === 8) return this.close();
      if (op === 9) { this._frame(10, data.subarray(0, 125)); continue; }
      if (op === 10) { this.alive = true; continue; }
      if (op !== 0 && op !== 1) return this.close(1003);
      if ((op === 1) === (this.frags.length > 0)) return this.close(1002);
      this.frags.push(data); this.fragLen += data.length;
      if (this.fragLen > MAX_MSG) return this.close(1009);
      if (fin) {
        const text = Buffer.concat(this.frags).toString('utf8');
        this.frags = []; this.fragLen = 0; this.alive = true;
        this.onmessage(text);
      }
    }
  }
}

/* ───────── rooms ───────── */
const rooms = new Map();     // code -> room
const failures = new Map();  // ip -> {n, until}
const clients = new Set();
const rand = (n = 18) => crypto.randomBytes(n).toString('base64url');
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const clean = (s, n = 40) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);

function newCode() {
  let c;
  do c = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); while (rooms.has(c));
  return c;
}
function clientIp(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) {
    // the right-most entry is the one appended by our own proxy
    return req.headers['x-forwarded-for'].split(',').pop().trim();
  }
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const isPrivate = ip => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd]|fe80)/i.test(ip);
// "same network": same private LAN, or (on a public host) same public address
const netKey = ip => isPrivate(ip) ? 'lan' : ip;

function blocked(ip) { const f = failures.get(ip); return f && f.n >= 8 && Date.now() < f.until; }
function fail(ip) {
  let f = failures.get(ip);
  if (!f || Date.now() > f.until) f = { n: 0, until: 0 };
  f.n++; f.until = Date.now() + 60000; failures.set(ip, f);
}

function endRoom(room, reason) {
  rooms.delete(room.code); clearTimeout(room.timer);
  for (const ws of [room.tv, room.phone, ...room.pending.values()]) {
    if (ws) { ws.send({ t: 'ended', reason }); ws.room = null; ws.role = null; }
  }
}
function dropPhone(room, reason) {
  const p = room.phone;
  room.phone = null; room.phoneKey = null;
  if (p) { p.send({ t: 'ended', reason }); p.room = null; p.role = null; }
  // rotate the QR secret so a removed phone cannot silently rejoin
  room.token = rand();
  if (room.tv) {
    room.tv.send({ t: 'peer', online: false, gone: true });
    room.tv.send({ t: 'token', token: room.token });
  }
}
function attachPhone(room, ws, name) {
  room.phone = ws; room.phoneKey = rand(); room.phoneName = name;
  ws.room = room; ws.role = 'phone';
  ws.send({ t: 'joined', code: room.code, key: room.phoneKey, tvName: room.name, tvOnline: !!room.tv, kind: room.kind });
  room.tv && room.tv.send({ t: 'peer', online: true, name });
}

const handlers = {
  create(ws, m) {
    if (ws.room) return;
    if (rooms.size >= MAX_ROOMS) return ws.send({ t: 'error', code: 'full' });
    if (blocked(ws.ip)) return ws.send({ t: 'error', code: 'rate' });
    const room = {
      code: newCode(), token: rand(), tvKey: rand(), tv: ws, phone: null, phoneKey: null,
      phoneName: '', pending: new Map(), net: netKey(ws.ip),
      name: clean(m.name, 30) || 'TV', discoverable: m.discoverable === true,
      kind: m.kind === 'agent' ? 'agent' : 'web', timer: null
    };
    rooms.set(room.code, room); ws.room = room; ws.role = 'tv';
    ws.send({ t: 'created', code: room.code, token: room.token, key: room.tvKey });
  },
  resumeTv(ws, m) {
    if (ws.room) return;
    const room = rooms.get(String(m.code));
    if (!room || !same(m.key, room.tvKey)) return ws.send({ t: 'error', code: 'expired' });
    clearTimeout(room.timer);
    if (room.tv && room.tv !== ws) { room.tv.room = null; room.tv.close(); }
    room.tv = ws; ws.room = room; ws.role = 'tv';
    ws.send({ t: 'created', code: room.code, token: room.token, key: room.tvKey, resumed: true,
      peer: !!room.phone, peerName: room.phoneName });
    room.phone && room.phone.send({ t: 'peer', online: true });
  },
  join(ws, m) {
    if (ws.room) return;
    if (blocked(ws.ip)) return ws.send({ t: 'error', code: 'rate' });
    const room = rooms.get(String(m.code));
    if (!room) { fail(ws.ip); return ws.send({ t: 'error', code: 'notfound' }); }
    if (m.token && !same(m.token, room.token)) { fail(ws.ip); return ws.send({ t: 'error', code: 'badtoken' }); }
    if (!room.tv) return ws.send({ t: 'error', code: 'tvoffline' });
    if (room.phone) return ws.send({ t: 'error', code: 'busy' });
    const name = clean(m.name) || 'Phone';
    if (m.token) return attachPhone(room, ws, name);   // scanned the QR: physical proof
    // typed / discovered code: the person at the TV must approve
    if (room.pending.size >= 3) return ws.send({ t: 'error', code: 'busy' });
    const id = rand(6);
    room.pending.set(id, ws); ws.room = room; ws.role = 'pending'; ws.pendingId = id; ws.pendingName = name;
    ws.send({ t: 'waiting' });
    room.tv.send({ t: 'request', id, name });
  },
  approve(ws, m) {
    if (ws.role !== 'tv') return;
    const room = ws.room, p = room.pending.get(m.id);
    if (!p) return;
    room.pending.delete(m.id); p.room = null; p.role = null;
    if (m.ok !== true) { fail(p.ip); return p.send({ t: 'error', code: 'denied' }); }
    if (room.phone) return p.send({ t: 'error', code: 'busy' });
    attachPhone(room, p, p.pendingName);
  },
  resume(ws, m) {
    if (ws.room) return;
    if (blocked(ws.ip)) return ws.send({ t: 'error', code: 'rate' });
    const room = rooms.get(String(m.code));
    if (!room || !room.phoneKey || !same(m.key, room.phoneKey)) return ws.send({ t: 'error', code: 'expired' });
    if (room.phone && room.phone !== ws) { room.phone.room = null; room.phone.close(); }
    room.phone = ws; ws.room = room; ws.role = 'phone';
    ws.send({ t: 'joined', code: room.code, key: room.phoneKey, tvName: room.name, tvOnline: !!room.tv, kind: room.kind, resumed: true });
    room.tv && room.tv.send({ t: 'peer', online: true, name: room.phoneName });
  },
  discover(ws) {
    const key = netKey(ws.ip);
    const list = [...rooms.values()]
      .filter(r => r.discoverable && r.tv && !r.phone && r.net === key)
      .slice(0, 10).map(r => ({ code: r.code, name: r.name }));
    ws.send({ t: 'devices', list });
  },
  discoverable(ws, m) { if (ws.role === 'tv') ws.room.discoverable = m.on === true; },
  cmd(ws, m) {            // phone -> TV, only after pairing
    if (ws.role !== 'phone' || !m.d || typeof m.d !== 'object') return;
    ws.room.tv && ws.room.tv.send({ t: 'cmd', d: m.d });
  },
  state(ws, m) {          // TV -> phone
    if (ws.role !== 'tv' || !m.d || typeof m.d !== 'object') return;
    ws.room.phone && ws.room.phone.send({ t: 'state', d: m.d });
  },
  kick(ws) { if (ws.role === 'tv') dropPhone(ws.room, 'kicked'); },
  leave(ws) {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'phone') dropPhone(room, 'left');
    else if (ws.role === 'tv') endRoom(room, 'tvclosed');
    else { room.pending.delete(ws.pendingId); room.tv && room.tv.send({ t: 'requestGone', id: ws.pendingId }); ws.room = null; ws.role = null; }
  },
  ping(ws, m) { ws.send({ t: 'pong', ts: Number(m.ts) || 0 }); }
};

function onConnection(ws) {
  let count = 0, windowStart = Date.now();
  clients.add(ws);
  ws.onmessage = text => {
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; count = 0; }
    if (++count > 240) return;                       // flood protection
    let m;
    try { m = JSON.parse(text); } catch { return ws.close(1003); }
    if (m && typeof m.t === 'string' && Object.prototype.hasOwnProperty.call(handlers, m.t)) handlers[m.t](ws, m);
  };
  ws.onclose = () => {
    clients.delete(ws);
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'tv' && room.tv === ws) {
      room.tv = null;
      room.phone && room.phone.send({ t: 'peer', online: false });
      for (const p of room.pending.values()) { p.send({ t: 'error', code: 'tvoffline' }); p.room = null; p.role = null; }
      room.pending.clear();
      room.timer = setTimeout(() => endRoom(room, 'expired'), GRACE_MS);
    } else if (ws.role === 'phone' && room.phone === ws) {
      room.phone = null;                              // keeps phoneKey so it can resume
      room.tv && room.tv.send({ t: 'peer', online: false });
      const key = room.phoneKey;
      setTimeout(() => { if (!room.phone && room.phoneKey === key) dropPhone(room, 'expired'); }, GRACE_MS).unref();
    } else if (ws.role === 'pending') {
      room.pending.delete(ws.pendingId);
      room.tv && room.tv.send({ t: 'requestGone', id: ws.pendingId });
    }
  };
}

setInterval(() => {
  for (const ws of clients) { if (!ws.alive) { ws.destroy(); continue; } ws.alive = false; ws.ping(); }
  for (const [ip, f] of failures) if (Date.now() > f.until) failures.delete(ip);
}, 15000).unref();

/* ───────── static files ───────── */
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "media-src 'self' blob: https:; connect-src 'self' ws: wss:; frame-ancestors 'none'"
};
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
}
function handle(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/api/info') {
    // LAN addresses are only revealed to the machine / local network itself
    const local = isPrivate(clientIp(req));
    res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ lan: local ? lanAddresses() : [], port: PORT, publicUrl: process.env.PUBLIC_URL || '' }));
  }
  if (p === '/') p = '/index.html';
  if (p === '/tv' || p === '/remote') p += '.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { ...SECURITY, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { ...SECURITY, 'Content-Type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const tls = process.env.TLS_CERT && process.env.TLS_KEY;
const server = tls
  ? https.createServer({ cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }, handle)
  : http.createServer(handle);

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  const origin = req.headers.origin;
  let originOk = true;   // non-browser clients (the agent) send no Origin
  if (origin) { try { originOk = new URL(origin).host === req.headers.host; } catch { originOk = false; } }
  if (req.url !== '/ws' || !key || !originOk) return sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const ws = new Socket(sock);
  ws.ip = clientIp(req);
  onConnection(ws);
});

server.listen(PORT, () => {
  const s = tls ? 'https' : 'http';
  console.log(`\n  TV MOUSE X — YOUR PHONE. YOUR TV. YOUR CONTROL.\n\n  This computer : ${s}://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  On your Wi-Fi : ${s}://${ip}:${PORT}   (TV: add /tv)`);
  console.log('');
});
