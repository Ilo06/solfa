import { BrowserRouter, NavLink, Route, Routes } from 'react-router'
import { DebugScreen } from './ui/screens/DebugScreen.tsx'
import { NotationDemoScreen } from './ui/screens/NotationDemoScreen.tsx'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded px-3 py-1 text-sm ${isActive ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`

function App() {
  return (
    <BrowserRouter>
      <nav className="flex gap-1 border-b border-zinc-800 px-4 py-2">
        <NavLink to="/" end className={linkClass}>
          Notation
        </NavLink>
        <NavLink to="/debug" className={linkClass}>
          Debug MIDI
        </NavLink>
      </nav>
      <Routes>
        <Route path="/" element={<NotationDemoScreen />} />
        <Route path="/debug" element={<DebugScreen />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App