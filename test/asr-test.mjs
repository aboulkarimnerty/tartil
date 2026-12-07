// Vérifie que le modèle converti transcrit bien une vraie récitation (Al-Fatiha 1:2).
import { pipeline, env } from '@huggingface/transformers';
import fs from 'node:fs';

env.allowRemoteModels = false;
env.localModelPath = new URL('../www/models/', import.meta.url).pathname;

const raw = process.argv[2];
if (!raw || !fs.existsSync(raw)) { console.log('Pas d\'audio de test, vérification ignorée.'); process.exit(0); }
const buf = fs.readFileSync(raw);
const audio = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);

const asr = await pipeline('automatic-speech-recognition', 'tarteel', { dtype: 'q8' });
const t0 = Date.now();
const out = await asr(audio, { language: 'arabic', task: 'transcribe' });
console.log('Transcription :', out.text, `(${Date.now() - t0} ms)`);
const bare = out.text.replace(/[ً-ٰٟ]/g, '');
if (!/الحمد/.test(bare) || !/العالمين/.test(bare)) { console.error('La transcription ne correspond pas au verset attendu.'); process.exit(1); }
console.log('OK : le modèle reconnaît la récitation.');
