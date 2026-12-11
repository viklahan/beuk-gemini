/* BEUK:dictlocal — Dedicated Module Worker running Whisper Base (quantized q8) strictly on-device.
   CSP & privacy invariants enforced here:
   - env.allowRemoteModels = false (never contacts huggingface.co or any remote host)
   - env.useWasmCache = false (prevents blob: URL creation for .mjs loader under script-src 'self')
   - env.backends.onnx.wasm.numThreads = 1 & proxy = false (no SharedArrayBuffer / COOP+COEP, no nested workers)
   - env.backends.onnx.wasm.wasmPaths points strictly to same-origin /dictation-model/ort/
   - env.fetch wrapped with assertSameOriginUrl as defense in depth */

import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { assertSameOriginUrl, DICTATION_CACHE_KEY, DICTATION_MANIFEST } from './modelCache';
import { isSafariBelow26WithoutWebGpu } from './device';

export type WorkerRequest =
  | { type: 'warmup'; id: number }
  | { type: 'transcribe'; id: number; gen: number; audio: Float32Array; language: string }
  | { type: 'dispose'; id: number };

export type WorkerResponse =
  | { type: 'ready'; id: number; device: 'webgpu' | 'wasm' }
  | { type: 'result'; id: number; gen: number; text: string; elapsedMs: number }
  | { type: 'error'; id: number; gen?: number; code: 'network' | 'language-not-supported' | 'internal'; message: string };

let asrPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let activeDevice: 'webgpu' | 'wasm' = 'wasm';
let configured = false;

function configureTransformersEnv(): void {
  if (configured) return;
  configured = true;

  const origin = self.location.origin;
  const suffix = isSafariBelow26WithoutWebGpu() ? '' : '.asyncify';

  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = DICTATION_MANIFEST.basePath;
  env.useBrowserCache = true;
  env.cacheKey = DICTATION_CACHE_KEY;
  env.useWasmCache = false; // CRITICAL: avoids blob: URL script import blocked by CSP
  env.experimental_useCrossOriginStorage = false;

  const wasm = env.backends.onnx.wasm;
  if (wasm) {
    wasm.numThreads = 1;
    wasm.proxy = false;
    wasm.wasmPaths = {
      mjs: `${DICTATION_MANIFEST.basePath}ort/ort-wasm-simd-threaded${suffix}.mjs`,
      wasm: `${DICTATION_MANIFEST.basePath}ort/ort-wasm-simd-threaded${suffix}.wasm`,
    };
  }

  const nativeFetch = globalThis.fetch.bind(globalThis);
  env.fetch = (input: string | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input.toString();
    assertSameOriginUrl(urlStr, origin);
    return nativeFetch(input, { ...init, credentials: 'same-origin' });
  };
}

/** Strip Whisper silence/blank pseudo-tokens that occasionally appear on breath or background hum. */
export function cleanWhisperTranscript(raw: string): string {
  const s = raw
    .replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|APPLAUSE|LAUGHTER|NOISE|INAUDIBLE)\]/gi, ' ')
    .replace(/\((?:silence|blank audio|music|applause|laughter|inaudible|background noise)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

async function getPipeline(): Promise<AutomaticSpeechRecognitionPipeline> {
  configureTransformersEnv();
  if (!asrPromise) {
    asrPromise = (async () => {
      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && !!(navigator as Navigator & { gpu?: unknown }).gpu;
      if (hasWebGpu) {
        try {
          const p = await pipeline('automatic-speech-recognition', DICTATION_MANIFEST.modelId, {
            device: 'webgpu',
            dtype: 'q8',
            local_files_only: true,
          });
          activeDevice = 'webgpu';
          return p;
        } catch {
          // Fall back cleanly to single-threaded CPU WASM if WebGPU cannot run q8 Whisper
        }
      }
      const p = await pipeline('automatic-speech-recognition', DICTATION_MANIFEST.modelId, {
        device: 'wasm',
        dtype: 'q8',
        local_files_only: true,
      });
      activeDevice = 'wasm';
      return p;
    })().catch((err) => {
      asrPromise = null;
      throw err;
    });
  }
  return asrPromise;
}

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (msg: WorkerResponse) => void;
};

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'dispose') {
    if (asrPromise) {
      const p = await asrPromise.catch(() => null);
      await p?.dispose?.().catch(() => undefined);
      asrPromise = null;
    }
    ctx.postMessage({ type: 'ready', id: msg.id, device: activeDevice });
    return;
  }

  if (msg.type === 'warmup') {
    try {
      await getPipeline();
      ctx.postMessage({ type: 'ready', id: msg.id, device: activeDevice });
    } catch (err) {
      ctx.postMessage({
        type: 'error',
        id: msg.id,
        code: 'network',
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    const t0 = performance.now();
    try {
      const asr = await getPipeline();
      const out = await asr(msg.audio, {
        language: msg.language,
        task: 'transcribe',
        return_timestamps: false,
      });
      const rawText = Array.isArray(out) ? out.map((x) => x.text ?? '').join(' ') : (out?.text ?? '');
      const text = cleanWhisperTranscript(rawText);
      const elapsedMs = Math.round(performance.now() - t0);
      ctx.postMessage({ type: 'result', id: msg.id, gen: msg.gen, text, elapsedMs });
    } catch (err) {
      ctx.postMessage({
        type: 'error',
        id: msg.id,
        gen: msg.gen,
        code: 'network',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
};
