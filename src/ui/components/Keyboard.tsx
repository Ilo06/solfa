import { describeNote, isBlackKey } from '../../midi/index.ts'

interface KeyboardProps {
  /** MIDI numbers currently held. */
  active: ReadonlySet<number>
  /** Lowest key shown (default A0, MIDI 21). */
  low?: number
  /** Highest key shown (default C8, MIDI 108). */
  high?: number
}

/** Piano keyboard visualization. Keys scale to the container width. */
export function Keyboard({ active, low = 21, high = 108 }: KeyboardProps) {
  const whites: number[] = []
  const blacks: { midi: number; whitesBefore: number }[] = []

  for (let midi = low; midi <= high; midi++) {
    if (isBlackKey(midi)) blacks.push({ midi, whitesBefore: whites.length })
    else whites.push(midi)
  }

  const whiteWidth = 100 / whites.length
  const blackWidth = whiteWidth * 0.62

  return (
    <div
      className="relative h-36 w-full select-none overflow-hidden rounded-md border border-zinc-700 bg-zinc-800"
      role="img"
      aria-label="Piano keyboard"
    >
      <div className="flex h-full">
        {whites.map((midi) => {
          const isActive = active.has(midi)
          const isC = midi % 12 === 0
          return (
            <div
              key={midi}
              className={`flex h-full flex-1 items-end justify-center border-r border-zinc-300 pb-1 text-[9px] last:border-r-0 ${
                isActive ? 'bg-emerald-400 text-emerald-950' : 'bg-zinc-100 text-zinc-500'
              }`}
            >
              {isC ? describeNote(midi).sharpName : ''}
            </div>
          )
        })}
      </div>
      {blacks.map(({ midi, whitesBefore }) => (
        <div
          key={midi}
          className={`absolute top-0 h-[62%] rounded-b-sm border border-zinc-950 ${
            active.has(midi) ? 'bg-emerald-500' : 'bg-zinc-900'
          }`}
          style={{
            left: `${whitesBefore * whiteWidth - blackWidth / 2}%`,
            width: `${blackWidth}%`,
          }}
        />
      ))}
    </div>
  )
}
