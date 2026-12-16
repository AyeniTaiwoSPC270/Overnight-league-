import { winningPicks } from '../lib/odds.js'

/** One small price: label on the left, odds on the right. `won` lights it up for a played game. */
const Chip = ({ label, odds, won, onClick, on }) => {
  const cls = `${on ? 'mo-picked ' : ''}display inline-flex items-center justify-between gap-2 px-2 h-8 rounded-[2px] text-[13px] tracking-[0.04em] ${on ? 'bg-lime text-bg' : won ? 'bg-lime/25 text-lime border border-lime' : 'bg-raised text-ink-muted border border-line'} ${onClick ? 'cursor-pointer hover:border-brand-bright min-h-11 sm:min-h-8' : ''}`
  const body = <><span>{label}</span><span className={on ? '' : won ? 'text-lime' : 'text-ink'}>{odds.toFixed(2)}</span></>
  return onClick ? <button type="button" aria-pressed={Boolean(on)} onClick={onClick} className={cls}>{body}</button> : <span className={cls}>{body}</span>
}
export { Chip }

/** The five prices of a game, read-only. A played game highlights what would have won. */
export default function OddsChips({ m, o }) {
  if (!o) return null
  const w = winningPicks(m, o.line)
  return (
    <div className="grid grid-cols-3 gap-1 pb-2">
      <Chip label="1" odds={o.home} won={w?.result === 'H'} />
      <Chip label="X" odds={o.draw} won={w?.result === 'D'} />
      <Chip label="2" odds={o.away} won={w?.result === 'A'} />
      <Chip label={`Over ${o.line}`} odds={o.over} won={w?.total === 'O'} />
      <span className="label self-center text-center">{w ? 'winners lit' : 'odds'}</span>
      <Chip label={`Under ${o.line}`} odds={o.under} won={w?.total === 'U'} />
    </div>
  )
}
