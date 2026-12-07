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
await page.selectOption('#vsel', '1'); // Al-Fatiha, verset 2
await page.uncheck('#chain');
await page.click('#mic');
await page.waitForTimeout(9000);
const lvl = await page.$eval('#lvl', e => e.style.width);
console.log('Niveau sonore vu par la page :', lvl);
await page.click('#mic'); // fin de la récitation
await page.waitForFunction(() => /%/.test(document.querySelector('#status').textContent), null, { timeout: 120000 }).catch(() => {});
const status = await page.$eval('#status', e => e.textContent);
const heard = await page.$eval('#heard', e => e.textContent);
console.log('Statut :', status);
console.log(heard);
await browser.close(); server.close();
if (!/[؀-ۿ]/.test(heard) || !/%/.test(status)) { console.error('ÉCHEC : la page n\'a pas analysé la récitation.'); process.exit(1); }
console.log('OK : la page écoute et analyse la récitation.');
