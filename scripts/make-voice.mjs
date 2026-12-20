// Records the recap voice-over. Reads every finished season (and the slot recaps of the live one) from the public database, works out each
// slide's spoken line (the same `say` text the recap uses), and has a text-to-speech service record the
// lines that have no clip yet. Clips land in public/voice/<hash>.mp3 with a manifest of their lengths.
//
//   ELEVENLABS_API_KEY=... VOICE_ID=... node scripts/make-voice.mjs [--dry] [--max-chars=9000] [--data=tables.json]
//
// --dry   list the lines and the character count, record nothing (do this first: every character is billed)
// A clip is named by the hash of its line, so unchanged lines are never recorded twice. Changing VOICE_ID
// (or the model below) re-records everything, because the manifest remembers which voice made the clips.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ceremonySlides, completeSlots, computeProgress, computeRecap, leagueSlides, recapSlides, slotSlides } from '../src/lib/fun.js'
import { collectGames, yearRecapSlides, yearsWithGames } from '../src/lib/yearRecap.js'
import { clipSeconds, hashLine } from '../src/lib/voice.js'

const SUPABASE = process.env.VITE_SUPABASE_URL || 'https://fmssuretmkbmsxllkooa.supabase.co'
const ANON = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_G-qsmILJHfYv8Fgqf3pjIA_vugidqqs' // public by design, read-only
// PROVIDER=groq records with Groq's Orpheus model (VOICE_ID is the voice name, e.g. autumn; needs ffmpeg and GROQ_API_KEY).
const GROQ = process.env.PROVIDER === 'groq'
const SPEED = 1.1 // a touch faster than the default read (Groq only)
const MODEL = GROQ ? 'canopylabs/orpheus-v1-english' : 'eleven_v3' // the most human-sounding model; takes natural pauses and tone from the punctuation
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
    get('matches', 'select=id,season_id,match_no,slot,cycle,home_entry_id,away_entry_id,home_goals,away_goals,status,forfeit,approved_at'),
    get('predictions', 'select=player_id,match_id,home_goals,away_goals,points,match:matches!inner(season_id)'),
  ])
  const entry = new Map(entries.map((e) => [e.id, e]))
  return seasons.filter((s) => s.status !== 'upcoming').map((season) => ({
    season,
    players: entries.filter((e) => e.season_id === season.id).map((e) => ({ id: e.player.id, name: e.player.name })),
    // A saved data file from before this column was read has finals only.
    all: matches.filter((m) => m.season_id === season.id).map((m) => ({ id: m.id, no: m.match_no, slot: m.slot, cycle: m.cycle, status: m.status ?? 'final', forfeit: m.forfeit ?? null, playedAt: m.approved_at ?? null, home: entry.get(m.home_entry_id).player.id, away: entry.get(m.away_entry_id).player.id, hg: m.home_goals, ag: m.away_goals })),
    predictions: preds.filter((x) => x.match.season_id === season.id).map((x) => ({ playerId: x.player_id, matchId: x.match_id, hg: x.home_goals, ag: x.away_goals, points: x.points })),
  }))
}

// v3 reads [tags] as acting directions. The tag comes from the slide colour; the hash is of the plain line.
const STYLE = 3 // bump when the tags below change, so every clip is re-recorded
const TAGS = GROQ ? { blue: '', lime: '[cheerful]', red: '', dark: '' } : { blue: '', lime: '[warmly]', red: '', dark: '' } // kept light on purpose: a natural read, not a performance
const lines = new Map() // hash -> { text, tone }
const seasonsData = await history()
for (const { season, players, all: everything, predictions } of seasonsData) {
  const matches = everything.filter((m) => m.status === 'final')
  if (!matches.length) continue
  const all = completeSlots(everything).flatMap((slot) => slotSlides(players, matches, slot, season.name, predictions))
  if (season.status === 'finished') {
    const progress = computeProgress(players, matches)
    all.push(...leagueSlides(players, matches, season.name, progress), ...computeRecap(players, matches, predictions).flatMap((rec) => recapSlides(rec, season.name, progress)), ...ceremonySlides(players, matches, season.name))
  }
  for (const s of all) if (s.say) lines.set(hashLine(s.say), { text: s.say, tone: s.tone })
}

// The yearly recap: every calendar year that has games, league and friendlies together (a saved file may lack friendlies).
{
  const friendlyRows = (await get('friendlies', 'select=id,home_id,away_id,home_goals,away_goals,status,created_at').catch(() => [])) || []
  const hist = seasonsData.map((h) => ({ season: h.season, players: h.players, matches: h.all.filter((m) => m.status === 'final') }))
  const games = collectGames(hist, friendlyRows.map((f) => ({ id: f.id, home: f.home_id, away: f.away_id, hg: f.home_goals, ag: f.away_goals, status: f.status, createdAt: f.created_at })))
  const names = new Map(seasonsData.flatMap((h) => h.players.map((p) => [p.id, p.name])))
  for (const year of yearsWithGames(games)) for (const s of yearRecapSlides(games, year, (id) => names.get(id) ?? '?', hist)) if (s.say) lines.set(hashLine(s.say), { text: s.say, tone: s.tone })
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
if (GROQ && !process.env.GROQ_API_KEY) throw new Error('Set GROQ_API_KEY.')
if (chars > maxChars) throw new Error(`${chars} characters is over --max-chars=${maxChars}. Nothing was recorded.`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// One recording, as mp3 bytes. Throws { stop: true } when a daily limit is hit, so the rest can be done tomorrow.
async function record(text, tone) {
  const input = `${TAGS[tone] || ''} ${text}`.trim()
  if (!GROQ) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY || '', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input, model_id: MODEL, voice_settings: { stability: 0.5 } }),
    })
    if (!r.ok) throw new Error(`Recording failed (${r.status}) on: ${text}\n${await r.text()}`)
    return Buffer.from(await r.arrayBuffer())
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY || ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, voice: voiceId, input, response_format: 'wav', speed: SPEED }),
    })
    if (r.status === 429) {
      const body = await r.text(), wait = Number(r.headers.get('retry-after')) || 0
      if (/per day|TPD|RPD/i.test(body) || wait > 120) throw Object.assign(new Error('Daily limit reached.'), { stop: true })
      await sleep((wait || 20) * 1000); continue
    }
    if (r.status >= 500) { await sleep(3000 * (attempt + 1)); continue } // Groq hiccup: wait and try the line again
    if (!r.ok) throw new Error(`Recording failed (${r.status}) on: ${text}\n${await r.text()}`)
    const wav = Buffer.from(await r.arrayBuffer())
    const f = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-ar', '44100', '-ac', '1', '-b:a', '64k', '-f', 'mp3', 'pipe:1'], { input: wav, maxBuffer: 1 << 26 })
    if (f.status !== 0) throw new Error(`ffmpeg failed: ${f.stderr}`)
    return f.stdout
  }
  throw Object.assign(new Error('Rate limited, try again in a few minutes.'), { stop: true })
}

for (const [h, { text, tone }] of todo) {
  let buf
  try { buf = await record(text, tone) } catch (e) {
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))
    if (e.stop) { console.log(`${e.message} ${Object.keys(manifest.clips).length} of ${lines.size} lines are done. Run it again later to carry on.`); process.exit(0) }
    throw e
  }
  fs.writeFileSync(path.join(dir, `${h}.mp3`), buf)
  manifest.clips[h] = Math.round(clipSeconds(buf.length) * 100) / 100
  console.log(`  ${manifest.clips[h]}s  ${text}`)
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest))
console.log('Done.')
