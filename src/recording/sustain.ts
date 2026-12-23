/** From this note up (F#6), a piano has no dampers: the string rings whatever the key and pedal do. */
export const FIRST_UNDAMPED_MIDI = 90

/**
 * Decides when each sounding note is damped, from key and sustain pedal events.
 * Shared by live playing and by playback/export, so both sound the same.
 * Every method returns the voices to damp now.
 */
export class SustainTracker<V> {
  private readonly held = new Map<number, V>()
  private readonly sustained = new Map<number, V>()
  private pedalDown = false

  /** Striking a string that is still sounding replaces the old sound. */
  noteOn(midi: number, voice: V): V[] {
    const old = [this.held.get(midi), this.sustained.get(midi)].filter((v) => v !== undefined)
    this.sustained.delete(midi)
    this.held.set(midi, voice)
    return old
  }

  noteOff(midi: number): V[] {
    const voice = this.held.get(midi)
    if (voice === undefined || midi >= FIRST_UNDAMPED_MIDI) return []
    this.held.delete(midi)
    if (!this.pedalDown) return [voice]
    this.sustained.set(midi, voice)
    return []
  }

  pedal(down: boolean): V[] {
    this.pedalDown = down
    if (down) return []
    const released = [...this.sustained.values()]
    this.sustained.clear()
    return released
  }

  releaseAll(): V[] {
    const all = [...this.held.values(), ...this.sustained.values()]
    this.held.clear()
    this.sustained.clear()
    this.pedalDown = false
    return all
  }
}
