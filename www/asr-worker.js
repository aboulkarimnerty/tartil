// Tâche séparée : le modèle Tilawi tourne ici pour ne jamais bloquer le micro ni l'écran.
importScripts('lib/ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('lib/', self.location.href).href;
ort.env.wasm.numThreads = 1;   // ajusté au chargement : plusieurs cœurs si la page est isolée (COOP/COEP)
let sess = null;
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, m.threads || 1) : 1;
      const r = await fetch('models/tilawi/model.onnx');
      const total = +r.headers.get('Content-Length') || 88e6;
      const rd = r.body.getReader(); const parts = []; let got = 0, last = -1;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length;
        const pc = Math.min(99, Math.round(got / total * 100)); if (pc !== last) { last = pc; self.postMessage({ type: 'progress', pc }); } }
      const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
      sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
      self.postMessage({ type: 'ready', threads: ort.env.wasm.numThreads });
    } else if (m.type === 'run') {
      const a = m.audio, [n0, n1] = sess.inputNames, feeds = {};
      feeds[n0] = new ort.Tensor('float32', a, [1, a.length]);
      if (n1) feeds[n1] = new ort.Tensor('int64', BigInt64Array.from([BigInt(a.length)]), [1]);
      const t0 = performance.now();
      const out = await sess.run(feeds); const t = Object.values(out).find(x => x.dims.length === 3);
      const data = new Float32Array(t.data);
      self.postMessage({ type: 'out', id: m.id, data, dims: t.dims.map(Number), ms: Math.round(performance.now() - t0) }, [data.buffer]);
    }
  } catch (err) { self.postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) }); }
};
