// Banc de tests : chaque scénario est joué dans Chrome comme un vrai micro, processeur ralenti (téléphone),
// puis on vérifie les verdicts verset par verset et la rapidité de la tête de lecture.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, _android } from 'playwright';

const root = new URL('../www/', import.meta.url).pathname;
const B = process.argv[2] || 'bench', THROTTLE = +(process.env.THROTTLE || 3);
const SC = JSON.parse(fs.readFileSync(`${B}/scenarios.json`));
let current = null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/__test.wav')) { res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }); return fs.createReadStream(`${B}/${current}.wav`).pipe(res); }
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }); fs.createReadStream(f).pipe(res);
}).listen(8770);
// ANDROID=1 : on pilote la vraie application installée dans un téléphone Android émulé (WebView réelle)
const ANDROID = !!process.env.ANDROID, PKG = 'dj.tartil.app';
const browser = ANDROID ? null : await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const device = ANDROID ? (await _android.devices())[0] : null;
if (ANDROID && !device) { console.error('aucun appareil Android'); process.exit(1); }
const fakeMic = b64 => {
  navigator.mediaDevices.getUserMedia = async () => {
    const c = new AudioContext({ sampleRate: 48000 });
    const ab = b64 ? Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)).buffer : await (await fetch('/__test.wav')).arrayBuffer();
    const buf = await c.decodeAudioData(ab);
    const src = c.createBufferSource(); src.buffer = buf; const dest = c.createMediaStreamDestination(); src.connect(dest);
    src.start(); window.__playStart = performance.now(); window.__playDur = buf.duration; return dest.stream;
  };
};

const report = [], fails = [];
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const p90 = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]; };

for (const sc of SC) {
  current = sc.id;
  let ctx = null, page;
  const t0 = Date.now();
  if (ANDROID) {
    await device.shell(`am force-stop ${PKG}`); await new Promise(r => setTimeout(r, 1500));
    await device.shell(`am start -n ${PKG}/.MainActivity`);
    const wv = await device.webView({ pkg: PKG }, { timeout: 120000 }); page = await wv.page();
  } else { ctx = await browser.newContext(); page = await ctx.newPage(); await page.addInitScript(fakeMic, null); }
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  if (THROTTLE > 1) try { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); } catch (e) { console.log('ralentissement impossible : ' + e.message); }
  if (!ANDROID) await page.goto('http://localhost:8770/index.html');
  else await page.evaluate(fakeMic, fs.readFileSync(`${B}/${sc.id}.wav`).toString('base64'));
  await page.waitForFunction(() => /Modèle prêt/.test(document.querySelector('#status').textContent), null, { timeout: 300000 });
  const loadS = (Date.now() - t0) / 1000;
  await page.evaluate(([s, v]) => { window.__events = []; window.__hist = []; }, sc.start);
  await page.selectOption('#ssel', String(sc.start[0] - 1)); await page.selectOption('#vsel', String(sc.start[1] - 1));
  if (sc.mode === 'memo') await page.click('[data-m=memo]');
  await page.click('#mic');
  await page.waitForTimeout(sc.duree * 1000 + 2500);
  if (await page.evaluate(() => document.querySelector('#mic').classList.contains('on'))) await page.click('#mic');   // fin : on arrête
  await page.waitForFunction(() => window.__idle && window.__idle(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  const d = await Promise.race([page.evaluate(() => ({ hist: window.__hist, ev: window.__events, start: window.__playStart, found: window.__found || null, perf: window.__perf || [], threads: window.__threads || [], coi: self.crossOriginIsolated, ua: navigator.userAgent.replace(/.*(Chrome\/[\d.]+).*/, '$1') })), new Promise(r => setTimeout(() => r({ hist: [], ev: [], start: 0, found: null, perf: [], threads: [], hung: true }), 20000))]);
  if (d.hung) errs.push('PAGE BLOQUÉE');
  if (ctx) await ctx.close();

  // --- vérifications ---
  const H = {}; for (const h of d.hist) H[h.key] = h;
  const sc100 = k => H[k] ? H[k].score : null;
  const checks = [];
  const need = (ok, txt) => { checks.push((ok ? '✅ ' : '❌ ') + txt); if (!ok) fails.push(`${sc.id} : ${txt}`); };
  const verses = sc.segments.filter(s => s.key !== 'basmala').map(s => s.key);
  if (sc.id.startsWith('fatiha') || sc.id === 'baqara-basmala') for (const k of verses) need(sc100(k) != null && sc100(k) >= (sc.id === 'baqara-basmala' ? 80 : 85), `${k} : ${sc100(k) ?? 'non suivi'} %`);
  if (sc.id === 'baqara-basmala') need((sc100('2:1') ?? 0) >= 90, `Basmala non comptée comme faute (2:1 = ${sc100('2:1')} %)`);
  if (sc.id === 'mot-oublie') { const st = H['1:2'] && H['1:2'].st || []; need(st[2] === 'miss' || st[2] === 'bad', `« رب » marqué oublié/faux (${st[2] || '—'})`); need(st[0] === 'ok' && st[1] === 'ok' && st[3] === 'ok', `autres mots de 1:2 justes (${st.join(',')})`); need((sc100('1:3') ?? 0) >= 85, `1:3 suivi ensuite (${sc100('1:3')} %)`); }
  if (sc.id === 'verset-saute') { need(H['1:3'] && H['1:3'].skipped, `1:3 signalé comme sauté (${H['1:3'] ? JSON.stringify({ s: H['1:3'].score, sk: H['1:3'].skipped }) : 'absent'})`); for (const k of ['1:4', '1:5']) need((sc100(k) ?? 0) >= 85, `${k} : ${sc100(k) ?? 'non suivi'} %`); }
  if (sc.id === 'bruit') { const v = verses.map(sc100).filter(x => x != null); const m = v.reduce((a, b) => a + b, 0) / Math.max(1, verses.length); need(m >= 80, `moyenne avec bruit ${m.toFixed(0)} %`); }
  if (sc.id === 'retour') { need((sc100('1:2') ?? 0) >= 85, `répétition non pénalisée (1:2 = ${sc100('1:2')} %)`); need((sc100('1:3') ?? 0) >= 85, `1:3 ensuite (${sc100('1:3')} %)`); }
  if (sc.id === 'recherche') { need(!!d.found && d.found.s === 2 && d.found.v >= 2 && d.found.v <= 5, `passage retrouvé : ${d.found ? `${d.found.s}:${d.found.v} après ${d.found.t.toFixed(1)} s` : 'non'}`); }
  if (ANDROID) need(d.coi === true, `page isolée (plusieurs cœurs possibles) dans la WebView`);
  need(errs.length === 0, `aucune erreur JavaScript${errs.length ? ' : ' + errs[0] : ''}`);

  // --- rapidité de la tête de lecture : délai entre la fin d'un mot et son passage au vert ---
  const lags = [], slow = [];
  for (const seg of sc.segments) {
    const evs = d.ev.filter(e => e.key === seg.key);
    seg.words.forEach((w, i) => {
      const end = (seg.words[i + 1] ? seg.words[i + 1].t : seg.start + seg.dur) * 1000 + d.start;
      const e = evs.find(e => e.head >= i + 1); if (e && d.start) { lags.push((e.t - end) / 1000); slow.push({ k: seg.key, i, w: w.w || '', lag: (e.t - end) / 1000 }); } else slow.push({ k: seg.key, i, w: w.w || '', lag: 99 });
    });
  }
  const pf = lane => { const a = d.perf.filter(x => x.lane === lane); return a.length ? `${lane} ${a.length}× médiane ${med(a.map(x => x.ms))} ms pour ${med(a.map(x => x.sec))} s` : `${lane} —`; };
  const line = `**${sc.titre}** — chargement ${loadS.toFixed(0)} s · tête de lecture : médiane ${med(lags)?.toFixed(2) ?? '—'} s, 90 % < ${p90(lags)?.toFixed(2) ?? '—'} s (${lags.length} mots) · moteur (${d.threads.join('+')} cœurs, ${d.coi ? 'isolé' : 'NON isolé'}, ${d.ua || ''}) : ${pf('head')} ; ${pf('full')}`;
  console.log('\n' + line); checks.forEach(c => console.log('   ' + c));
  console.log('   mots les plus lents : ' + slow.sort((a, b) => b.lag - a.lag).slice(0, 5).map(x => `${x.k}#${x.i + 1} ${x.lag === 99 ? 'jamais' : x.lag.toFixed(1) + ' s'}`).join(' · '));
  for (const h of d.hist) if (h.score < 85 || h.skipped) console.log(`   ⚠ ${h.key} attendu « ${h.ref} » · entendu « ${h.heard} » · mots ${h.st.join(',')}`);
  console.log('   versets : ' + d.hist.map(h => `${h.key}=${h.score}%${h.skipped ? '(sauté)' : ''}`).join(' '));
  report.push(line, ...checks.map(c => '- ' + c), '');
}
if (browser) await browser.close(); if (device) await device.close(); server.close();
const sum = `## Banc de tests Tartil — ${ANDROID ? 'vraie application dans un téléphone Android émulé' : 'Chrome'} (processeur ralenti ×${THROTTLE})\n\n` + report.join('\n') + (fails.length ? `\n### ❌ ${fails.length} échec(s)\n` + fails.map(f => '- ' + f).join('\n') : '\n### ✅ Tous les tests sont réussis');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, sum + '\n');
fs.writeFileSync(`${B}/rapport.md`, sum);
console.log('\n' + (fails.length ? `ÉCHEC : ${fails.length} vérification(s)` : 'OK : banc de tests réussi'));
process.exit(fails.length ? 1 : 0);
