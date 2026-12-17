import { useState } from 'react'
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import { ArrowLeft, Lock } from 'lucide-react'
import { useLeague } from '../lib/League.jsx'

const ic = { size: 20, strokeWidth: 1.75 }

const NAV = [['/', 'Home'], ['/table', 'Table'], ['/fixtures', 'Fixtures'], ['/players', 'Players'], ['/h2h', 'Head-to-head'], ['/stats', 'Stats'], ['/friendlies', 'Friendlies'], ['/awards', 'Awards'], ['/predictions', 'Predictions'], ['/bets', 'Bets'], ['/title-race', 'Title race'], ['/seasons', 'Seasons'], ['/all-time', 'All-time'], ['/hall-of-fame', 'Hall of fame'], ['/share', 'Share'], ['/admin', 'Admin']]

export function Layout() {
  const { isDemo, adminPin, lockAdmin } = useLeague()
  // Keying the page by its path remounts it on every tab change, so its entrance animation plays again.
  const { pathname } = useLocation()
  const link = ({ isActive }) =>
    `mo-nav inline-flex items-center px-3 h-11 text-[15px] tracking-[0.08em] whitespace-nowrap ${isActive ? 'active bg-ink text-brand' : 'text-ink hover:bg-white/10'}`
  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-brand">
        <div className="mx-auto max-w-[1280px] px-4 flex items-center justify-between gap-4 h-14">
          <Link to="/" className="display text-[24px] leading-none tracking-wide text-ink flex items-center">Overnight League</Link>
          <div className="flex items-center gap-2">
            {adminPin && <button onClick={lockAdmin} className="label !text-ink flex items-center gap-1 px-2"><Lock {...ic} /> Lock admin</button>}
            <Link to="/submit" className="mo-breathe display bg-lime text-bg px-4 h-11 inline-flex items-center rounded-[6px] tracking-[0.08em] text-[15px]">Submit score</Link>
          </div>
        </div>
        {/* Nav scrolls sideways on a phone */}
        <nav className="bg-brand border-t border-white/15">
          <div className="mx-auto max-w-[1280px] px-2 flex overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] sm:[mask-image:none]">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={link}>
                <span className="display">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
      <main key={pathname.split('/')[1]} className="mo-page flex-1 mx-auto w-full max-w-[1280px] px-4 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-line text-ink-muted text-[13px] py-4 text-center">
        {isDemo ? 'Demo data. Nothing is saved to a server. Admin PIN 1234, player PIN 1111.' : 'Overnight League'}
      </footer>
    </div>
  )
}

export function PageTitle({ title, sub }) {
  return (
    <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h1 className="display text-[40px] leading-[44px]"><span className="mo-title"><span>{title}</span></span></h1>
      {sub && <p className="label">{sub}</p>}
    </div>
  )
}

export function BackBar({ title, to = '/' }) {
  return (
    <div className="bg-brand -mx-4 -mt-6 mb-6 px-4 h-14 flex items-center gap-3">
      <Link to={to} aria-label="Back" className="inline-flex items-center justify-center w-11 text-ink"><ArrowLeft {...ic} /></Link>
      <h1 className="display text-[24px] tracking-wide">{title}</h1>
    </div>
  )
}

/** A card with an optional blue band header. Hairline border, no shadow. */
export function Card({ title, right, children, className = '', pad = true }) {
  return (
    <section className={`mo-card bg-surface border border-line rounded-[6px] overflow-hidden ${className}`}>
      {title && (
        <div className="mo-head bg-brand px-4 min-h-10 py-1.5 flex items-center justify-between gap-3">
          <h2 className="display text-[18px] tracking-[0.08em]">{title}</h2>
          {right && <span className="label !text-ink shrink-0 whitespace-nowrap">{right}</span>}
        </div>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

const PILL = { W: 'bg-lime text-bg', D: 'bg-draw text-bg', L: 'bg-live text-bg' }
/** Form pills. The letter is always inside, never colour alone. */
export function FormPills({ form }) {
  if (!form?.length) return <span className="text-ink-muted">-</span>
  return (
    <span className="inline-flex gap-1">
      {form.map((r, i) => (
        <span key={i} className={`mo-pop display inline-flex items-center justify-center w-6 h-6 rounded-[2px] text-[13px] ${PILL[r]}`} style={{ '--d': `${0.5 + i * 0.07}s` }}>{r}</span>
      ))}
    </span>
  )
}

export function Badge({ kind, children }) {
  const cls = {
    pending: 'border border-live text-live',
    approved: 'bg-lime text-bg',
    ft: 'bg-raised text-ink-muted',
  }[kind]
  return <span className={`display inline-block rounded-[2px] px-2 py-0.5 text-[12px] tracking-[0.08em] leading-4 ${cls}`}>{children}</span>
}

export function Streak({ streak }) {
  if (!streak) return <span className="text-ink-muted">-</span>
  return <span>{streak.type} × {streak.count}</span>
}

export function Loading({ error }) {
  return <p className={`py-12 text-center ${error ? 'text-live' : 'text-ink-muted'}`}>{error ? `Could not load the league: ${error}` : 'Loading…'}</p>
}

export function Empty({ children }) {
  return <p className="text-ink-muted py-6 text-center">{children}</p>
}

export const inputCls = 'w-full bg-raised border border-line rounded-[6px] px-3 h-12 text-ink placeholder:text-ink-muted'
export const btnPrimary = 'display bg-brand text-ink rounded-[6px] h-12 px-5 tracking-[0.08em] text-[16px] inline-flex items-center justify-center'
export const btnSecondary = 'display bg-raised text-ink border border-line rounded-[6px] h-11 px-4 tracking-[0.08em] text-[15px] inline-flex items-center justify-center'

export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="label block mb-1">{label}</span>
      {children}
    </label>
  )
}

/** The score box: home name, lime score, away name. Used on Home and in Fixtures. */
export function ScoreStrip({ home, away, hg, ag }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
      <p className="rc-slide-in display text-[20px] sm:text-[28px] text-right truncate" style={{ '--d': '0.2s' }}>{home}</p>
      <p className="rc-slam display text-[40px] sm:text-[56px] leading-[56px] bg-black text-lime px-4 sm:px-6 rounded-none" style={{ '--d': '0.35s' }}>{hg} – {ag}</p>
      <p className="mo-row display text-[20px] sm:text-[28px] truncate" style={{ '--d': '0.2s', animationName: 'rc-slide-in-r' }}>{away}</p>
    </div>
  )
}

/** Asks for the admin PIN once, then keeps it in memory for the tab. */
export function AdminGate({ children }) {
  const { adminPin, unlockAdmin } = useLeague()
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (adminPin) return children
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { await unlockAdmin(pin) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Card title="Admin" className="max-w-md">
      <form onSubmit={go} className="space-y-4">
        <Field label="Admin PIN">
          <input className={inputCls} type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
        </Field>
        {err && <p className="text-live" role="alert">{err}</p>}
        <button className={`${btnPrimary} w-full`} disabled={busy || !pin}>Unlock</button>
      </form>
    </Card>
  )
}
