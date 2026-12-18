// Records the recap voice-over. Reads every finished season from the public database, works out each
// slide's spoken line (the same `say` text the recap uses), and has a text-to-speech service record the
// lines that have no clip yet. Clips land in public/voice/<hash>.mp3 with a manifest of their lengths.
//
//   ELEVENLABS_API_KEY=... VOICE_ID=... node scripts/make-voice.mjs [--dry] [--max-chars=9000] [--data=tables.json]
//
// --dry   list the lines and the character count, record nothing (do this first: every character is billed)
// A clip is named by the hash of its line, so unchanged lines are never recorded twice. Changing VOICE_ID
// (or the model below) re-records everything, because the manifest remembers which voice made the clips.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeProgress, computeRecap, leagueSlides, recapSlides } from '../src/lib/fun.js'
import { clipSeconds, hashLine } from '../src/lib/voice.js'

const SUPABASE = process.env.VITE_SUPABASE_URL || 'https://fmssuretmkbmsxllkooa.supabase.co'
const ANON = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_G-qsmILJHfYv8Fgqf3pjIA_vugidqqs' // public by design, read-only
const MODEL = 'eleven_v3' // the most human-sounding model; takes natural pauses and tone from the punctuation
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'voice')
const dry = process.argv.includes('--dry')
const maxChars = Number((process.argv.find((a) => a.startsWith('--max-chars=')) || '').split('=')[1]) || 9000
const voiceId = process.env.VOICE_ID

const dataFile = (process.argv.find((a) => a.startsWith('--data=')) || '').split('=')[1] // optional: a saved copy of the four tables, for when the database is not reachable
const saved = dataFile ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : null
const get = async (table, query) => {
  if (saved) return saved[table]
  const r = await fetch(`${SUPABASE}/rest/v1/${table}?${query}`, { headers: { apikey: ANON } })
  if (!r.ok) throw new Error(`${table}: ${r.status}`)
  return r.json()
}

// Same shape as loadHistory in src/lib/data.js.
async function history() {
  const [seasons, entries, matches, preds] = await Promise.all([
    get('seasons', 'select=id,name,status,created_at&order=created_at'),
    get('entries', 'select=id,season_id,player:players(id,name)'),
    get('matches', 'select=id,season_id,match_no,slot,cycle,home_entry_id,away_entry_id,home_goals,away_goals&status=eq.final'),
    get('predictions', 'select=player_id,match_id,home_goals,away_goals,points,match:matches!inner(season_id)'),
  ])
  const entry = new Map(entries.map((e) => [e.id, e]))
  return seasons.filter((s) => s.status === 'finished').map((season) => ({
    season,
    players: entries.filter((e) => e.season_id === season.id).map((e) => ({ id: e.player.id, name: e.player.name })),
    matches: matches.filter((m) => m.season_id === season.id).map((m) => ({ id: m.id, no: m.match_no, slot: m.slot, cycle: m.cycle, home: entry.get(m.home_entry_id).player.id, away: entry.get(m.away_entry_id).player.id, hg: m.home_goals, ag: m.away_goals })),
    predictions: preds.filter((x) => x.match.season_id === season.id).map((x) => ({ playerId: x.player_id, matchId: x.match_id, hg: x.home_goals, ag: x.away_goals, points: x.points })),
  }))
}

// v3 reads [tags] as acting directions. The tag comes from the slide colour; the hash is of the plain line.
const STYLE = 3 // bump when the tags below change, so every clip is re-recorded
const TAGS = { blue: '', lime: '[warmly]', red: '', dark: '' } // kept light on purpose: a natural read, not a performance
const lines = new Map() // hash -> { text, tone }
for (const { season, players, matches, predictions } of await history()) {
  if (!matches.length) continue
  const progress = computeProgress(players, matches)
  const all = [...leagueSlides(players, matches, season.name, progress), ...computeRecap(players, matches, predictions).flatMap((rec) => recapSlides(rec, season.name, progress))]
  for (const s of all) if (s.say) lines.set(hashLine(s.say), { text: s.say, tone: s.tone })
}

fs.mkdirSync(dir, { recursive: true })
const manifestPath = path.join(dir, 'manifest.json')
let manifest = { voice: voiceId, model: MODEL, style: STYLE, clips: {} }
if (fs.existsSync(manifestPath)) {
  const old = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  if (old.voice === voiceId && old.model === MODEL && old.style === STYLE) manifest = old
  else console.log('Different voice or model from the saved clips: recording everything again.')
}
const todo = [...lines].filter(([h]) => !manifest.clips[h] || !fs.existsSync(path.join(dir, `${h}.mp3`)))
const chars = todo.reduce((t, [, l]) => t + l.text.length + (TAGS[l.tone] || '').length + 1, 0)
console.log(`${lines.size} lines, ${todo.length} to record, ${chars} characters.`)
if (dry) { for (const [, l] of todo) console.log('  ' + l.text); process.exit(0) }
if (!voiceId) throw new Error('Set VOICE_ID.')
if (chars > maxChars) throw new Error(`${chars} characters is over --max-chars=${maxChars}. Nothing was recorded.`)

for (const [h, { text, tone }] of todo) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY || '', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `${TAGS[tone] || ''} ${text}`.trim(), model_id: MODEL, voice_settings: { stability: 0.5 } }),
  })
  if (!r.ok) { fs.writeFileSync(manifestPath, JSON.stringify(manifest)); throw new Error(`Recording failed (${r.status}) on: ${text}\n${await r.text()}`) }
  const buf = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(path.join(dir, `${h}.mp3`), buf)
  manifest.clips[h] = Math.round(clipSeconds(buf.length) * 100) / 100
  console.log(`  ${manifest.clips[h]}s  ${text}`)
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest))
console.log('Done.')
