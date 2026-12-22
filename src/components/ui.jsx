import { Component, Suspense, useEffect, useState } from 'react'
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import { Lock, House, ListOrdered, CalendarDays, Target, LayoutGrid, Users, Swords, BarChart3, Handshake, Trophy, Coins, Flag, Archive, Infinity as AllTimeIcon, Medal, Flame, Zap, Bell, Sun, Moon, Crown, Share2, Shield, X, CheckCircle2, AlertTriangle, Inbox } from 'lucide-react'
import { useLeague } from '../lib/League.jsx'
import { useSiteMotion } from './Motion.jsx'

const ic = { size: 20, strokeWidth: 1.75 }

const NAV = [['/', 'Home'], ['/table', 'Table'], ['/fixtures', 'Fixtures'], ['/players', 'Players'], ['/h2h', 'Head-to-head'], ['/rivalries', 'Rivalries'], ['/stats', 'Stats'], ['/friendlies', 'Friendlies'], ['/challenges', 'Challenges'], ['/awards', 'Awards'], ['/events', 'Events'], ['/predictions', 'Predictions'], ['/bets', 'Bets'], ['/title-race', 'Title race'], ['/seasons', 'Seasons'], ['/all-time', 'All-time'], ['/hall-of-fame', 'Hall of fame'], ['/notifications', 'Notifications'], ['/share', 'Share'], ['/admin', 'Admin']]

const ICON = { '/': House, '/table': ListOrdered, '/fixtures': CalendarDays, '/players': Users, '/h2h': Swords, '/rivalries': Flame, '/stats': BarChart3, '/friendlies': Handshake, '/challenges': Zap, '/notifications': Bell, '/awards': Trophy, '/events': Medal, '/predictions': Target, '/bets': Coins, '/title-race': Flag, '/seasons': Archive, '/all-time': AllTimeIcon, '/hall-of-fame': Crown, '/share': Share2, '/admin': Shield }
// Phone tab bar: four pages always one tap away, the rest in the More sheet.
const TABS = [['/', 'Home'], ['/table', 'Table'], ['/fixtures', 'Fixtures'], ['/predictions', 'Predict']]
const MORE = NAV.filter(([to]) => !TABS.some(([t]) => t === to))

// The browser tab, history and screen readers all announce the page by its title.
const TITLES = new Map([...NAV, ['/submit', 'Submit a score'], ['/match', 'Match']])
function usePageTitle(pathname) {
  useEffect(() => {
    const t = TITLES.get('/' + pathname.split('/')[1]) ?? TITLES.get(pathname)
    document.title = pathname === '/' || !t ? 'Overnight League' : `${t} · Overnight League`
  }, [pathname])
}
function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine !== false)
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}

import LiveDraw from './LiveDraw.jsx'

/** Shown in place of a page whose code could not be fetched (or that broke), instead of a blank screen. The menus keep working. */
class PageError extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <Empty icon="error" title="Could not open this page" action={<button type="button" className={btnPrimary} onClick={() => window.location.reload()}>Try again</button>}>Check your connection, then try again.</Empty>
  }
}

export function Layout() {
  const { isDemo, adminPin, lockAdmin, liveDraw } = useLeague()
  const [watching, setWatching] = useState(false)
  // Keying the page by its path remounts it on every tab change, so its entrance animation plays again.
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  useSiteMotion(pathname)
  usePageTitle(pathname)
  const online = useOnline()
  usePressTracker()
  useEffect(() => { setMore(false); window.scrollTo({ top: 0 }) }, [pathname])
  useEffect(() => {
    if (!more) return undefined
    const esc = (e) => e.key === 'Escape' && setMore(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [more])
  const section = '/' + pathname.split('/')[1]
  const tabIndex = TABS.findIndex(([to]) => to === section)
  const inMore = MORE.some(([to]) => to === section) // Submit and match pages belong to neither: no tab lights up
  const link = ({ isActive }) =>
    `mo-nav inline-flex items-center px-3 h-11 text-[15px] tracking-[0.08em] whitespace-nowrap ${isActive ? 'active bg-ink text-brand' : 'text-ink hover:bg-white/10'}`
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main'); m?.focus(); m?.scrollIntoView() }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 display bg-lime text-bg px-4 h-11 inline-flex items-center rounded-[6px]">Skip to content</a>
      {!online && <p role="status" className="bg-live text-ink text-center text-[14px] py-1.5 px-4">You are offline. What you see may be out of date, and scores cannot be sent until you are back online.</p>}
      {liveDraw && !adminPin && (
        <button type="button" onClick={() => setWatching(true)} className="bg-lime text-bg display tracking-[0.1em] text-center py-2 px-4 w-full">● LIVE DRAW: {liveDraw.title}. Tap to watch</button>
      )}
      {watching && liveDraw && <LiveDraw title={liveDraw.title} steps={liveDraw.shown} total={liveDraw.total} style={liveDraw.style} onClose={() => setWatching(false)} />}
      <header className="bg-brand [view-transition-name:site-header]">
        <div className="mx-auto max-w-[1280px] px-4 flex items-center justify-between gap-4 h-14">
          <Link to="/" viewTransition className="display text-[24px] leading-none tracking-wide text-ink flex items-center">Overnight League</Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {adminPin && <button onClick={lockAdmin} className="label !text-ink flex items-center gap-1 px-2"><Lock {...ic} /> <span className="hidden sm:inline">Lock admin</span></button>}
            <Link to="/submit" viewTransition className="mo-breathe display bg-lime text-bg px-4 h-11 inline-flex items-center rounded-[6px] tracking-[0.08em] text-[15px]">Submit score</Link>
          </div>
        </div>
        {/* Desktop and tablet: the full nav strip. Phones use the tab bar at the bottom instead. */}
        <nav aria-label="Pages" className="hidden sm:block bg-brand border-t border-white/15">
          <div className="mx-auto max-w-[1280px] px-2 flex overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] xl:[mask-image:none]">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} viewTransition className={link}>
                <span className="display">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
      <main id="main" tabIndex={-1} key={pathname.split('/')[1]} className="mo-page outline-none flex-1 mx-auto w-full max-w-[1280px] px-4 py-6">
        <PageError><Suspense fallback={<Loading />}><Outlet /></Suspense></PageError>
      </main>
      <footer className="border-t border-line text-ink-muted text-[13px] pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-4 px-4 text-center">
        {isDemo ? 'Demo data. Nothing is saved to a server. Admin PIN 1234, player PIN 1111.' : 'Overnight League'}
      </footer>

      {/* Phone tab bar */}
      <nav aria-label="Main" className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-line pb-[env(safe-area-inset-bottom)] [view-transition-name:tab-bar]">
        <div className="relative grid grid-cols-5">
          {/* The lime marker glides to the active tab */}
          <span aria-hidden className={`mo-tab-marker absolute top-0 h-[3px] w-[20%] bg-lime ${inMore || more || tabIndex >= 0 ? '' : 'opacity-0'}`} style={{ transform: `translateX(${(inMore || more ? 4 : Math.max(0, tabIndex)) * 100}%)` }} />
          {TABS.map(([to, label]) => {
            const Icon = ICON[to]
            return (
              <NavLink key={to} to={to} end={to === '/'} viewTransition className={({ isActive }) => `mo-tab flex flex-col items-center justify-center gap-0.5 h-16 ${isActive ? 'active text-lime' : 'text-ink-muted'}`}>
                <Icon size={22} strokeWidth={1.9} />
                <span className="display text-[12px] tracking-[0.08em]">{label}</span>
              </NavLink>
            )
          })}
          <button onClick={() => setMore((m) => !m)} aria-expanded={more} aria-controls="more-sheet" className={`mo-tab flex flex-col items-center justify-center gap-0.5 h-16 ${inMore || more ? 'active text-lime' : 'text-ink-muted'}`}>
            <LayoutGrid size={22} strokeWidth={1.9} />
            <span className="display text-[12px] tracking-[0.08em]">More</span>
          </button>
        </div>
      </nav>

      {/* More sheet: slides up over the page, above the tab bar */}
      <div className={`sm:hidden fixed inset-0 z-30 bg-black/60 transition-opacity duration-300 ${more ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setMore(false)} aria-hidden />
      <div id="more-sheet" role="dialog" aria-label="More pages" aria-hidden={!more} inert={!more}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 bg-surface border-t border-line rounded-t-[14px] pb-[calc(4rem+env(safe-area-inset-bottom)+12px)] transition-transform duration-[380ms] ease-[cubic-bezier(0.2,0.9,0.2,1)] ${more ? 'translate-y-0' : 'translate-y-full'}`}>
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <span className="label">More pages</span>
          <button onClick={() => setMore(false)} aria-label="Close" className="w-11 inline-flex items-center justify-center text-ink-muted"><X size={20} strokeWidth={1.9} /></button>
        </div>
        <div className="grid grid-cols-3 gap-2 px-3">
          {MORE.map(([to, label], i) => {
            const Icon = ICON[to]
            return (
              <NavLink key={to} to={to} viewTransition style={{ '--d': `${more ? 0.04 * i + 0.08 : 0}s` }}
                className={({ isActive }) => `${more ? 'mo-sheet-item' : ''} flex flex-col items-center justify-center gap-1.5 h-20 rounded-[8px] border ${isActive ? 'border-lime text-lime bg-lime/10' : 'border-line bg-raised text-ink'}`}>
                <Icon size={22} strokeWidth={1.8} />
                <span className="display text-[13px] tracking-[0.06em] text-center leading-4">{label}</span>
              </NavLink>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// Dark is the default; the choice is remembered on this device.
export function ThemeToggle() {
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === 'light')
  const flip = () => {
    const next = !light
    setLight(next)
    if (next) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme
    try { localStorage.setItem('overnight-theme', next ? 'light' : 'dark') } catch { /* private mode */ }
  }
  return (
    <button type="button" onClick={flip} aria-pressed={light} aria-label={light ? 'Switch to the dark theme' : 'Switch to the light theme'} title={light ? 'Dark theme' : 'Light theme'} className="text-ink px-2 inline-flex items-center justify-center">
      {light ? <Moon size={18} strokeWidth={2} aria-hidden /> : <Sun size={18} strokeWidth={2} aria-hidden />}
    </button>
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

/** "Due in 2d 4h" for a slot deadline; "Deadline passed" once it's gone. Ticks every 30 seconds. */
export function dueText(deadline, now = Date.now()) {
  const ms = new Date(deadline).getTime() - now
  if (ms <= 0) return 'Deadline passed'
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return `Due in ${d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${Math.max(1, m)}m`}`
}
export function Countdown({ deadline, className = '', tone: colour = true }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  if (!deadline) return null
  const ms = new Date(deadline).getTime() - now
  const tone = !colour ? '' : ms <= 0 ? '!text-live' : ms < 864e5 ? '!text-lime' : ''
  return <time dateTime={deadline} title={new Date(deadline).toLocaleString()} className={`label !normal-case ${tone} ${className}`}>{dueText(deadline, now)}</time>
}

/** An on/off switch. */
export function Switch({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 disabled:opacity-50">
      <span aria-hidden className={`relative block w-12 h-7 rounded-full border transition-colors duration-200 ${on ? 'bg-lime border-lime' : 'bg-raised border-line'}`}>
        <span className={`absolute top-[3px] left-[3px] w-5 h-5 rounded-full transition-transform duration-300 ease-[cubic-bezier(0.2,0.9,0.3,1.2)] ${on ? 'translate-x-5 bg-bg' : 'bg-ink-muted'}`} />
      </span>
    </button>
  )
}

export function Streak({ streak }) {
  if (!streak) return <span className="text-ink-muted">-</span>
  return <span>{streak.type} × {streak.count}</span>
}

/**
 * A message after an action. msg: null, a plain string (neutral), or { ok, text }.
 * Success pops in with a check and a little lime burst; an error shakes, so a repeat of the same error still shows.
 */
export function Notice({ msg, className = '' }) {
  const [n, setN] = useState(0)
  const said = typeof msg === 'string' ? msg : msg?.text
  useEffect(() => { if (said) setN((x) => x + 1) }, [said]) // the text, not the object: re-renders must not replay it
  if (!msg) return null
  const { ok, text } = typeof msg === 'string' ? { ok: null, text: msg } : msg
  if (ok === null) return <p role="status" className={`mo-fade-in text-ink-muted text-[14px] ${className}`}>{text}</p>
  const Icon = ok ? CheckCircle2 : AlertTriangle
  return (
    <div key={n} role={ok ? 'status' : 'alert'} className={`${ok ? 'mo-success border-lime/50 bg-lime/10 text-lime' : 'mo-shake border-live/50 bg-live/10 text-live'} flex items-start gap-2 border rounded-[6px] px-3 py-2.5 ${className}`}>
      <span className="relative shrink-0 mt-px">
        <Icon size={20} strokeWidth={2} />
        {ok && <span aria-hidden className="mo-burst">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--a': `${i * 45}deg` }} />)}</span>}
      </span>
      <span className="text-[14px] leading-5 text-ink">{text}</span>
    </div>
  )
}

/** Remembers the button you pressed last, so only that one shows a spinner while its action runs (aria-busy). */
export function usePressTracker() {
  useEffect(() => {
    const mark = (btn) => {
      if (!btn) return
      document.querySelectorAll('button.mo-pressed').forEach((b) => b !== btn && b.classList.remove('mo-pressed'))
      btn.classList.add('mo-pressed')
    }
    const click = (e) => mark(e.target.closest?.('button'))
    const submit = (e) => mark(e.submitter)
    document.addEventListener('click', click, true)
    document.addEventListener('submit', submit, true)
    return () => { document.removeEventListener('click', click, true); document.removeEventListener('submit', submit, true) }
  }, [])
}

/** While the league loads: shimmering placeholders shaped like a page (title, then cards of rows). */
export function Loading({ error }) {
  if (error) return <Empty icon="error" title="Could not load the league">{error}. Check your connection and refresh.</Empty>
  const bar = 'mo-skel rounded-[4px]'
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <div className={`${bar} h-10 w-56`} />
      {[5, 3, 4].map((rows, c) => (
        <div key={c} className="bg-surface border border-line rounded-[6px] overflow-hidden">
          <div className="mo-skel h-10 !rounded-none opacity-60" />
          <div className="p-4 space-y-3">
            {Array.from({ length: rows }, (_, r) => <div key={r} className={`${bar} h-5`} style={{ width: `${92 - ((r * 17 + c * 11) % 35)}%` }} />)}
          </div>
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  )
}

/**
 * An empty or error state: an icon, an optional short title, the line, and an optional next step.
 * action: { to, label } for a link, or any element.
 */
export function Empty({ children, title, icon = 'empty', action }) {
  const Icon = icon === 'error' ? AlertTriangle : Inbox
  return (
    <div className="py-8 px-4 flex flex-col items-center text-center gap-2">
      <span className={`mo-pop inline-flex items-center justify-center w-12 h-12 rounded-full ${icon === 'error' ? 'bg-live/15 text-live' : 'bg-raised text-ink-muted'}`} style={{ '--d': '0.15s' }}>
        <Icon size={22} strokeWidth={1.8} />
      </span>
      {title && <p className="display text-[20px] tracking-[0.04em]">{title}</p>}
      {children && <p className="text-ink-muted max-w-sm">{children}</p>}
      {action && (action.to ? <Link to={action.to} viewTransition className={`${btnSecondary} mt-2`}>{action.label}</Link> : <div className="mt-2">{action}</div>)}
    </div>
  )
}

const fieldBase = 'bg-raised border border-line rounded-[6px] text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-200 focus:border-brand-bright focus:shadow-[0_0_0_3px_rgba(107,149,255,0.25)] focus:outline-none'
export const inputCls = `w-full ${fieldBase} px-3 h-12`
/** The big score boxes (Submit, Predictions): same field, lime display digits. */
export const scoreInputCls = `${fieldBase} text-center display text-lime`
export const btnPrimary = 'display bg-brand text-ink rounded-[6px] h-12 px-5 tracking-[0.08em] text-[16px] inline-flex items-center justify-center'
export const btnSecondary = 'display bg-raised text-ink border border-line rounded-[6px] h-11 px-4 tracking-[0.08em] text-[15px] inline-flex items-center justify-center'
export const btnDanger = 'display bg-live text-ink rounded-[6px] h-12 px-5 tracking-[0.08em] text-[16px] inline-flex items-center justify-center'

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
        <Notice msg={err ? { ok: false, text: err } : null} />
        <button className={`${btnPrimary} w-full`} aria-busy={busy} disabled={busy || !pin}>Unlock</button>
      </form>
    </Card>
  )
}
