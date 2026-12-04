/* Protocol & security tests — no dependencies, Node 22+.  npm test */
'use strict';
const { spawn } = require('child_process');
const assert = require('assert/strict');
const path = require('path');
const PORT = 18000 + Math.floor(Math.random() * 1000);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), inbox = [];
  ws.onmessage = e => inbox.push(JSON.parse(e.data));
  return new Promise((res, rej) => {
    ws.onerror = rej;
    ws.onopen = () => res({
      ws, inbox, send: o => ws.send(JSON.stringify(o)),
      async next(type) {
        for (let i = 0; i < 100; i++) { const k = inbox.findIndex(m => m.t === type); if (k >= 0) return inbox.splice(k, 1)[0]; await sleep(10); }
        throw new Error('timeout waiting for ' + type + ' got ' + JSON.stringify(inbox));
      }
    });
  });
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, GRACE_MS: 600 }, stdio: 'ignore' });
  let passed = 0;
  const ok = name => { passed++; console.log('  ✓ ' + name); };
  try {
    await sleep(500);
    const tv = await client(); tv.send({ t: 'create', name: 'Test', discoverable: true });
    const room = await tv.next('created');
    assert.match(room.code, /^\d{6}$/); ok('6-digit room code');

    const intruder = await client();
    intruder.send({ t: 'cmd', d: { k: 'click' } }); await sleep(80);
    assert.equal(tv.inbox.length, 0); ok('unpaired device cannot send commands');

    intruder.send({ t: 'join', code: room.code, token: 'x'.repeat(room.token.length) });
    assert.equal((await intruder.next('error')).code, 'badtoken'); ok('wrong QR token rejected');

    intruder.send({ t: 'discover' });
    assert.ok((await intruder.next('devices')).list.some(d => d.code === room.code)); ok('opted-in TV is discoverable');

    intruder.send({ t: 'join', code: room.code }); await intruder.next('waiting');
    let req = await tv.next('request');
    intruder.send({ t: 'cmd', d: { k: 'click' } }); await sleep(80);
    assert.ok(!tv.inbox.some(m => m.t === 'cmd')); ok('pending device cannot control');
    intruder.send({ t: 'approve', id: req.id, ok: true }); await sleep(80);
    assert.ok(!intruder.inbox.some(m => m.t === 'joined')); ok('device cannot approve itself');
    tv.send({ t: 'approve', id: req.id, ok: false });
    assert.equal((await intruder.next('error')).code, 'denied'); ok('TV can deny a code join');

    const phone = await client(); phone.send({ t: 'join', code: room.code, token: room.token, name: '<b>P' });
    const joined = await phone.next('joined'); assert.equal((await tv.next('peer')).name, 'bP'); ok('QR token pairs directly, name sanitised');
    phone.send({ t: 'cmd', d: { k: 'move', x: 5, y: 2 } });
    assert.deepEqual((await tv.next('cmd')).d, { k: 'move', x: 5, y: 2 }); ok('command relayed');
    tv.send({ t: 'state', d: { app: 'home' } }); assert.equal((await phone.next('state')).d.app, 'home'); ok('state relayed back');

    const second = await client(); second.send({ t: 'join', code: room.code, token: room.token });
    assert.equal((await second.next('error')).code, 'busy'); ok('only one controller');

    phone.ws.close(); assert.equal((await tv.next('peer')).online, false);
    const again = await client(); again.send({ t: 'resume', code: room.code, key: joined.key });
    assert.equal((await again.next('joined')).resumed, true); ok('phone resumes after a network drop');
    await tv.next('peer');

    tv.ws.close(); assert.equal((await again.next('peer')).online, false);
    const tv2 = await client(); tv2.send({ t: 'resumeTv', code: room.code, key: room.tvKey || room.key });
    assert.equal((await tv2.next('created')).peer, true); ok('TV resumes its room');

    tv2.send({ t: 'kick' });
    assert.equal((await again.next('ended')).reason, 'kicked');
    const rotated = await tv2.next('token'); assert.notEqual(rotated.token, room.token);
    const back = await client(); back.send({ t: 'resume', code: room.code, key: joined.key });
    assert.equal((await back.next('error')).code, 'expired'); ok('instant disconnect revokes key and rotates QR');

    tv2.ws.close(); await sleep(900);
    const late = await client(); late.send({ t: 'join', code: room.code });
    assert.equal((await late.next('error')).code, 'notfound'); ok('abandoned room expires');

    let limited = false;
    for (let i = 0; i < 12; i++) { late.send({ t: 'join', code: String(100000 + i) }); if ((await late.next('error')).code === 'rate') { limited = true; break; } }
    assert.ok(limited); ok('code guessing is rate limited');

    const res = await fetch(`http://127.0.0.1:${PORT}/..%2fserver.js`); assert.notEqual(res.status, 200); ok('no path traversal');
    const big = await client(); const closed = new Promise(r => big.ws.onclose = r); big.ws.send('x'.repeat(20000)); await closed; ok('oversized frames closed');

    console.log(`\n${passed} tests passed`);
    server.kill(); process.exit(0);
  } catch (e) { console.error(e); server.kill(); process.exit(1); }
})();
