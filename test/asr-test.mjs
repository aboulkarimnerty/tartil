// Vérifie le modèle Tilawi et la correction mot par mot sur une vraie récitation (Al-Fatiha 1:2).
import * as ort from 'onnxruntime-node';
import { TextCTCDecoder, judgeAttempt } from '@tilawi/quran-asr';
import fs from 'node:fs';

const raw = process.argv[2];
if (!raw || !fs.existsSync(raw)) { console.log('Pas d\'audio de test, vérification ignorée.'); process.exit(0); }
const buf = fs.readFileSync(raw);
const audio = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const dir = new URL('../www/models/tilawi/', import.meta.url).pathname;
const vocab = JSON.parse(fs.readFileSync(dir + 'vocab.json'));
const verses = JSON.parse(fs.readFileSync(dir + 'verses.json'));

const sess = await ort.InferenceSession.create(dir + 'model.onnx');
console.log('Entrées :', sess.inputNames, '— sorties :', sess.outputNames);
const [n0, n1] = sess.inputNames;
const feeds = { [n0]: new ort.Tensor('float32', audio, [1, audio.length]) };
if (n1) feeds[n1] = new ort.Tensor('int64', BigInt64Array.from([BigInt(audio.length)]), [1]);
const t0 = Date.now();
const out = await sess.run(feeds);
const t = Object.values(out).find(x => x.dims.length === 3);
const [, T, V] = t.dims;
const text = new TextCTCDecoder(vocab, V - 1).decode(t.data, T, V).text;
console.log(`Transcription : ${text} (${Date.now() - t0} ms, ${T}×${V})`);

const heard = text.split(/\s+/).filter(Boolean);
const good = judgeAttempt(verses['1:2'].split(/\s+/), heard);
const bad = judgeAttempt(verses['1:3'].split(/\s+/), heard);
console.log('Contre 1:2 (bon verset) :', Math.round(good.overallPercent), '% ; contre 1:3 (autre verset) :', Math.round(bad.overallPercent), '%');
if (good.overallPercent < 99 || bad.overallPercent > 50) { console.error('ÉCHEC : la correction ne se comporte pas comme prévu.'); process.exit(1); }
console.log('OK : le modèle reconnaît la récitation et la correction fonctionne.');

// Alignement forcé (le même code que l'application) sur la vraie récitation
{
  const html = fs.readFileSync(new URL('../www/index.html', import.meta.url), 'utf8');
  const i = html.indexOf('const forced=(lp,r)=>{'), j = html.indexOf('\n  };', i) + 5;
  const forced = new Function(html.slice(i, j) + '\nreturn forced;')();
  const tokens = JSON.parse(fs.readFileSync(dir + 'tokens.json'));
  const dec = new TextCTCDecoder(vocab, V - 1);
  const lp = { data: t.data, T, V };
  const best = []; for (let f = 0; f < T; f++) { let m = 0; for (let v = 1; v < V; v++) if (t.data[f * V + v] > t.data[f * V + m]) m = v; best.push(m); }
  console.log('Meilleurs jetons par trame :', best.filter(x => x !== V - 1).join(','), ' | blanc =', V - 1, '| min/max logprob :', Math.min(...t.data.slice(0, V)), Math.max(...t.data.slice(0, V)));
  for (const key of ['1:2', '1:3']) {
    const ids = tokens[key], words = dec.tokenIdsToText(ids).split(/\s+/), ends = dec.tokenIdsToWordEnds(ids);
    console.log(`Alignement contre ${key} (${words.join(' ')}) jetons ${ids} fins ${ends} :`, forced(lp, { ids, ends, words }).map(x => x.toFixed(2)).join(' '));
  }
}
