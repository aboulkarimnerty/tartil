// Vitesse du vrai modèle dans Chrome selon le nombre de cœurs (1, 2, 4), page isolée comme dans l'application.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright';
const root = new URL('../www/', import.meta.url).pathname;
const page = `<!DOCTYPE html><script type=module>
const code="importScripts('/lib/ort.wasm.min.js');ort.env.wasm.wasmPaths=self.location.origin+'/lib/';onmessage=async e=>{const{th,sec}=e.data;ort.env.wasm.numThreads=th;const s=await ort.InferenceSession.create('/models/tilawi/model.onnx');const a=new Float32Array(16000*sec).map(()=>Math.random()*0.1-0.05);const r=[];for(let i=0;i<4;i++){const f={[s.inputNames[0]]:new ort.Tensor('float32',a,[1,a.length])};if(s.inputNames[1])f[s.inputNames[1]]=new ort.Tensor('int64',BigInt64Array.from([BigInt(a.length)]),[1]);const t=performance.now();await s.run(f);r.push(Math.round(performance.now()-t))}postMessage(r)}";
const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
window.go=(th,sec)=>new Promise(r=>{const w=new Worker(url);w.onmessage=e=>{w.terminate();r(e.data)};w.postMessage({th,sec})});window.iso=crossOriginIsolated;
</script>`;
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const h = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };
  if (u === '/') { r.writeHead(200, { ...h, 'Content-Type': 'text/html' }); return r.end(page); }
  const f = path.join(root, u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { ...h, 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8795);
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage(); await p.goto('http://localhost:8795/');
await p.waitForFunction(() => window.go); console.log('page isolée (plusieurs cœurs possibles) :', await p.evaluate(() => window.iso));
const rows = [];
for (const th of [1, 2, 4]) for (const sec of [2.5, 8]) { const ms = await p.evaluate(([th, sec]) => go(th, sec), [th, sec]); const m = [...ms].sort((a, b) => a - b)[1]; rows.push(`| ${th} | ${sec} s | ${m} ms |`); console.log(`cœurs ${th}, ${sec} s d'audio : ${ms.join(' / ')} ms`); }
await b.close(); srv.close();
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Vitesse du modèle (machine GitHub, 4 cœurs)\n| cœurs | audio | temps |\n|---|---|---|\n${rows.join('\n')}\n\n`);
