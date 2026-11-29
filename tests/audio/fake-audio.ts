/**
 * A minimal fake Web Audio context for unit tests in Node: nodes are plain objects with recorded AudioParam
 * automation, buffer sources record their start() arguments, and the clock (`currentTime`) is set by the test.
 * Enough for src/audio's Engine, Chain and TensionSystem; not a signal simulator.
 */

export interface ParamEvent { type: 'set' | 'linear' | 'target' | 'cancel' | 'curve' | 'exp'; value?: number; time: number; tau?: number }

export class FakeParam {
  value: number
  events: ParamEvent[] = []
  constructor(v = 0) { this.value = v }
  setValueAtTime(v: number, t: number): this { this.events.push({ type: 'set', value: v, time: t }); this.value = v; return this }
  linearRampToValueAtTime(v: number, t: number): this { this.events.push({ type: 'linear', value: v, time: t }); return this }
  exponentialRampToValueAtTime(v: number, t: number): this { this.events.push({ type: 'exp', value: v, time: t }); return this }
  setTargetAtTime(v: number, t: number, tau: number): this { this.events.push({ type: 'target', value: v, time: t, tau }); return this }
  setValueCurveAtTime(_c: Float32Array, t: number): this { this.events.push({ type: 'curve', time: t }); return this }
  cancelScheduledValues(t: number): this { this.events.push({ type: 'cancel', time: t }); return this }
  /** the value the automation heads for (last set / ramp / target) */
  get target(): number {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i]!
      if (e.type !== 'cancel' && e.type !== 'curve' && e.value !== undefined) return e.value
    }
    return this.value
  }
}

const PARAMS = new Set([
  'gain', 'frequency', 'Q', 'detune', 'playbackRate', 'positionX', 'positionY', 'positionZ', 'orientationX',
  'orientationY', 'orientationZ', 'threshold', 'knee', 'ratio', 'attack', 'release', 'delayTime', 'pan', 'offset',
])

export class FakeNodeBase {
  kind: string
  outputs: unknown[] = []
  params: Record<string, FakeParam> = {}
  started: { when: number; offset?: number } | null = null
  stopped: number | null = null
  onended: (() => void) | null = null

  constructor(kind: string) {
    this.kind = kind
  }

  connect<T>(n: T): T { this.outputs.push(n); return n }
  disconnect(): void { this.outputs = [] }
  start(when = 0, offset?: number): void { this.started = { when, offset } }
  stop(when = 0): void { this.stopped = when }
  getFloatTimeDomainData(a: Float32Array): void { a.fill(0) }
  getByteTimeDomainData(a: Uint8Array): void { a.fill(128) }
}

/** a fake node: any other property is a plain value (or an AudioParam for the known param names) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FakeNode = FakeNodeBase & { [key: string]: any }

function node(kind: string): FakeNode {
  const n = new FakeNodeBase(kind) as FakeNode
  return new Proxy(n, {
    get(t, k: string | symbol) {
      if (typeof k === 'string' && PARAMS.has(k)) {
        if (!t.params[k]) t.params[k] = new FakeParam(k === 'gain' || k === 'playbackRate' ? 1 : 0)
        return t.params[k]
      }
      return (t as unknown as Record<string | symbol, unknown>)[k]
    },
    set(t, k: string | symbol, v) {
      ;(t as unknown as Record<string | symbol, unknown>)[k] = v
      return true
    },
  })
}

export class FakeBuffer {
  readonly numberOfChannels: number
  readonly length: number
  readonly sampleRate: number
  private data: Float32Array[]
  constructor(ch: number, len: number, sr: number) {
    this.numberOfChannels = ch
    this.length = len
    this.sampleRate = sr
    this.data = Array.from({ length: ch }, () => new Float32Array(len))
  }
  get duration(): number { return this.length / this.sampleRate }
  getChannelData(i: number): Float32Array { return this.data[i]! }
}

export class FakeAudioContext {
  currentTime = 0
  sampleRate = 8000
  state: 'running' | 'suspended' | 'closed' = 'running'
  onstatechange: (() => void) | null = null
  readonly destination = node('destination')
  readonly listener = node('listener')
  /** every node created, in order */
  readonly nodes: FakeNode[] = []
  /** decodeAudioData result duration (s) per call; default 1 */
  static decodeSeconds = 1
  static last: FakeAudioContext | null = null

  constructor() {
    FakeAudioContext.last = this
    for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) {
      ;(this.listener as Record<string, unknown>)[k] = new FakeParam(0)
    }
  }

  private make(kind: string): FakeNode {
    const n = node(kind)
    this.nodes.push(n)
    return n
  }

  createGain() { return this.make('gain') }
  createBiquadFilter() { const n = this.make('biquad'); n.type = 'lowpass'; return n }
  createPanner() { return this.make('panner') }
  createDynamicsCompressor() { return this.make('compressor') }
  createConvolver() { return this.make('convolver') }
  createAnalyser() { const n = this.make('analyser'); n.fftSize = 2048; return n }
  createWaveShaper() { return this.make('shaper') }
  createDelay() { return this.make('delay') }
  createStereoPanner() { return this.make('stereo') }
  createOscillator() { return this.make('osc') }
  createBufferSource() { const n = this.make('source'); n.loop = false; n.buffer = null; return n }
  createBuffer(ch: number, len: number, sr: number) { return new FakeBuffer(ch, len, sr) }
  decodeAudioData(_d: ArrayBuffer, ok?: (b: FakeBuffer) => void): Promise<FakeBuffer> {
    const b = new FakeBuffer(1, Math.max(1, Math.round(FakeAudioContext.decodeSeconds * this.sampleRate)), this.sampleRate)
    ok?.(b)
    return Promise.resolve(b)
  }
  resume() { this.state = 'running'; return Promise.resolve() }
  suspend() { this.state = 'suspended'; return Promise.resolve() }
  close() { this.state = 'closed'; return Promise.resolve() }

  sources(): FakeNode[] { return this.nodes.filter(n => n.kind === 'source') }
}

/** install window / document / fetch stubs so the Engine finds the fake context; returns the fetched URLs and an undo */
export function installFakeAudio(): { urls: string[]; restore: () => void } {
  const g = globalThis as unknown as Record<string, unknown>
  const saved = { window: g.window, document: g.document, fetch: g.fetch }
  const urls: string[] = []
  const noop = () => {}
  g.window = { AudioContext: FakeAudioContext, addEventListener: noop, removeEventListener: noop }
  g.document = { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop }
  g.fetch = async (url: string) => {
    urls.push(String(url))
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) }
  }
  return {
    urls,
    restore: () => {
      g.window = saved.window
      g.document = saved.document
      g.fetch = saved.fetch
    },
  }
}

/** let pending promise callbacks (buffer loads, decodes) run */
export async function flush(n = 6): Promise<void> {
  for (let i = 0; i < n; i++) await new Promise<void>(r => setTimeout(r, 0))
}
