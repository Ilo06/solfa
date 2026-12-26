import { Capacitor } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadNativePiano, playNativeNote } from '../audio/native-piano.ts'
import { saveFile } from './save-file.ts'
import { loadSamples, playNote, type PianoVoice, type Samples } from '../audio/piano.ts'
import { renderWav, scheduleTake } from '../audio/render.ts'
import { SustainTracker } from '../recording/sustain.ts'
import { finishTake, MAX_TAKE_SECONDS, type Take, type TakeEvent } from '../recording/take.ts'
import { DexieTakeRepository } from '../storage/index.ts'
import { midiManager } from './midi.ts'

const repository = new DexieTakeRepository()

interface Audio {
  context: AudioContext
  output: AudioNode
}

let audio: Audio | null = null

function getAudio(): Audio {
  if (!audio) {
    // On Android live notes are native, so replay can afford a bigger buffer.
    const context = new AudioContext({
      latencyHint: Capacitor.isNativePlatform() ? 'playback' : 'interactive',
    })
    // Big sustained chords would otherwise clip.
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    const volume = context.createGain()
    volume.gain.value = 0.3
    volume.connect(limiter).connect(context.destination)
    audio = { context, output: volume }
  }
  return audio
}

/** Silence before playback, so the first tiles can be seen falling. */
const COUNT_IN = 2

const OFFSET_KEY = 'solfa.tileOffsetMs'

/** Browser storage can be unavailable; the offset then starts at zero. */
function loadOffset(): number {
  try {
    return Number(localStorage.getItem(OFFSET_KEY)) || 0
  } catch {
    return 0
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useRecorder() {
  const [samples, setSamples] = useState<Samples | null>(null)
  const [soundOn, setSoundOn] = useState(false)
  const [monitor, setMonitor] = useState(true)
  const [takes, setTakes] = useState<Take[]>([])
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [playingId, setPlayingId] = useState<number | null>(null)
  /** `done` is null when the browser cannot report progress. */
  const [downloading, setDownloading] = useState<{ id: number; done: number | null } | null>(null)
  const [tileOffset, setTileOffset] = useState(loadOffset)
  const offset = useRef(tileOffset)
  const [error, setError] = useState<string | null>(null)

  const current = useRef<{ startedAt: number; createdAt: number; events: TakeEvent[] } | null>(null)
  const playback = useRef<{ voices: PianoVoice[]; timer: number; take: Take; from: number } | null>(null)

  const refresh = useCallback(() => repository.takes().then(setTakes, (e) => setError(message(e))), [])

  useEffect(() => {
    void refresh()
    const { context } = getAudio()
    loadSamples(context).then(setSamples, (e) => setError(message(e)))

    // Browsers keep audio muted until a click or key press; a MIDI key does not count.
    const sync = () => setSoundOn(context.state === 'running')
    const unlock = () => void context.resume().then(sync)
    context.addEventListener('statechange', sync)
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    unlock()
    return () => {
      context.removeEventListener('statechange', sync)
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [refresh])

  // Hear the piano while playing.
  useEffect(() => {
    if (!samples || !monitor) return
    const { context, output } = getAudio()
    const tracker = new SustainTracker<PianoVoice>()
    const sounding = new Set<PianoVoice>()
    const damp = (voices: PianoVoice[]) =>
      voices.forEach((v) => {
        v.release()
        sounding.delete(v)
      })
    tracker.pedal(midiManager.isSustainDown())
    // Android: Web Audio in the WebView lags, so live notes are played natively.
    const native = Capacitor.isNativePlatform()
    if (native) loadNativePiano().catch((e) => setError(message(e)))

    const offNote = midiManager.onNote((e) => {
      if (!native && context.state !== 'running') return
      if (e.type === 'noteOff') return damp(tracker.noteOff(e.midiNote))
      const voice = native
        ? playNativeNote(e.midiNote, e.velocity)
        : playNote(context, output, samples, e.midiNote, e.velocity)
      sounding.add(voice)
      damp(tracker.noteOn(e.midiNote, voice))
    })
    const offPedal = midiManager.onPedal((e) => damp(tracker.pedal(e.down)))
    // Unplugged keyboard: nothing will ever release the held notes.
    const offState = midiManager.subscribe(() => {
      if (!midiManager.getState().devices.some((d) => d.connected)) damp(tracker.releaseAll())
    })
    return () => {
      offNote()
      offPedal()
      offState()
      damp([...sounding])
    }
  }, [samples, monitor])

  const stopPlayback = useCallback(() => {
    if (!playback.current) return
    window.clearTimeout(playback.current.timer)
    playback.current.voices.forEach((v) => v.stop())
    playback.current = null
    setPlayingId(null)
  }, [])

  const stop = useCallback(async () => {
    const session = current.current
    if (!session) return
    current.current = null
    setRecording(false)
    const take = finishTake(session.events, (performance.now() - session.startedAt) / 1000, session.createdAt)
    if (!take) {
      setError('No notes were played, so nothing was saved.')
      return
    }
    try {
      await repository.addTake(take)
      await refresh()
    } catch (e) {
      setError(message(e))
    }
  }, [refresh])

  const record = useCallback(() => {
    stopPlayback()
    setError(null)
    setElapsed(0)
    const startedAt = performance.now()
    current.current = {
      startedAt,
      createdAt: Date.now(),
      // The pedal may already be down when recording starts.
      events: midiManager.isSustainDown() ? [{ type: 'pedal', t: 0, down: true }] : [],
    }
    setRecording(true)
  }, [stopPlayback])

  useEffect(() => {
    if (!recording) return
    const at = (timestamp: number) => Math.max(0, (timestamp - current.current!.startedAt) / 1000)
    const offNote = midiManager.onNote((e) => {
      current.current?.events.push(
        e.type === 'noteOn'
          ? { type: 'on', t: at(e.timestamp), midi: e.midiNote, velocity: e.velocity }
          : { type: 'off', t: at(e.timestamp), midi: e.midiNote },
      )
    })
    const offPedal = midiManager.onPedal((e) => current.current?.events.push({ type: 'pedal', t: at(e.timestamp), down: e.down }))
    const timer = window.setInterval(() => {
      const seconds = (performance.now() - current.current!.startedAt) / 1000
      setElapsed(seconds)
      if (seconds >= MAX_TAKE_SECONDS) void stop()
    }, 200)
    return () => {
      offNote()
      offPedal()
      window.clearInterval(timer)
    }
  }, [recording, stop])

  // Leaving the screen keeps the take.
  useEffect(
    () => () => {
      void stop()
      stopPlayback()
    },
    [stop, stopPlayback],
  )

  const play = useCallback(
    async (take: Take) => {
      if (!samples) return
      stopPlayback()
      const { context, output } = getAudio()
      await context.resume()
      const voices = scheduleTake(context, output, samples, take, context.currentTime + COUNT_IN)
      const from = context.currentTime + COUNT_IN
      const timer = window.setTimeout(stopPlayback, (COUNT_IN + take.duration + 3) * 1000)
      playback.current = { voices, timer, take, from }
      setPlayingId(take.id)
    },
    [samples, stopPlayback],
  )

  const download = useCallback(
    async (take: Take) => {
      if (!samples) return
      setError(null)
      setDownloading({ id: take.id, done: null })
      try {
        const wav = await renderWav(take, samples, (done) => setDownloading({ id: take.id, done }))
        setDownloading({ id: take.id, done: 1 })
        await saveFile(wav, `solfa-${new Date(take.createdAt).toISOString().slice(0, 19).replace(/:/g, '-')}.wav`)
      } catch (e) {
        setError(message(e))
      } finally {
        setDownloading(null)
      }
    },
    [samples],
  )

  const remove = useCallback(
    async (id: number) => {
      if (id === playingId) stopPlayback()
      await repository.deleteTake(id)
      await refresh()
    },
    [playingId, refresh, stopPlayback],
  )

  /** Positive shows the tiles earlier, negative later. */
  const changeTileOffset = useCallback((ms: number) => {
    offset.current = ms
    setTileOffset(ms)
    try {
      localStorage.setItem(OFFSET_KEY, String(ms))
    } catch {
      // Not saved; it still applies until the page is closed.
    }
  }, [])

  const getFrame = useCallback(() => {
    const session = current.current
    if (session) return { events: session.events, now: (performance.now() - session.startedAt) / 1000, live: true }
    const playing = playback.current
    if (playing) return { events: playing.take.events, now: getAudio().context.currentTime - playing.from + offset.current / 1000, live: false }
    return null
  }, [])

  return {
    getFrame,
    tileOffset,
    changeTileOffset,
    downloading,
    ready: samples !== null,
    soundOn,
    monitor,
    setMonitor,
    takes,
    recording,
    elapsed,
    playingId,
    error,
    record,
    stop,
    play,
    stopPlayback,
    download,
    remove,
  }
}
