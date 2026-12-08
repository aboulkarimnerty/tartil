// Fabrique les enregistrements de test (scénarios réalistes) + le moment exact de chaque mot.
// Utilise le modèle Tilawi (onnxruntime-node) pour situer les mots, et ffmpeg pour monter l'audio.
import * as ort from 'onnxruntime-node';
import { normalizeArabic } from '@tilawi/quran-asr';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const dir = new URL('../www/models/tilawi/', import.meta.url).pathname;
const vocab = JSON.parse(fs.readFileSync(dir + 'vocab.json'));
const sess = await ort.InferenceSession.create(dir + 'model.onnx');
const A = process.argv[2] || 'audio', OUT = process.argv[3] || 'bench';
fs.mkdirSync(OUT, { recursive: true });
const R = { A: 'Alafasy', H: 'Husary', M: 'Minshawy' };
const f32 = (file, rate) => { const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const clipFile = (r, s, a) => `${A}/${R[r]}_${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;

async function words(a16) {           // mots + instant de début (s)
  const feeds = { [sess.inputNames[0]]: new ort.Tensor('float32', a16, [1, a16.length]) };
  if (sess.inputNames[1]) feeds[sess.inputNames[1]] = new ort.Tensor('int64', BigInt64Array.from([BigInt(a16.length)]), [1]);
  const out = await sess.run(feeds); const t = Object.values(out).find(x => x.dims.length === 3);
  const [, T, V] = t.dims.map(Number), B = V - 1, d = t.data, res = []; let prev = -1, cur = null;
  for (let f = 0; f < T; f++) { let m = 0; for (let v = 1; v < V; v++) if (d[f * V + v] > d[f * V + m]) m = v;
    if (m !== prev && m !== B) { const p = vocab[m] || ''; if (p && p !== '<unk>') { if (p.startsWith('▁') || !cur) { cur = { p: p.slice(p.startsWith('▁') ? 1 : 0), f }; res.push(cur); } else cur.p += p; } } prev = m; }
  const dur = a16.length / 16000;
  return res.map(o => ({ w: normalizeArabic(o.p), t: o.f / T * dur })).filter(o => o.w);
}

// scénarios : [récitateur, sourate, verset, options]
const SC = [
  { id: 'fatiha-alafasy', titre: 'Al-Fatiha 1→7 (Alafasy), à la suite', start: [1, 1], clips: [1, 2, 3, 4, 5, 6, 7].map(a => ['A', 1, a]) },
  { id: 'fatiha-husary', titre: 'Al-Fatiha 1→7 (Husary, lent)', start: [1, 1], clips: [1, 2, 3, 4, 5, 6, 7].map(a => ['H', 1, a]) },
  { id: 'baqara-basmala', titre: 'Basmala puis Al-Baqara 1→5 (Minshawi, versets longs)', start: [2, 1], clips: [['A', 1, 1, { basmala: true }], ...[1, 2, 3, 4, 5].map(a => ['M', 2, a])] },
  { id: 'mot-oublie', titre: 'Al-Fatiha 2 avec « رب » supprimé', start: [1, 2], clips: [['A', 1, 2, { cut: 2 }], ['A', 1, 3]] },
  { id: 'verset-saute', titre: 'Al-Fatiha 1, 2, puis 4, 5 (verset 3 sauté)', start: [1, 1], clips: [['A', 1, 1], ['A', 1, 2], ['A', 1, 4], ['A', 1, 5]] },
  { id: 'bruit', titre: 'Al-Fatiha 1→4 avec bruit de fond', start: [1, 1], noise: 0.035, clips: [1, 2, 3, 4].map(a => ['A', 1, a]) },
  { id: 'retour', titre: 'Al-Fatiha 2 puis répétition du verset 2, puis 3', start: [1, 2], clips: [['A', 1, 2], ['A', 1, 2], ['A', 1, 3]] },
  { id: 'recherche', titre: 'Mémoriser : départ sur 1:1, récitation de Baqara 2→5', start: [1, 1], mode: 'memo', clips: [2, 3, 4, 5].map(a => ['A', 2, a]) },
];

const meta = [];
for (const sc of SC) {
  const parts = [], wordsAt = []; let t = 1.2;  // 1,2 s de silence au début
  for (const [r, s, a, opt = {}] of sc.clips) {
    const f = clipFile(r, s, a); if (!fs.existsSync(f)) { console.log('manque', f); continue; }
    let a48 = f32(f, 48000); const a16 = f32(f, 16000); let ws = await words(a16);
    if (opt.cut != null && ws[opt.cut + 1]) {  // on enlève le mot n° cut
      const s0 = Math.round((ws[opt.cut].t - 0.04) * 48000), s1 = Math.round((ws[opt.cut + 1].t - 0.04) * 48000);
      const cut = new Float32Array(a48.length - (s1 - s0)); cut.set(a48.subarray(0, s0)); cut.set(a48.subarray(s1), s0); a48 = cut;
      const dt = (s1 - s0) / 48000; console.log(`${sc.id} : mot coupé « ${ws[opt.cut].w} » (${dt.toFixed(2)} s)`);
      ws = ws.filter((_, i) => i !== opt.cut).map((o, i) => i >= opt.cut ? { ...o, t: o.t - dt } : o);
    }
    console.log(`  ${sc.id} · ${r} ${s}:${a} → ${ws.map(o => o.w).join(' ')}`);
    parts.push(a48);
    wordsAt.push({ key: opt.basmala ? 'basmala' : `${s}:${a}`, start: t, dur: a48.length / 48000, words: ws.map(o => ({ w: o.w, t: +(t + o.t).toFixed(2) })) });
    t += a48.length / 48000 + 0.8;               // 0,8 s de pause entre les versets
  }
  const total = Math.ceil((t + 3) * 48000), mix = new Float32Array(total); let p = Math.round(1.2 * 48000);
  for (const a of parts) { mix.set(a, p); p += a.length + Math.round(0.8 * 48000); }
  if (sc.noise) { let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < total; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; mix[i] += sc.noise * (b0 + b1 + b2 + w * 0.1848) / 3; } }
  const raw = `${OUT}/${sc.id}.f32`; fs.writeFileSync(raw, Buffer.from(mix.buffer));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', raw, `${OUT}/${sc.id}.wav`]); fs.unlinkSync(raw);
  meta.push({ ...sc, duree: +(total / 48000).toFixed(1), segments: wordsAt });
  console.log(`${sc.id} : ${(total / 48000).toFixed(1)} s, ${wordsAt.length} segments`);
}
fs.writeFileSync(`${OUT}/scenarios.json`, JSON.stringify(meta, null, 1));
