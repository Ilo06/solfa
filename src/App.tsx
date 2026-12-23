import { BrowserRouter, NavLink, Route, Routes } from 'react-router'
import { SettingsScreen } from './ui/screens/SettingsScreen.tsx'
import { RecordScreen } from './ui/screens/RecordScreen.tsx'
import { PracticeScreen } from './ui/screens/PracticeScreen.tsx'
import { StatsScreen } from './ui/screens/StatsScreen.tsx'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-t-sm px-4 py-1 ${isActive ? 'bg-paper text-ink' : 'text-cover-soft hover:text-white'}`

function App() {
  return (
    <BrowserRouter>
      <div className="mx-auto max-w-5xl px-3 pb-12 sm:px-6">
        <header className="chrome flex flex-wrap items-end justify-between gap-3 pt-5">
          <span className="pb-1 text-3xl italic text-white">Solfa</span>
          <nav className="flex gap-1">
            <NavLink to="/" end className={linkClass}>
              Practice
            </NavLink>
            <NavLink to="/record" className={linkClass}>
              Record
            </NavLink>
            <NavLink to="/stats" className={linkClass}>
              Statistics
            </NavLink>
            <NavLink to="/settings" className={linkClass}>
              Settings
            </NavLink>
          </nav>
        </header>
        <main className="page px-5 py-10 sm:px-14">
          <Routes>
            <Route path="/" element={<PracticeScreen />} />
            <Route path="/record" element={<RecordScreen />} />
            <Route path="/stats" element={<StatsScreen />} />
            <Route path="/settings/:section?" element={<SettingsScreen />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
