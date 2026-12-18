// A player's match stats from highlight screenshots, for league games and friendlies side by side (never added
// together: friendlies stay apart from the league). Only games that came with a screenshot have stats, so the
// header says how many of the player's games the numbers are based on.
import { useMemo, useState } from 'react'
import { allGames, playerGames } from '../lib/matchStats.js'
import { friendlyGames } from '../lib/friendlies.js'
import { statBoard, storyBoard, withStats } from '../lib/gameStats.js'
import { STAT_LABELS } from '../lib/highlights.js'
import { Card } from './ui.jsx'

const WHOLE = ['possession', 'passes', 'dribbleSuccess', 'shotAccuracy', 'passAccuracy']
const PERCENT = ['possession', 'dribbleSuccess', 'shotAccuracy', 'passAccuracy']

function Tile({ label, value }) {
  return <div className="bg-raised border border-line rounded-[6px] p-3"><p className="label">{label}</p><p className="display text-[26px] leading-8">{value}</p></div>
}

/** One set of games (league or friendly) for one player. */
function Section({ games, id, league }) {
  const mine = games.filter((g) => g.home === id || g.away === id)
  const log = playerGames(mine, id)
  const w = log.filter((g) => g.res === 'W').length, d = log.filter((g) => g.res === 'D').length, l = log.filter((g) => g.res === 'L').length
  const gf = log.reduce((t, g) => t + g.gf, 0), ga = log.reduce((t, g) => t + g.ga, 0)
  const withS = withStats(mine)
  const board = statBoard(withS).find((r) => r.id === id)
  const story = storyBoard(withS).find((r) => r.id === id)
  if (!log.length) return <p className="text-ink-muted">No {league ? 'league' : 'friendly'} games yet.</p>
  const keys = board ? Object.keys(STAT_LABELS).filter((k) => board.avg[k] != null) : []
  return (
    <>
      <p className="mb-3 text-[14px]">{log.length} game{log.length === 1 ? '' : 's'} · {w}-{d}-{l} · {gf}–{ga} goals · <span className="text-ink-muted">stats from {withS.length} game{withS.length === 1 ? '' : 's'} with a screenshot</span></p>
      {keys.length === 0 ? <p className="text-ink-muted">No screenshot stats yet.</p> : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {keys.map((k) => <Tile key={k} label={`${STAT_LABELS[k]} a game`} value={`${board.avg[k].toFixed(WHOLE.includes(k) ? 0 : 1)}${PERCENT.includes(k) ? '%' : ''}`} />)}
        </div>
      )}
      {story && (
        <p className="text-ink-muted text-[13px] mt-3">
          {story.quickest ? `Quickest goal ${story.quickest.minute}' · ` : ''}Led then lost or drew {story.bottled}× · won from behind {story.wonFromBehind}× · {story.lateFor} goal{story.lateFor === 1 ? '' : 's'} after 85' · {story.lateAgainst} conceded after 85'
        </p>
      )}
    </>
  )
}

export default function PlayerStats({ history, friendlies, id }) {
  const [tab, setTab] = useState('league')
  const league = useMemo(() => allGames(history), [history])
  const friendly = useMemo(() => friendlyGames(friendlies), [friendlies])
  return (
    <Card title="Match stats" className="lg:col-span-3">
      <div className="flex gap-2 mb-3">
        {[['league', 'League games'], ['friendly', 'Friendlies']].map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)} className={`display px-4 h-10 rounded-[2px] tracking-[0.08em] ${tab === k ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{t}</button>
        ))}
      </div>
      {tab === 'league' ? <Section games={league} id={id} league /> : <Section games={friendly} id={id} />}
    </Card>
  )
}
