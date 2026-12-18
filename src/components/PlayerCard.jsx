// The FIFA-style player card: overall from the all-time Elo, six ratings out of 99. See src/lib/elo.js.
const TIER = {
  gold: 'from-[#f6e27a] via-[#d4af37] to-[#8a6d1a] text-[#1a1405]',
  silver: 'from-[#f1f4f8] via-[#b9c2cf] to-[#6c7787] text-[#0a0d13]',
  bronze: 'from-[#f0b98a] via-[#c27c46] to-[#6e3f1c] text-[#1a0d04]',
  none: 'from-raised via-surface to-bg text-ink',
}

export default function PlayerCard({ name, card, row, clubs = [], className = '' }) {
  if (!card) return null
  return (
    <div className={`mo-pop relative w-[220px] shrink-0 rounded-[14px] p-[3px] bg-gradient-to-b ${TIER[card.tier]} shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] ${className}`}>
      <div className={`relative overflow-hidden rounded-[12px] bg-gradient-to-br ${TIER[card.tier]} px-4 pt-4 pb-3`}>
        <div aria-hidden className="rc-shine absolute inset-0 pointer-events-none opacity-60" />
        <div className="relative flex items-start justify-between">
          <div>
            <p className="display text-[56px] leading-[0.9]">{card.ovr ?? '–'}</p>
            <p className="display text-[13px] tracking-[0.12em] opacity-80">{row ? `#${row.rank} · Elo ${row.elo}` : 'New'}</p>
          </div>
          <p className="display text-[12px] tracking-[0.12em] uppercase text-right opacity-80 max-w-[90px]">{card.tier === 'none' ? 'Unrated' : card.tier}</p>
        </div>
        <p className="relative display text-[28px] leading-8 uppercase tracking-[0.04em] truncate mt-3 border-b border-current/30 pb-1">{name}</p>
        {clubs.length > 0 && <p className="relative text-[11px] font-semibold uppercase tracking-[0.06em] opacity-75 truncate mt-1">{clubs.join(' · ')}</p>}
        {card.attrs.length ? (
          <dl className="relative grid grid-cols-2 gap-x-4 gap-y-0.5 mt-2">
            {card.attrs.map((a) => (
              <div key={a.key} className="flex items-baseline gap-2" title={a.label}>
                <dt className="order-2 display text-[14px] tracking-[0.1em]">{a.key}</dt><dd className="display text-[24px] leading-7 w-7">{a.value}</dd>
              </div>
            ))}
          </dl>
        ) : <p className="relative text-[13px] mt-3">Plays a game to get a rating.</p>}
      </div>
    </div>
  )
}
