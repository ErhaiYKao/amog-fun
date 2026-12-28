// Runs Maia-3 off the main thread. { id, fens, legal } -> { id, p } or { id, error }. The first question loads the network.
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.bundle.min.mjs";
import { makeMaia } from "./maia.js";
ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, and one move takes ~30 ms anyway
ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
let maia = null;
const load = () => (maia ??= fetch("./vendor/maia3-5m.onnx")
  .then(r => { if (!r.ok) throw Error("the network file answered " + r.status); return r.arrayBuffer(); })
  .then(b => ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ["wasm"] }))
  .then(s => makeMaia(ort, s))
  .catch(e => { maia = null; throw e; }));
onmessage = async ({ data: { id, fens, legal } }) => {
  try { const run = await load(); postMessage({ id, p: fens ? await run(fens, legal) : null }); }
  catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
