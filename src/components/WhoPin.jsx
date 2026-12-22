import { useState } from 'react'
import { useMe } from '../lib/League.jsx'
import { Card, Field, Notice, btnPrimary, btnSecondary, inputCls } from './ui.jsx'

/**
 * "Who are you" and the PIN, on every page where a player acts. Shared by the whole site: pick your name and enter
 * your PIN once, and it holds on every page until you switch player or close the tab.
 * players: who can act here. Returns `me` (the player's id, or '' when nobody valid is picked) and `ready` (name and PIN are both filled in).
 */
export function useWho(players = []) {
  const m = useMe()
  const me = players.some((p) => p.id === m.who) ? m.who : ''
  return { ...m, me, ready: Boolean(me) && m.pin.length >= 4, signedIn: Boolean(me) && m.signedIn }
}

export default function WhoPin({ players, className = '' }) {
  const { me, setWho, pin, setPin, signedIn } = useWho(players)
  if (signedIn) {
    return (
      <div className={`flex items-center justify-between gap-3 ${className}`}>
        <p className="min-w-0 truncate">You are <b>{players.find((p) => p.id === me).name}</b></p>
        <button type="button" className={btnSecondary} onClick={() => setWho('')}>Switch player</button>
      </div>
    )
  }
  return (
    <div className={`grid grid-cols-2 gap-3 max-w-md ${className}`}>
      <Field label="I am">
        <select className={inputCls} value={me} onChange={(e) => setWho(e.target.value)}>
          <option value="">Pick your name</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="PIN">
        <input className={inputCls} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
      </Field>
    </div>
  )
}

/** The sign-in on its own, for pages that need the PIN checked before showing anything (Predictions, Bets). */
export function SignIn({ players, title, button, disabled = false, children }) {
  const { signIn, signedIn, ready } = useWho(players)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { await signIn() } catch (x) { setMsg({ ok: false, text: x.message }) } finally { setBusy(false) }
  }
  if (signedIn) return <Card><WhoPin players={players} />{children}</Card>
  return (
    <Card title={title}>
      <form onSubmit={go} className="space-y-3">
        <WhoPin players={players} />
        <Notice msg={msg} />
        <button className={btnPrimary} aria-busy={busy} disabled={!ready || busy || disabled}>{button}</button>
      </form>
      {children}
    </Card>
  )
}
