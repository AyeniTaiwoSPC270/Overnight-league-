// A finished game's picture, goal timeline and stat bars. Used by the match page, friendlies and the admin queue.
import { highlightUrl } from '../lib/data.js'
import { STAT_LABELS, statsMatchScore, timeline } from '../lib/highlights.js'
import { Card } from './ui.jsx'

export default function GameStatsView({ stats, imagePath, hg, ag, homeName, awayName }) {
  const url = highlightUrl(imagePath)
  const ok = stats && statsMatchScore(stats, hg, ag)
  if (!ok && !url) return null
  const tl = ok ? timeline(stats) : []
  // Rows from the stats tabs that are not one of the headline stats above (Key Pass, First Time, Ground...).
  const shown = new Set(Object.values(STAT_LABELS).map((l) => l.toLowerCase()))
  const more = ok ? (stats.rows || []).filter((r) => !shown.has(r.label.toLowerCase())) : []
  const keys = ok ? Object.keys(STAT_LABELS).filter((k) => stats.home?.[k] != null || stats.away?.[k] != null) : []
  return (
    <div className="space-y-4">
      {tl.length > 0 && (
        <Card title="Goal timeline">
          {tl.map((g, i) => (
            <p key={i} className="flex items-center gap-2 py-1 border-t border-line first:border-t-0 text-[14px]">
              <span className="display w-12 text-lime">{g.minute}'</span>
              <span className="flex-1 truncate">{g.side === 'home' ? homeName : awayName}{g.player ? ` · ${g.player}` : ''}{g.own ? ' (og)' : ''}</span>
              <span className="display text-[16px]">{g.h} – {g.a}</span>
            </p>
          ))}
        </Card>
      )}
      {keys.length > 0 && (
        <Card title="Match stats">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 pb-1 font-semibold"><span className="text-right">{homeName}</span><span className="min-w-[8rem]" /><span>{awayName}</span></div>
          {keys.map((k) => (
            <div key={k} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1.5 border-t border-line">
              <span className="display text-[18px] text-right">{stats.home?.[k] ?? '–'}{k === 'possession' && stats.home?.[k] != null ? '%' : ''}</span>
              <span className="label text-center min-w-[8rem]">{STAT_LABELS[k]}</span>
              <span className="display text-[18px]">{stats.away?.[k] ?? '–'}{k === 'possession' && stats.away?.[k] != null ? '%' : ''}</span>
            </div>
          ))}
        </Card>
      )}
      {more.length > 0 && (
        <Card title="More stats">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 pb-1 font-semibold"><span className="text-right">{homeName}</span><span className="min-w-[8rem]" /><span>{awayName}</span></div>
          {more.map((r) => (
            <div key={r.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1 border-t border-line">
              <span className="display text-[17px] text-right">{r.home ?? '–'}</span>
              <span className="label text-center min-w-[8rem]">{r.label}</span>
              <span className="display text-[17px]">{r.away ?? '–'}</span>
            </div>
          ))}
        </Card>
      )}
      {url && <Card title="Match highlights"><a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Match highlights screenshot" loading="lazy" className="max-h-96 rounded-[6px] border border-line" /></a></Card>}
    </div>
  )
}
