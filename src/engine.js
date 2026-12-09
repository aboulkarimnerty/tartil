// Pont entre l'application et le moteur Tilawa (mis en un seul fichier par esbuild : www/lib/engine.js)
import { createTilawa } from '@tilawa/core/web';
import * as ort from 'onnxruntime-web/all';

// Les fichiers sont déjà dans l'application : on ne les recopie pas dans le cache du navigateur.
const noStore = { get: async () => null, put: async () => {}, delete: async () => {}, keys: async () => [] };

window.TartilEngine = {
  ortVersion: ort.env.versions && ort.env.versions.web,
  async load({ tier, reference, onProgress }) {
    const base = new URL('tilawa/v2/', location.href).href;
    const threads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) >> 1)) : 1;
    return createTilawa({ tier, assetBase: base, reference, storage: noStore, wasmPaths: base + 'runtime/ort/', threads, onProgress, recordEvidence: true });   // les sons décodés sont réutilisés par la séance qui juge
  },
};
window.dispatchEvent(new Event('tartil-engine'));
