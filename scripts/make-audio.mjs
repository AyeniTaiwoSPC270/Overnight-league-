// Generates the recap soundtrack and sound effects with ElevenLabs, saved as plain mp3 files in public/audio/.
//
//   ELEVENLABS_API_KEY=... node scripts/make-audio.mjs [--dry] [--force]
//
// One looping instrumental per slide colour (music API) and a few effects (sound-effects API).
// Files that already exist are skipped unless --force. The page loads public/audio/manifest.json and falls
// back to the built-in synth soundtrack for anything missing, so a partial run is safe.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio')
const dry = process.argv.includes('--dry'), force = process.argv.includes('--force')
const key = process.env.ELEVENLABS_API_KEY || ''

// Music: 30 s each, instrumental, built to loop under a voice-over.
const MUSIC = {
  blue: 'Warm, modern, upbeat pop-electronic instrumental for a football season recap video. About 110 BPM, soft punchy drums, round bass, shimmering synth chords, a little groove. Friendly and confident, like a streaming-app year-in-review. No vocals, steady energy so a narrator can talk over it.',
  lime: 'Triumphant, celebratory afrobeats-meets-pop instrumental for a champion moment. About 112 BPM, bright brass stabs, bouncy percussion, big uplifting chords, party energy. No vocals, leaves room for a narrator.',
  red: 'Tense, moody trap-style instrumental for a painful defeat moment. About 100 BPM, deep 808 bass, sparse dark piano, slow heavy hits, a hint of dramatic humour. No vocals, leaves room for a narrator.',
  dark: 'Calm, cinematic late-night lo-fi electronic instrumental, spacious pads, soft pulsing bass, gentle mid-tempo drums, reflective and slightly mysterious. No vocals, quiet enough to talk over.',
}
// Effects: [prompt, seconds]
const SFX = {
  whoosh: ['Fast cinematic whoosh transition, short and clean', 1],
  boom: ['Deep punchy sub-bass impact hit with short tail', 1.5],
  cheer: ['Stadium crowd erupting in a big cheer and applause, short', 3],
}

fs.mkdirSync(dir, { recursive: true })
const manifestPath = path.join(dir, 'manifest.json')
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { music: {}, sfx: {} }
const jobs = [
  ...Object.entries(MUSIC).map(([name, prompt]) => ({ kind: 'music', name, file: `music-${name}.mp3`, url: 'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', body: { prompt, music_length_ms: 30000, force_instrumental: true } })),
  ...Object.entries(SFX).map(([name, [text, sec]]) => ({ kind: 'sfx', name, file: `sfx-${name}.mp3`, url: 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', body: { text, duration_seconds: sec, prompt_influence: 0.6 } })),
]
const todo = jobs.filter((j) => force || !fs.existsSync(path.join(dir, j.file)))
console.log(`${jobs.length} files, ${todo.length} to make.`)
if (dry) { for (const j of todo) console.log(`  ${j.file}  ${j.body.prompt || j.body.text}`); process.exit(0) }
if (!key) throw new Error('Set ELEVENLABS_API_KEY.')

for (const j of todo) {
  const r = await fetch(j.url, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(j.body) })
  if (r.status === 402 && j.kind === 'music') { console.log(`  skipped ${j.file}: the music API needs a paid ElevenLabs plan (the built-in synth music stays).`); continue }
  if (!r.ok) { fs.writeFileSync(manifestPath, JSON.stringify(manifest)); throw new Error(`${j.file} failed (${r.status}): ${await r.text()}`) }
  fs.writeFileSync(path.join(dir, j.file), Buffer.from(await r.arrayBuffer()))
  manifest[j.kind][j.name] = `/audio/${j.file}`
  console.log('  made', j.file)
}
for (const j of jobs) if (fs.existsSync(path.join(dir, j.file))) manifest[j.kind][j.name] = `/audio/${j.file}`
fs.writeFileSync(manifestPath, JSON.stringify(manifest))
console.log('Done.')
