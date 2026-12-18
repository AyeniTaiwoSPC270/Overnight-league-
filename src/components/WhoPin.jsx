import { useState } from 'react'
import { Field, inputCls } from './ui.jsx'

// "Who are you" and the PIN, for the pages where a player acts without the Submit page (banter, challenges).
// Who you are is remembered on this device for convenience; the PIN never is, it lives only in memory.
const KEY = 'overnight-who'
export function useWho() {
  const [who, setWhoState] = useState(() => { try { return localStorage.getItem(KEY) || '' } catch { return '' } })
  const [pin, setPin] = useState('')
  const setWho = (id) => { setWhoState(id); try { localStorage.setItem(KEY, id) } catch { /* private mode */ } }
  return { who, setWho, pin, setPin }
}

export default function WhoPin({ players, who, setWho, pin, setPin, className = '' }) {
  const valid = players.some((p) => p.id === who)
  return (
    <div className={`grid grid-cols-2 gap-3 max-w-md ${className}`}>
      <Field label="You are">
        <select className={inputCls} value={valid ? who : ''} onChange={(e) => setWho(e.target.value)}>
          <option value="">Choose your name</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="Your PIN">
        <input className={inputCls} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
      </Field>
    </div>
  )
}
