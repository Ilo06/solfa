import { NavLink, useParams } from 'react-router'
import { DebugScreen } from './DebugScreen.tsx'
import { NotationDemoScreen } from './NotationDemoScreen.tsx'

export function SettingsScreen() {
  const { section } = useParams()

  return (
    <>
      <nav className="mb-8 flex justify-center gap-2" aria-label="Settings">
        <NavLink to="/settings" end className="btn aria-[current=page]:bg-cover aria-[current=page]:text-paper">
          Keyboard
        </NavLink>
        <NavLink to="/settings/notation" className="btn aria-[current=page]:bg-cover aria-[current=page]:text-paper">
          Notation
        </NavLink>
      </nav>
      {section === 'notation' ? <NotationDemoScreen /> : <DebugScreen />}
    </>
  )
}
