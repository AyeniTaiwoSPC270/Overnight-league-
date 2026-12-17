// A short list of confirmed friendlies, used on the Friendlies page and on Home.
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import GameStatsView from './GameStatsView.jsx'

export default function FriendlyList({ items, adminPin, onDelete }) {
  const { nameOf } = useLeague()
  if (!items.length) return <p className="text-ink-muted">No friendlies yet.</p>
  return items.map((f) => (
    <div key={f.id} className="border-t border-line first:border-t-0">
    <p className="flex items-center gap-2 py-1.5">
      <span className="flex-1 truncate">{nameOf(f.home)} <span className="display text-[18px] text-lime px-1">{f.hg} – {f.ag}</span> {nameOf(f.away)}</span>
      <span className="label hidden sm:inline">{new Date(f.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
      <Link to={`/share?card=friendly&friendly=${f.id}`} className="text-brand-bright text-[13px]">Share</Link>
      {adminPin && <button onClick={() => onDelete(f.id)} className="text-[13px] text-red-400">Delete</button>}
    </p>
    {(f.stats || f.imagePath) && (
      <details className="pb-2"><summary className="label cursor-pointer">Highlights</summary>
        <div className="mt-2"><GameStatsView stats={f.stats} imagePath={f.imagePath} hg={f.hg} ag={f.ag} homeName={nameOf(f.home)} awayName={nameOf(f.away)} /></div>
      </details>
    )}
    </div>
  ))
}
