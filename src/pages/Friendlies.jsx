// Friendlies: casual games any two league players can log (from the Submit a score page) whenever they like.
// One player enters the score and it counts straight away. They have their own table and head-to-head and never touch the league.
import { useMemo, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { friendlyGames, friendlyPlayers } from '../lib/friendlies.js'
import { computeTable } from '../lib/stats.js'
import { Link } from 'react-router-dom'
import { Card, Empty, Loading, PageTitle, btnPrimary, inputCls } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'
import Matchup from '../components/Matchup.jsx'
import FriendlyList from '../components/FriendlyList.jsx'

export default function Friendlies() {
  const { data, nameOf, error } = useLeague()
  const [a, setA] = useState('')
  const [b, setB] = useState('')

  const friendlies = data?.friendlies
  const games = useMemo(() => friendlyGames(friendlies), [friendlies])
  const players = useMemo(() => friendlyPlayers(games, data?.allPlayers), [games, data])
  const table = useMemo(() => computeTable(players, games), [players, games])
  if (!data || !nameOf) return <Loading error={error} />

  const confirmed = (friendlies || []).filter((f) => f.status === 'confirmed')
  // Nothing is shown until the visitor picks two players. If a pick drops out (same player chosen twice), clear it.
  const pa = players.some((p) => p.id === a) ? a : '', pb = pa !== b && players.some((p) => p.id === b) ? b : ''

  return (
    <div className="space-y-4">
      <div>
        <PageTitle title="Friendlies" sub="Never counts towards the league" />
        <p className="text-ink-muted -mt-3">Play each other any time. One of you logs the score and it counts straight away. Friendlies never count towards the league, odds or awards.</p>
        <p className="mt-3 flex flex-wrap gap-2"><Link to="/submit?type=friendly" viewTransition className={btnPrimary}>Log a friendly</Link><Link to="/challenges" viewTransition className={`${btnPrimary} !bg-raised border border-line`}>Challenge someone</Link></p>
      </div>
      <Card title="Friendly table" pad={false}>
        {table.length === 0 || table[0].mp === 0 ? <Empty title="No friendlies yet">Play anyone in the league and log the score. It shows up here straight away.</Empty> : <LeagueTable rows={table} full />}
      </Card>
      <Card title="Results" right={`${confirmed.length}`}>
        <FriendlyList items={confirmed} />
      </Card>
      {players.length >= 2 && (
        <div className="space-y-3">
          <h2 className="display text-[28px]">Friendly head-to-head</h2>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <select className={inputCls} value={pa} onChange={(e) => setA(e.target.value)} aria-label="First player"><option value="">Choose a player</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select className={inputCls} value={pb} onChange={(e) => setB(e.target.value)} aria-label="Second player"><option value="">Choose a player</option>{players.filter((p) => p.id !== pa).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </div>
          {pa && pb && <Matchup aId={pa} bId={pb} games={games} />}
        </div>
      )}
    </div>
  )
}
