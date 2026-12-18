// A small dependency-free line chart (SVG). Used for rating and league position over time.
const H = 220, PAD = { l: 44, r: 16, t: 16, b: 30 }

/**
 * points: [{ label, y }] in order. invert: a smaller y is higher up (league position, where 1st is the top).
 * breaks: indexes where a new group starts (a new season), drawn as a faint divider with its label.
 */
export default function LineChart({ points, invert = false, ticks, format = (v) => v, breaks = [], summary, narrow = false }) {
  if (points.length < 2) return <p className="text-ink-muted">Not enough games yet to draw a chart.</p>
  const W = narrow ? 300 : 600 // a narrow chart is drawn narrow, so its text stays as big as a wide one's
  const ys = points.map((p) => p.y)
  let lo = Math.min(...ys), hi = Math.max(...ys)
  if (lo === hi) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad
  const x = (i) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r)
  const y = (v) => PAD.t + ((invert ? v - lo : hi - v) / (hi - lo)) * (H - PAD.t - PAD.b)
  const grid = (ticks || [lo + pad, (lo + hi) / 2, hi - pad]).map((v) => Math.round(v))
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ')
  const showDots = points.length <= 40
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="w-full h-auto block">
      {[...new Set(grid)].map((v) => (
        <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--color-line, #2a3445)" strokeDasharray="3 4" />
          <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--color-ink-muted, #95a1b4)">{format(v)}</text></g>))}
      {breaks.map((b) => (
        <g key={b.at}><line x1={x(b.at)} x2={x(b.at)} y1={PAD.t} y2={H - PAD.b} stroke="var(--color-line, #2a3445)" />
          <text x={x(b.at) + 4} y={H - 10} fontSize="12" fill="var(--color-ink-muted, #95a1b4)">{b.label}</text></g>))}
      <path d={d} fill="none" stroke="var(--color-lime, #b8f33a)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {showDots && points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.y)} r="3.5" fill="var(--color-brand-bright, #6b95ff)"><title>{`${p.label}: ${format(p.y)}`}</title></circle>)}
      <circle cx={x(points.length - 1)} cy={y(points[points.length - 1].y)} r="5.5" fill="var(--color-lime, #b8f33a)" />
    </svg>
  )
}
