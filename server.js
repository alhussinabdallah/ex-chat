const http = require('http'), fs = require('fs'), path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const hashPw = (p, s) => new Promise((res, rej) => crypto.scrypt(p, s, 32, (e, k) => e ? rej(e) : res(k.toString('hex'))));

const PUB = path.join(__dirname, 'public');
const DB = path.join(__dirname, 'data.json');
let db = {
  servers: [{ id: 's1', name: 'PUBG MOBILE', channels: [{ id: 'c1', name: 'general' }, { id: 'c2', name: 'news' }, { id: 'c3', name: 'matches' }] }],
  msgs: {}
};
try { db = JSON.parse(fs.readFileSync(DB, 'utf8')); } catch {}
db.users = db.users || {};
let saving = false, again = false;
const save = () => {
  if (saving) { again = true; return; }
  saving = true;
  const tmp = DB + '.tmp';
  const done = () => { saving = false; if (again) { again = false; save(); } };
  fs.writeFile(tmp, JSON.stringify(db), e => e ? done() : fs.rename(tmp, DB, done));
};

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  const f = q.url === '/' ? '/index.html' : q.url.split('?')[0];
  const p = path.join(PUB, path.normalize(f));
  if (p !== PUB && !p.startsWith(PUB + path.sep)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => {
    if (e) { r.writeHead(404); return r.end('Not found'); }
    r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'text/plain' });
    r.end(d);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const users = new Map(); // socket -> { name }
const send = (w, o) => w.readyState === 1 && w.send(JSON.stringify(o));
const names = () => [...users.values()].map(u => u.name);
const everyone = o => users.forEach((_, w) => send(w, o));
const dmMembers = ch => ch.slice(3).split('|');
const toChannel = (ch, o, except) => users.forEach((u, w) => {
  if (u.name === except) return;
  if (ch.startsWith('dm:') && !dmMembers(ch).includes(u.name)) return;
  send(w, o);
});
const valid = (ch, name) => ch.startsWith('dm:')
  ? dmMembers(ch).includes(name)
  : db.servers.some(s => s.channels.some(c => c.id === ch));
const limited = ws => {
  const t = Date.now();
  ws.hits = (ws.hits || []).filter(x => t - x < 10000);
  if (ws.hits.length >= 10) return true;
  ws.hits.push(t);
  return false;
};
const slow = ws => send(ws, { t: 'warn', msg: 'براحة شوية، ابعت بعد ثواني' });
const uid = p => p + Date.now().toString(36) + Math.floor(Math.random() * 99);

wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => ws.terminate());
  ws.on('message', async raw => {
    let d; try { d = JSON.parse(raw); } catch { return send(ws, { t: 'err', msg: 'صيغة الرسالة غير صحيحة' }); }
    const u = users.get(ws);

    if (d.t === 'login' && !u) {
      if (ws.busy) return;
      ws.busy = true;
      try {
      const want = String(d.name || '').replace(/[|:<>]/g, '').trim().slice(0, 20);
      const pass = String(d.pass || '');
      const fail = msg => send(ws, { t: 'err', msg });
      if (!want) return fail('اكتب اسم مستخدم');
      if (pass.length < 4) return fail('الباسورد لازم يكون 4 حروف على الأقل');
      const id = want.toLowerCase();
      let acc = db.users[id];
      if (!acc) {
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = await hashPw(pass, salt);
        if (db.users[id]) return fail('الاسم اتاخد، جرّب تاني');
        acc = db.users[id] = { name: want, salt, hash };
        save();
      } else if (!crypto.timingSafeEqual(Buffer.from(await hashPw(pass, acc.salt), 'hex'), Buffer.from(acc.hash, 'hex'))) {
        return fail('الباسورد غلط');
      }
      if (ws.readyState !== 1) return;
      const name = acc.name;
      users.forEach((x, w) => { if (x.name === name) { users.delete(w); send(w, { t: 'err', code: 'kicked', msg: 'حسابك اتفتح من جهاز تاني' }); w.terminate(); } });
      users.set(ws, { name });
      const dms = Object.keys(db.msgs)
        .filter(k => k.startsWith('dm:') && dmMembers(k).includes(name))
        .map(k => dmMembers(k).find(n => n !== name)).filter(Boolean);
      send(ws, { t: 'init', me: name, servers: db.servers, online: names(), dms });
      everyone({ t: 'online', list: names() });
      } catch { send(ws, { t: 'err', msg: 'حصل خطأ، جرّب تاني' }); } finally { ws.busy = false; }
      return;
    }
    if (!u) return;

    // dm:A|B and dm:B|A are the same conversation
    if (typeof d.ch === 'string' && d.ch.startsWith('dm:')) d.ch = 'dm:' + dmMembers(d.ch).sort().join('|');

    if (d.t === 'hist' && typeof d.ch === 'string' && valid(d.ch, u.name))
      send(ws, { t: 'hist', ch: d.ch, msgs: (db.msgs[d.ch] || []).slice(-100) });

    else if (d.t === 'msg' && typeof d.ch === 'string' && valid(d.ch, u.name)) {
      if (limited(ws)) return slow(ws);
      const text = String(d.text || '').trim().slice(0, 2000);
      if (!text) return;
      const m = { id: uid('m'), u: u.name, text, ts: Date.now() };
      if (typeof d.cid === 'string' && d.cid) m.cid = d.cid.slice(0, 40);
      (db.msgs[d.ch] = db.msgs[d.ch] || []).push(m);
      if (db.msgs[d.ch].length > 500) db.msgs[d.ch].shift();
      save();
      toChannel(d.ch, { t: 'msg', ch: d.ch, m });
    }

    else if (d.t === 'typing' && typeof d.ch === 'string' && valid(d.ch, u.name) && Date.now() - (ws.lastTy || 0) > 1000 && (ws.lastTy = Date.now()))
      toChannel(d.ch, { t: 'typing', ch: d.ch, u: u.name }, u.name);

    else if (d.t === 'mksrv') {
      if (limited(ws)) return slow(ws);
      const name = String(d.name || '').trim().slice(0, 30);
      if (!name) return;
      const s = { id: uid('s'), name, channels: [{ id: uid('c'), name: 'general' }] };
      db.servers.push(s); save();
      everyone({ t: 'servers', servers: db.servers });
      send(ws, { t: 'focus', sid: s.id, cid: s.channels[0].id });
    }

    else if (d.t === 'mkch') {
      if (limited(ws)) return slow(ws);
      const s = db.servers.find(x => x.id === d.sid);
      const name = String(d.name || '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 30);
      if (!s || !name) return;
      const c = { id: uid('c'), name };
      s.channels.push(c); save();
      everyone({ t: 'servers', servers: db.servers });
      send(ws, { t: 'focus', sid: s.id, cid: c.id });
    }
  });
  ws.on('close', () => { if (users.delete(ws)) everyone({ t: 'online', list: names() }); });
});

setInterval(() => wss.clients.forEach(w => { if (!w.alive) return w.terminate(); w.alive = false; w.ping(); }), 30000);

let port = Number(process.env.PORT) || 3000, tries = 0;
const listen = () => server.listen(port);
server.on('listening', () => console.log('Ex running on http://localhost:' + port));
wss.on('error', () => {}); // ws re-emits server errors; server.on('error') below handles them
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT && tries++ < 10) {
    console.log(`Port ${port} is busy, trying ${port + 1}...`);
    port++;
    return process.on('unhandledRejection', e => console.error('[warn] unhandled rejection:', e && e.message));

const flushNow = () => {
  try {
    fs.writeFileSync(DB + '.sync.tmp', JSON.stringify(db));
    fs.renameSync(DB + '.sync.tmp', DB);
  } catch (e) { console.error('final save failed: ' + e.message); }
};
const bye = () => { flushNow(); process.exit(0); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);

listen();
  }
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use.` : 'Server error: ' + e.message);
  process.exit(1);
});
listen();
