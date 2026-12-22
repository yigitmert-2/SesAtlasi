export function captureError(e: unknown) {
  const name = e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Mikrofon izni verilmedi. Dosya seçebilir veya metinle arayabilirsin.'
  if (name === 'NotFoundError') return 'Mikrofon bulunamadı. Bir ses dosyası seçebilirsin.'
  if (name === 'NotReadableError')
    return 'Mikrofon şu anda kullanılamıyor. Diğer ses uygulamalarını kontrol et.'
  if (name === 'EncodingError') return 'Ses çözülemedi. WAV veya MP3 dosyasıyla yeniden dene.'
  return e instanceof Error ? e.message : 'Ses alınamadı. Yeniden dene.'
}

export const captureMs = 6000
export type Meter = { seconds: number; level: number | null; quiet: boolean }

export function inputLevel(samples: Float32Array) {
  const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
  // Display -60 to 0 dBFS. This is relative to digital full scale, not room loudness.
  return Math.max(0, Math.min(100, Math.round(100 + (100 / 3) * Math.log10(rms))))
}

export function monitorInput(stream: MediaStream, update: (meter: Meter) => void) {
  const start = performance.now()
  let ctx: AudioContext | undefined
  let analyser: AnalyserNode | undefined
  const samples = new Float32Array(2048)
  try {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser()
    analyser.fftSize = samples.length
    ctx.createMediaStreamSource(stream).connect(analyser)
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  } catch {
    // Recording and the countdown still work without an analyser.
    analyser = undefined
  }
  let lowSince: number | undefined
  const tick = () => {
    const now = performance.now()
    let level = null
    if (analyser && ctx?.state === 'running') {
      analyser.getFloatTimeDomainData(samples)
      level = inputLevel(samples)
    }
    if (level !== null && level < 15) lowSince ??= now
    else lowSince = undefined
    update({
      seconds: Math.max(0, Math.ceil((captureMs - (now - start)) / 1000)),
      level,
      quiet: lowSince !== undefined && now - lowSince >= 1200,
    })
  }
  tick()
  const timer = setInterval(tick, 100)
  return () => {
    clearInterval(timer)
    void ctx?.close().catch(() => {})
  }
}

export async function recordSample(
  signal: AbortSignal,
  onStart: (stream: MediaStream) => void | (() => void),
  devices = navigator.mediaDevices,
  Recorder = globalThis.MediaRecorder,
  duration = captureMs,
): Promise<Blob> {
  if (!devices?.getUserMedia || !Recorder)
    throw Error('Bu tarayıcıda mikrofon kullanılamıyor. Dosyadan tanımayı dene.')
  signal.throwIfAborted()
  const stream = await devices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
  let stopMeter: () => void = () => {}
  try {
    signal.throwIfAborted()
    const recorder = new Recorder(stream)
    const parts: Blob[] = []
    await new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>
      const cleanup = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        recorder.ondataavailable = null
        recorder.onerror = null
        recorder.onstop = null
      }
      const fail = () => {
        cleanup()
        reject(Error('Mikrofon kaydı tamamlanamadı. Yeniden dene.'))
      }
      const cancel = () => {
        cleanup()
        reject(signal.reason)
        if (recorder.state !== 'inactive') recorder.stop()
      }
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      recorder.onstop = () => {
        cleanup()
        resolve()
      }
      recorder.onerror = fail
      signal.addEventListener('abort', cancel, { once: true })
      try {
        recorder.start()
        timer = setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop()
          timer = setTimeout(fail, 2500)
        }, duration)
        const cleanupMeter = onStart(stream)
        if (cleanupMeter) stopMeter = cleanupMeter
      } catch {
        fail()
      }
    })
    if (!parts.length) throw Error('Kullanılabilir ses alınamadı. Yeniden dene.')
    return new Blob(parts, { type: recorder.mimeType })
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    stopMeter()
  }
}
