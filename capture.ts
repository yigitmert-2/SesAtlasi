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

export async function recordSample(
  signal: AbortSignal,
  onStart: () => void,
  devices = navigator.mediaDevices,
  Recorder = globalThis.MediaRecorder,
  duration = 6000,
): Promise<Blob> {
  if (!devices?.getUserMedia || !Recorder)
    throw Error('Bu tarayıcıda mikrofon kullanılamıyor. Dosyadan tanımayı dene.')
  signal.throwIfAborted()
  const stream = await devices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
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
        onStart()
        timer = setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop()
          timer = setTimeout(fail, 2500)
        }, duration)
      } catch {
        fail()
      }
    })
    if (!parts.length) throw Error('Kullanılabilir ses alınamadı. Yeniden dene.')
    return new Blob(parts, { type: recorder.mimeType })
  } finally {
    stream.getTracks().forEach((t) => t.stop())
  }
}
