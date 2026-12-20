import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Share2 } from 'lucide-react'
import { useLeague } from '../lib/League.jsx'
import { awardChoices } from '../lib/awardList.js'
import { completeSlots, computeBadges, trashTalk } from '../lib/fun.js'
import { buildDigest } from '../lib/digest.js'
import { allGames, goalTrends, headToHead, playerGames } from '../lib/matchStats.js'
import { buildTitleOdds, drawRateOf, likelyScore, winProbs } from '../lib/forecast.js'
import { STAT_LABELS, timeline as buildTimeline, statsMatchScore } from '../lib/highlights.js'
import { FACT_KINDS, computeFacts } from '../lib/facts.js'
import { FORMATS, loadFonts, renderCard } from '../lib/cards.js'
import { ruleCards } from '../lib/rules.js'
import { makeZip } from '../lib/zip.js'
import { Card, Empty, Field, Loading, PageTitle, btnPrimary, btnSecondary, inputCls, Notice } from '../components/ui.jsx'

const KINDS = [['result', 'Match result'], ['table', 'League table'], ['preview', 'Matchday preview'], ['award', 'Award'], ['slotresults', 'Slot results'], ['digest', 'Slot digest'], ['profile', 'Player profile'], ['pcard', 'Player card'], ['titlerace', 'Title race'], ['odds', 'Title odds'], ['matchup', 'Matchup'], ['titlepick', 'Title pick'], ['champion', 'Champion'], ['h2h', 'Head-to-head'], ['fact', 'Did you know'], ['friendly', 'Friendly'], ['timeline', 'Goal timeline'], ['matchstats', 'Match stats'], ['rules', 'How it works']]

export default function Share() {
  const { data, table, finals, awards, ratings, titleRace, nameOf, history, power, error } = useLeague()
  const [params, setParams] = useSearchParams()
  const [kind, setKind] = useState(params.get('card') || 'result')
  const [format, setFormat] = useState('square')
  const [matchId, setMatchId] = useState(params.get('match') || '')
  const [slot, setSlot] = useState(params.get('slot') || '')
  const [awardId, setAwardId] = useState(params.get('award') || '')
  const [playerId, setPlayerId] = useState(params.get('player') || '')
  const [pa, setPa] = useState(params.get('a') || '')
  const [pb, setPb] = useState(params.get('b') || '')
  const [factId, setFactId] = useState(params.get('fact') || '')
  const [friendlyId, setFriendlyId] = useState(params.get('friendly') || '')
  const [ruleId, setRuleId] = useState(params.get('rule') || 'league')
  const withHighlights = useMemo(() => (data?.matches || []).filter((m) => m.status === 'final' && m.stats && statsMatchScore(m.stats, m.hg, m.ag)), [data])
  const confirmedFriendlies = useMemo(() => (data?.friendlies || []).filter((f) => f.status === 'confirmed'), [data])
  const fmt = kind === 'rules' ? 'story' : format // the rules cards are tall by design
  const [blob, setBlob] = useState(null)
  const [msg, setMsg] = useState('')
  const [zipping, setZipping] = useState(0) // how many fact cards are drawn so far, 0 when idle
  const canvasRef = useRef(null)

  const choices = useMemo(() => (awards ? awardChoices(awards) : []), [awards])
  const latest = useMemo(() => (finals ? [...finals].sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '') || b.no - a.no)[0] : null), [finals])
  const everyone = data?.allPlayers?.length ? data.allPlayers : data?.players || []
  const nameAny = (id) => everyone.find((p) => p.id === id)?.name ?? '?'
  const facts = useMemo(() => (history && data ? computeFacts(history, (id) => everyone.find((p) => p.id === id)?.name ?? '?') : []), [history, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const nextSlot = data?.matches.find((m) => m.status !== 'final')?.slot

  // Build the data for the chosen card, or null when there is nothing to show yet.
  const card = useMemo(() => {
    if (!data || !table) return null
    const season = data.season.name
    if (kind === 'result') {
      const m = finals.find((x) => x.id === matchId) || latest
      if (!m) return null
      return { season, label: `Full time · Match ${m.no} · Slot ${m.slot}`, home: nameOf(m.home), away: nameOf(m.away), hg: m.hg, ag: m.ag, homeClub: m.homeClub, awayClub: m.awayClub }
    }
    if (kind === 'timeline' || kind === 'matchstats') {
      const m = withHighlights.find((x) => x.id === matchId) || withHighlights[withHighlights.length - 1]
      if (!m) return null
      const base = { season, label: `Full time · Match ${m.no} · Slot ${m.slot}`, home: nameOf(m.home), away: nameOf(m.away), hg: m.hg, ag: m.ag }
      if (kind === 'timeline') return m.stats.goals?.length ? { ...base, goals: buildTimeline(m.stats) } : null
      const keys = Object.keys(STAT_LABELS).filter((k) => m.stats.home?.[k] != null && m.stats.away?.[k] != null)
      return keys.length ? { ...base, statRows: keys.map((k) => ({ label: STAT_LABELS[k], h: m.stats.home[k], a: m.stats.away[k], suffix: k === 'possession' ? '%' : '' })) } : null
    }
    if (kind === 'friendly') {
      const f = confirmedFriendlies.find((x) => x.id === friendlyId) || confirmedFriendlies[0]
      return f ? { season: 'Friendlies', label: 'Friendly · Full time', home: nameOf(f.home), away: nameOf(f.away), hg: f.hg, ag: f.ag } : null
    }
    if (kind === 'rules') {
      const r = ruleCards(data.players.length, data.config).find((x) => x.id === ruleId) || ruleCards(data.players.length, data.config)[0]
      return { season, title: r.title, sub: r.sub, items: r.items }
    }
    if (kind === 'table') {
      const last = Math.max(0, ...finals.map((m) => m.slot))
      return { season, title: 'League table', sub: `After slot ${last} of ${data.slots.length} · ${finals.length} of ${data.matches.length} played`, rows: table }
    }
    if (kind === 'preview') {
      const s = Number(slot) || nextSlot
      if (!s) return null
      const ms = data.matches.filter((m) => m.slot === s)
      return { season, title: 'Next up', sub: `Slot ${s} · ${ms.length} matches`, matches: ms.map((m) => ({ no: m.no, home: nameOf(m.home), away: nameOf(m.away) })) }
    }
    if (kind === 'slotresults') {
      const done = [...new Set(finals.map((m) => m.slot))]
      const s = Number(slot) || Math.max(0, ...done)
      const ms = data.matches.filter((m) => m.slot === s)
      if (!s || !ms.length) return null
      return { season, title: `Slot ${s} results`, sub: `${ms.filter((m) => m.status === 'final').length} of ${ms.length} played`, matches: ms.map((m) => ({ no: m.no, home: nameOf(m.home), away: nameOf(m.away), hg: m.status === 'final' ? m.hg : null, ag: m.ag })) }
    }
    if (kind === 'digest') {
      const done = completeSlots(data.matches)
      const s = Number(slot) || done.at(-1)
      return s ? buildDigest({ players: data.players, matches: data.matches, slots: data.slots, slot: s, seasonName: season }) : null
    }
    if (kind === 'pcard') {
      if (!power) return null
      const row = power.rows.find((r) => r.id === playerId) || power.rows.find((r) => data.players.some((p) => p.id === r.id)) || power.rows[0]
      if (!row) return null
      const c = power.cards.get(row.id)
      const clubs = data.players.find((x) => x.id === row.id)?.clubs || []
      return { season, name: row.name, clubs: clubs.join(' · '), ovr: c.ovr, tier: c.tier, attrs: c.attrs, rank: row.rank, of: power.rows.length, elo: row.elo, peak: row.peak, games: row.games }
    }
    if (kind === 'profile') {
      const row = table.find((r) => r.id === playerId) || table[0]
      const p = data.players.find((x) => x.id === row.id)
      const sign = (n) => (n > 0 ? `+${n}` : String(n))
      return {
        season, name: row.name, clubs: p.clubs.join(' · '), pos: row.pos, played: row.mp,
        stats: [{ label: 'Points', value: String(row.pts) }, { label: 'Played', value: String(row.mp) }, { label: 'Goal difference', value: sign(row.gd) }, { label: 'Win rate', value: `${Math.round(row.winPct * 100)}%` }],
        form: row.form, badges: computeBadges(row, ratings.get(row.id)).map((b) => `${b.label} · ${b.detail}`), quip: trashTalk(row, table.length),
      }
    }
    if (kind === 'titlerace') {
      if (!titleRace) return null
      const left = data.matches.length - finals.length
      return { season, title: 'Title race', sub: `${left} matches left · ${titleRace.filter((r) => r.canWin).length} can still win`, rows: titleRace.map((r) => ({ name: r.name, pts: r.pts, max: r.maxPts, status: r.status, alive: r.canWin })) }
    }
    if (kind === 'odds') {
      if (!power || !history || !titleRace) return null
      const finished = data.season.status === 'finished'
      const odds = buildTitleOdds({ players: data.players, matches: data.matches, table: titleRace, eloRows: power.rows, history, finished })
      if (!odds) return null
      return { season, title: finished ? 'Next season' : 'Title odds', sub: finished ? 'Who is favoured, from the power ratings' : `${data.matches.length - finals.length} matches left · from the power ratings`, rows: odds.map((r) => ({ name: r.name, pct: r.title })) }
    }
    if (kind === 'matchup') {
      const a = pa || everyone[0]?.id, b = pb || everyone[1]?.id
      if (!history || !power || !a || !b || a === b) return null
      const eloOf = (id) => power.rows.find((r) => r.id === id)?.elo
      if (eloOf(a) == null || eloOf(b) == null) return null
      const games = allGames(history), pr = winProbs(eloOf(a), eloOf(b), drawRateOf(games))
      const sc = likelyScore(goalTrends(playerGames(games, a)), goalTrends(playerGames(games, b)), pr)
      const h = headToHead(games, a, b)
      return { season: 'All seasons', a: nameAny(a), b: nameAny(b), pa: pr.a, pd: pr.draw, pb: pr.b, eloA: Math.round(eloOf(a)), eloB: Math.round(eloOf(b)), score: sc ? `${sc.a}–${sc.b}` : null, meet: h.mp ? `${h.mp} meeting${h.mp === 1 ? '' : 's'}: ${h.w}-${h.d}-${h.l}` : 'Never met' }
    }
    if (kind === 'titlepick') {
      const picks = data.titlePicks || []
      if (!picks.length) return null
      const rows = data.players.map((p) => ({ name: p.name, n: picks.filter((x) => x.pickId === p.id).length })).sort((a, b) => b.n - a.n)
      return { season, title: 'Title pick', sub: `Who the league backs to win it · ${picks.length} of ${data.players.length} picked`, rows }
    }
    if (kind === 'champion') {
      const c = table[0]
      if (data.season.status !== 'finished' || !c?.mp) return null
      return { season, name: c.name, line: `${c.pts} POINTS · GD ${c.gd > 0 ? '+' : ''}${c.gd}`, sub: `${c.w} ${c.w === 1 ? 'win' : 'wins'}, ${c.d} ${c.d === 1 ? 'draw' : 'draws'}, ${c.l} ${c.l === 1 ? 'defeat' : 'defeats'} from ${c.mp} games` }
    }
    if (kind === 'h2h') {
      const a = pa || everyone[0]?.id, b = pb || everyone[1]?.id
      if (!history || !a || !b || a === b) return null
      const h = headToHead(allGames(history), a, b)
      if (!h.mp) return null
      return {
        season: 'All seasons', a: nameAny(a), b: nameAny(b), w: h.w, dr: h.d, l: h.l, gf: h.gf, ga: h.ga, mp: h.mp, avg: h.avgTotal.toFixed(1),
        last5: h.last5.map((g) => ({ home: nameAny(g.home), away: nameAny(g.away), hg: g.hg, ag: g.ag, res: g.res, where: `${g.seasonName.replace('Season ', 'S')} #${g.no}` })),
      }
    }
    if (kind === 'fact') {
      const f = facts.find((x) => x.id === factId) || facts[0]
      return f ? { season: 'All seasons', kicker: FACT_KINDS[f.kind], big: f.big, label: f.label, text: f.text } : null
    }
    const a = choices.find((c) => c.id === awardId) || choices[0]
    return a ? { season, kicker: a.kicker, title: a.title, name: a.name, detail: a.detail, what: a.what } : null
  }, [data, table, finals, latest, kind, ruleId, matchId, slot, nextSlot, awardId, playerId, choices, ratings, titleRace, power, nameOf, history, pa, pb, factId, facts, confirmedFriendlies, friendlyId, withHighlights]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!card || !canvasRef.current) { setBlob(null); return }
    let alive = true
    loadFonts().then(() => {
      if (!alive || !canvasRef.current) return
      renderCard(canvasRef.current, kind, card, fmt)
      canvasRef.current.toBlob((b) => alive && setBlob(b), 'image/png')
    })
    return () => { alive = false }
  }, [card, kind, fmt])

  if (!data || !table) return <Loading error={error} />

  const fileName = kind === 'rules' ? `overnight-league-rules-${ruleId}-story.png` : `overnight-league-${kind}-${format}.png`
  const download = () => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = fileName; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const share = async () => {
    if (!blob) return
    const file = new File([blob], fileName, { type: 'image/png' })
    try {
      // On phones this opens the share sheet (WhatsApp, Instagram...). Elsewhere we fall back to a download.
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Overnight League' }); setMsg('') }
      else { download(); setMsg('Sharing is not available here, so the card was downloaded.') }
    } catch (e) { if (e.name !== 'AbortError') setMsg('Could not share. Use Download instead.') }
  }
  // Draw every fact card on a spare canvas, one at a time, and hand them over as a single zip.
  const downloadAll = async () => {
    if (!facts.length || zipping) return
    setMsg(''); setZipping(1)
    try {
      await loadFonts()
      const spare = document.createElement('canvas')
      const slug = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
      const files = []
      for (let i = 0; i < facts.length; i++) {
        const f = facts[i]
        renderCard(spare, 'fact', { season: 'All seasons', kicker: FACT_KINDS[f.kind], big: f.big, label: f.label, text: f.text }, format)
        const png = await new Promise((res) => spare.toBlob(res, 'image/png'))
        files.push({ name: `${String(i + 1).padStart(2, '0')}-${slug(`${f.tag} ${f.big} ${f.label}`)}.png`, data: new Uint8Array(await png.arrayBuffer()) })
        setZipping(i + 1)
        await new Promise((r) => setTimeout(r)) // let the button's counter repaint between cards
      }
      const url = URL.createObjectURL(makeZip(files))
      const a = document.createElement('a'); a.href = url; a.download = `overnight-league-did-you-know-${format}.zip`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setMsg(`Downloaded ${files.length} cards as a zip.`)
    } catch { setMsg('Could not make the zip. Try again, or download cards one at a time.') }
    setZipping(0)
  }
  // The three rules cards as one zip.
  const downloadRules = async () => {
    setMsg(''); setZipping(1)
    try {
      await loadFonts()
      const spare = document.createElement('canvas'), files = []
      for (const [i, r] of ruleCards(data.players.length, data.config).entries()) {
        renderCard(spare, 'rules', { season: data.season.name, title: r.title, sub: r.sub, items: r.items }, 'story')
        const png = await new Promise((res) => spare.toBlob(res, 'image/png'))
        files.push({ name: `0${i + 1}-${r.id}.png`, data: new Uint8Array(await png.arrayBuffer()) })
      }
      const url = URL.createObjectURL(makeZip(files))
      const a = document.createElement('a'); a.href = url; a.download = 'overnight-league-how-it-works.zip'; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setMsg('Downloaded the rules cards as a zip.')
    } catch { setMsg('Could not make the zip. Download the cards one at a time.') }
    setZipping(0)
  }
  const pick = (k) => { setKind(k); setParams({ card: k }) }
  const slots = [...new Set(data.matches.map((m) => m.slot))]
  const emptyText = { digest: 'A digest needs a slot where every game has a result.', timeline: 'No match has a screenshot with goal times yet.', matchstats: 'No match has a screenshot with stats yet.', friendly: 'No confirmed friendlies yet.', result: 'No approved results yet.', table: '', preview: 'No upcoming matches.', award: 'No awards yet. They appear once results are approved.', slotresults: 'No slot has been played yet.', profile: '', titlerace: '', odds: power && history ? 'Nothing left to play, so there are no odds.' : 'Working it out…', matchup: history ? 'Pick two different players.' : 'Loading history…', titlepick: 'Nobody has made a title pick yet.', champion: 'The Champion card is available once the admin finishes the season.', h2h: history ? 'Pick two players who have met. If they never have, there is nothing to show yet.' : 'Loading history…', fact: history ? 'No facts yet.' : 'Loading history…' }[kind]

  return (
    <>
      <PageTitle title="Share cards" sub="Download or send to WhatsApp" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="space-y-4">
          <Card title="Card">
            <div className="grid grid-cols-2 gap-2 mb-4">
              {KINDS.map(([k, t]) => (
                <button key={k} onClick={() => pick(k)} className={`display h-11 rounded-[2px] tracking-[0.08em] ${kind === k ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{t}</button>
              ))}
            </div>
            {kind === 'result' && (
              <Field label="Match">
                <select className={inputCls} value={matchId || latest?.id || ''} onChange={(e) => setMatchId(e.target.value)}>
                  {[...finals].sort((a, b) => b.no - a.no).map((m) => <option key={m.id} value={m.id}>#{m.no} · {nameOf(m.home)} {m.hg}–{m.ag} {nameOf(m.away)}</option>)}
                </select>
              </Field>
            )}
            {(kind === 'timeline' || kind === 'matchstats') && withHighlights.length > 0 && (
              <Field label="Match">
                <select className={inputCls} value={matchId || withHighlights[withHighlights.length - 1].id} onChange={(e) => setMatchId(e.target.value)}>
                  {[...withHighlights].sort((a, b) => b.no - a.no).map((m) => <option key={m.id} value={m.id}>#{m.no} · {nameOf(m.home)} {m.hg}–{m.ag} {nameOf(m.away)}</option>)}
                </select>
              </Field>
            )}
            {kind === 'friendly' && confirmedFriendlies.length > 0 && (
              <Field label="Friendly">
                <select className={inputCls} value={friendlyId || confirmedFriendlies[0].id} onChange={(e) => setFriendlyId(e.target.value)}>
                  {confirmedFriendlies.map((f) => <option key={f.id} value={f.id}>{nameOf(f.home)} {f.hg}–{f.ag} {nameOf(f.away)}</option>)}
                </select>
              </Field>
            )}
            {(kind === 'profile' || kind === 'pcard') && (
              <Field label="Player">
                <select className={inputCls} value={playerId || table[0]?.id || ''} onChange={(e) => setPlayerId(e.target.value)}>
                  {data.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
            {(kind === 'h2h' || kind === 'matchup') && (
              <div className="grid grid-cols-2 gap-3">
                {[[pa || everyone[0]?.id, setPa, 'First player'], [pb || everyone[1]?.id, setPb, 'Second player']].map(([v, set, lab]) => (
                  <Field key={lab} label={lab}>
                    <select className={inputCls} value={v || ''} onChange={(e) => set(e.target.value)}>
                      {everyone.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </Field>
                ))}
              </div>
            )}
            {kind === 'fact' && facts.length > 0 && (
              <>
                <Field label="Fact">
                  <select className={inputCls} value={factId || facts[0].id} onChange={(e) => setFactId(e.target.value)}>
                    {Object.entries(FACT_KINDS).map(([k, t]) => (
                      <optgroup key={k} label={t}>{facts.filter((f) => f.kind === k).map((f) => <option key={f.id} value={f.id}>{f.tag ? `${f.tag} · ` : ''}{f.big} {f.label}</option>)}</optgroup>
                    ))}
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2 mt-2">
                  <button className={btnSecondary} onClick={() => setFactId(facts[Math.floor(Math.random() * facts.length)].id)}>Surprise me</button>
                  <button className={`${btnSecondary} gap-2`} onClick={downloadAll} disabled={Boolean(zipping)}><Download size={20} strokeWidth={1.75} /> {zipping ? `Drawing ${zipping} of ${facts.length}…` : `Download all ${facts.length} (zip)`}</button>
                </div>
              </>
            )}
            {(kind === 'preview' || kind === 'slotresults' || kind === 'digest') && (
              <Field label="Slot">
                <select className={inputCls} value={slot || (kind === 'digest' ? completeSlots(data.matches).at(-1) : kind === 'slotresults' ? Math.max(0, ...finals.map((m) => m.slot)) : nextSlot) || ''} onChange={(e) => setSlot(e.target.value)}>
                  {slots.map((s) => <option key={s} value={s}>Slot {s}</option>)}
                </select>
              </Field>
            )}
            {kind === 'rules' && (
              <div>
                <Field label="Card">
                  <select className={inputCls} value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
                    {ruleCards(data.players.length, data.config).map((r) => <option key={r.id} value={r.id}>{r.tab}</option>)}
                  </select>
                </Field>
                <button className={`${btnSecondary} gap-2 mt-3`} onClick={downloadRules} disabled={!!zipping}><Download size={20} strokeWidth={1.75} /> Download all {ruleCards(data.players.length, data.config).length} as zip</button>
              </div>
            )}
            {kind === 'award' && choices.length > 0 && (
              <Field label="Award">
                <select className={inputCls} value={awardId || choices[0].id} onChange={(e) => setAwardId(e.target.value)}>
                  {choices.map((c) => <option key={c.id} value={c.id}>{c.title}{c.kicker.startsWith('SLOT') || c.kicker.startsWith('CYCLE') ? ` · ${c.kicker.toLowerCase()}` : ''} · {c.name}</option>)}
                </select>
              </Field>
            )}
            {kind !== 'rules' && <div className="mt-4">
              <span className="label block mb-1">Size</span>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(FORMATS).map(([k, f]) => (
                  <button key={k} onClick={() => setFormat(k)} className={`display h-11 rounded-[2px] tracking-[0.08em] ${format === k ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{k === 'square' ? 'Square' : 'Story'}</button>
                ))}
              </div>
              <p className="text-ink-muted text-[13px] mt-1">{FORMATS[format].label}. Story fits WhatsApp and Instagram status.</p>
            </div>}
          </Card>
          <div className="flex flex-wrap gap-2">
            <button className={`${btnPrimary} gap-2`} onClick={share} disabled={!blob}><Share2 size={20} strokeWidth={1.75} /> Share</button>
            <button className={`${btnSecondary} gap-2`} onClick={download} disabled={!blob}><Download size={20} strokeWidth={1.75} /> Download PNG</button>
          </div>
          <Notice msg={msg} />
        </div>

        <div>
          {card ? (
            <canvas ref={canvasRef} className="border border-line w-full" style={{ maxWidth: fmt === 'square' ? 560 : 340, aspectRatio: `${FORMATS[fmt].w} / ${FORMATS[fmt].h}` }} aria-label="Share card preview" />
          ) : <Card><Empty>{emptyText}</Empty></Card>}
        </div>
      </div>
    </>
  )
}
