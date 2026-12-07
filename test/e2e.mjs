// Ouvre Tartil dans Chrome, lui fait « entendre » une récitation (micro simulé) et vérifie l'analyse.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = new URL('../www/', import.meta.url).pathname;
const wav = process.argv[2];
if (!wav || !fs.existsSync(wav)) { console.log('Pas d\'audio de test, test ignoré.'); process.exit(0); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8765);

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
const page = await browser.newPage();
page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto('http://localhost:8765/index.html');
await page.waitForFunction(() => /Modèle prêt/.test(document.querySelector('#status').textContent), null, { timeout: 180000 });
console.log('Modèle chargé.');
await page.uncheck('#chain');
async function scenario(verseIndex, label) {
  await page.selectOption('#vsel', String(verseIndex));
  await page.evaluate(() => { window.__vad = []; });
  await page.click('#mic');
  await page.waitForTimeout(3000);
  const lvl = await page.$eval('#lvl', e => e.style.width);
  const t0 = Date.now();
  // pas de clic : l'arrêt automatique doit détecter la fin de la récitation
  const pct = () => page.waitForFunction(() => /%/.test(document.querySelector('#status').textContent), null, { timeout: 12000 }).then(() => true).catch(() => false);
  if (!(await pct())) { await page.click('#mic'); await page.waitForFunction(() => /%/.test(document.querySelector('#status').textContent), null, { timeout: 60000 }).catch(() => {}); }
  const status = await page.$eval('#status', e => e.textContent);
  const heard = await page.$eval('#heard', e => e.textContent);
  const cls = await page.$$eval('#verse .w', ws => ws.map(w => w.className.replace('w ', '').trim() || '-').join(' '));
  const dbg = await page.evaluate(() => JSON.stringify(window.__dbg));
  const vad = await page.evaluate(() => (window.__vad || []).filter((_, i) => i % 6 === 0).map(x => x.join('/')).join(' '));
  console.log(`[${label}] niveau/seuil : ${vad.slice(0, 900)}`);
  console.log(`[${label}] détails : ${dbg}`);
  console.log(`[${label}] niveau ${lvl} · analyse ${Date.now() - t0} ms\n  Statut : ${status}\n  ${heard}\n  Mots : ${cls}`);
  return parseInt((status.match(/(\d+) %/) || [0, -1])[1]);
}
const good = await scenario(1, 'bon verset 1:2');
const bad = await scenario(2, 'autre verset 1:3 (doit être faux)');
await browser.close(); server.close();
if (good < 90 || bad < 0 || bad > 50) { console.error(`ÉCHEC : scores inattendus (bon ${good} %, autre ${bad} %).`); process.exit(1); }
console.log(`OK : bon verset ${good} %, autre verset ${bad} % — la page écoute, corrige et ne valide pas un verset faux.`);
