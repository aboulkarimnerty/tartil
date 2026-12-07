// Trois versets récités à la suite (Al-Fatiha 1 à 3, pauses de 0,8 s) : l'application doit enchaîner seule.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = new URL('../www/', import.meta.url).pathname;
const wav = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (req.url.startsWith('/__raw')) { const f2 = path.resolve('sample.raw'); if (fs.existsSync(f2)) { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return fs.createReadStream(f2).pipe(res); } }
  if (req.url.startsWith('/__test.wav')) { res.writeHead(200, { 'Content-Type': 'audio/wav' }); return fs.createReadStream(wav).pipe(res); }
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8766);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
// micro simulé exact : l'enregistrement est joué une seule fois, en temps réel, du début à la fin
await page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext({ sampleRate: 48000 });
    const buf = await ctx.decodeAudioData(await (await fetch('/__test.wav')).arrayBuffer());
    const src = ctx.createBufferSource(); src.buffer = buf;
    const dest = ctx.createMediaStreamDestination(); src.connect(dest); src.start();
    return dest.stream;
  };
});
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto('http://localhost:8766/index.html');
await page.waitForFunction(() => /Modèle prêt/.test(document.querySelector('#status').textContent), null, { timeout: 180000 });
// le même modèle, dans le navigateur, sur l'enregistrement d'origine sans aucun traitement
console.log('[direct] navigateur, son d\'origine 16 kHz :', await page.evaluate(async () => {
  const b = await (await fetch('/__raw')).arrayBuffer(); const a = new Float32Array(b);
  const o = await window.__asr(a); return o.text + ` (${a.length / 16000} s)`; }));
console.log('[direct] navigateur, avec prep() :', await page.evaluate(async () => {
  const a = new Float32Array(await (await fetch('/__raw')).arrayBuffer());
  const o = await window.__asr(window.__prep(a)); return o.text; }));
await page.selectOption('#vsel', '0');
await page.check('#chain');
await page.click('#mic');
const tClick = Date.now();
for (const w of [3000, 6000]) { await page.waitForTimeout(w - (Date.now() - tClick)); console.log(`[mesure] ${((Date.now() - tClick) / 1000).toFixed(1)} s réelles :`, JSON.stringify(await page.evaluate(() => window.__dbgRec && window.__dbgRec()))); }
const seen = [];
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => ({ v: document.querySelector('#vnum').textContent, s: document.querySelector('#status').textContent, h: document.querySelector('#heard').textContent, on: document.querySelector('#mic').classList.contains('on') }));
  const line = `verset ${st.v} · ${st.s} · ${st.h}`;
  if (seen[seen.length - 1] !== line) { seen.push(line); console.log(`[${(i / 2).toFixed(1)} s] ${line}`); }
  if (!st.on && i > 4) break;
}
// Mémoriser : on part de la sourate 2 et on récite Al-Fatiha ; l'application doit s'y placer seule
await page.waitForTimeout(1500);
await page.goto('http://localhost:8766/index.html');
await page.waitForFunction(() => /Modèle prêt/.test(document.querySelector('#status').textContent), null, { timeout: 180000 });
await page.selectOption('#ssel', '1');
await page.click('[data-m=memo]');
const t1 = Date.now();
await page.click('#mic');
let found = null;
for (let i = 0; i < 50 && !found; i++) {
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => ({ s: document.querySelector('#ssel').value, v: document.querySelector('#vnum').textContent, t: document.querySelector('#status').textContent }));
  if (st.s === '0') found = st;
  if (i % 4 === 0) console.log(`[recherche ${((Date.now() - t1) / 1000).toFixed(1)} s] sourate ${+st.s + 1} verset ${st.v} · ${st.t}`);
}
console.log(found ? `Recherche : Al-Fatiha trouvée (verset ${found.v}) en ${((Date.now() - t1) / 1000).toFixed(1)} s` : 'Recherche : passage NON trouvé');
const prog = await page.evaluate(() => { const P = JSON.parse(localStorage.getItem('tartil') || '{}'); return [1, 2, 3].map(v => P[1] && P[1][v] ? P[1][v].best : null); });
console.log('Scores enregistrés Al-Fatiha 1, 2, 3 :', prog);
await browser.close(); server.close();
if (!found) { console.error('ÉCHEC : la recherche du verset n\'a pas trouvé Al-Fatiha.'); process.exit(1); }
if (prog.some(x => x == null || x < 90)) { console.error('ÉCHEC : l\'enchaînement des versets ne suit pas.'); process.exit(1); }
console.log('OK : les trois versets sont suivis et enchaînés automatiquement.');
