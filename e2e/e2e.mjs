const Y = await import(new URL('../frontend/node_modules/yjs/dist/yjs.mjs', import.meta.url).href);
const base = process.env.E2E_HTTP ?? 'http://localhost:5173';
const wsBase = process.env.E2E_WS ?? 'ws://localhost:5173';
const slow = Number(process.env.E2E_SLOW ?? 1); // raise when the database is far away
const sleep = ms => new Promise(r => setTimeout(r, ms * slow));
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };

const room = await (await fetch(base + '/api/rooms', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({title:'e2e', language:'javascript'})})).json();
ok(room.roomId && room.interviewerToken && room.candidateToken, 'create room via proxy');
const get = async t => fetch(`${base}/api/rooms/${room.roomId}`, {headers:{'X-Room-Token': t}}).then(r => r.json());
ok((await get(room.interviewerToken)).role === 'INTERVIEWER', 'interviewer role');
ok((await get(room.candidateToken)).role === 'CANDIDATE', 'candidate role');
const qs = await (await fetch(base + '/api/questions')).json();
ok(qs.length >= 6, `question bank (${qs.length})`);

function client(token) {
  const doc = new Y.Doc(); const texts = []; let peers = null;
  const ws = new WebSocket(`${wsBase}/ws/rooms/${room.roomId}?token=${token}`);
  ws.binaryType = 'arraybuffer';
  ws.onmessage = e => { if (typeof e.data === 'string') { const m = JSON.parse(e.data); texts.push(m); if (m.type === 'peers') peers = m.peers; } else Y.applyUpdate(doc, new Uint8Array(e.data), 'remote'); };
  doc.on('update', (u, origin) => { if (origin !== 'remote' && ws.readyState === 1) ws.send(u); });
  return { doc, ws, texts, get peers() { return peers; }, open: new Promise(r => ws.onopen = r) };
}
const a = client(room.interviewerToken), b = client(room.candidateToken);
await Promise.all([a.open, b.open]); await sleep(300);
ok(a.peers?.length === 2 && b.peers?.length === 2, 'presence shows 2 peers');

a.doc.getText('code').insert(0, 'function twoSum(){}');
await sleep(300);
ok(b.doc.getText('code').toString() === 'function twoSum(){}', 'A -> B live sync');
b.doc.getText('code').insert(0, '// hi\n');
await sleep(300);
ok(a.doc.getText('code').toString() === b.doc.getText('code').toString(), 'B -> A live sync, docs converge');

// concurrent edits converge
a.doc.getText('code').insert(0, 'X'); b.doc.getText('code').insert(b.doc.getText('code').length, 'Y');
await sleep(400);
ok(a.doc.getText('code').toString() === b.doc.getText('code').toString(), 'concurrent edits converge');

a.ws.send(JSON.stringify({type:'chat', from:'interviewer', text:'hello', ts: Date.now()}));
a.ws.send(JSON.stringify({type:'timer', action:'start', startedAt: Date.now(), durationSec: 1800}));
a.ws.send(JSON.stringify({type:'language', language:'python'}));
await sleep(300);
ok(b.texts.some(m => m.type === 'chat' && m.text === 'hello'), 'chat relayed');

// late joiner
const c = client(room.candidateToken); await c.open; await sleep(500);
ok(c.doc.getText('code').toString() === a.doc.getText('code').toString(), 'late joiner gets document history');
ok(c.texts.some(m => m.type === 'timer') && c.texts.some(m => m.type === 'language' && m.language === 'python'), 'late joiner gets timer+language state');

// bad token
const bad = new WebSocket(`${wsBase}/ws/rooms/${room.roomId}?token=nope`);
const closed = await new Promise(r => { bad.onclose = e => r(e.code); bad.onerror = () => {}; setTimeout(() => r('timeout'), 3000); });
ok(closed === 1008, `bad token closes with 1008 (got ${closed})`);

// notes / scorecard / replay
const h = t => ({'X-Room-Token': t, 'Content-Type':'application/json'});
await fetch(`${base}/api/rooms/${room.roomId}/notes`, {method:'PUT', headers:h(room.interviewerToken), body: JSON.stringify({notes:'good'})});
ok((await (await fetch(`${base}/api/rooms/${room.roomId}/notes`, {headers:h(room.interviewerToken)})).json()).notes === 'good', 'notes round trip');
ok((await fetch(`${base}/api/rooms/${room.roomId}/notes`, {headers:h(room.candidateToken)})).status === 403, 'candidate blocked from notes (403)');
const sc = {problemSolving:4, codeQuality:3, communication:5, testing:2, recommendation:'HIRE', comments:'ok'};
await fetch(`${base}/api/rooms/${room.roomId}/scorecard`, {method:'PUT', headers:h(room.interviewerToken), body: JSON.stringify(sc)});
ok((await (await fetch(`${base}/api/rooms/${room.roomId}/scorecard`, {headers:h(room.interviewerToken)})).json()).recommendation === 'HIRE', 'scorecard round trip');
const replay = await (await fetch(`${base}/api/rooms/${room.roomId}/replay`, {headers:h(room.interviewerToken)})).json();
const rd = new Y.Doc(); for (const e of replay) Y.applyUpdate(rd, Uint8Array.from(Buffer.from(e.data, 'base64')));
ok(replay.length >= 3 && rd.getText('code').toString() === a.doc.getText('code').toString(), `replay rebuilds final doc (${replay.length} events)`);
ok((await fetch(`${base}/api/rooms/${room.roomId}/replay`, {headers:h(room.candidateToken)})).status === 403, 'candidate blocked from replay (403)');
[a, b, c].forEach(x => x.ws.close()); process.exit(process.exitCode || 0);
