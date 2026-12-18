// Lists female English voices from the ElevenLabs voice library with a preview link for each, so you can
// listen and pick one. Then add the one you like to your account and record with it:
//
//   ELEVENLABS_API_KEY=... node scripts/find-voices.mjs [--search="energetic social media"]
//   ELEVENLABS_API_KEY=... node scripts/find-voices.mjs --add=<public_owner_id>:<voice_id>
//   ELEVENLABS_API_KEY=... VOICE_ID=<voice_id> npm run voice
const key = process.env.ELEVENLABS_API_KEY || ''
if (!key) throw new Error('Set ELEVENLABS_API_KEY.')
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=')
const H = { 'xi-api-key': key }

const add = arg('add')
if (add) {
  const [owner, id] = add.split(':')
  const r = await fetch(`https://api.elevenlabs.io/v1/voices/add/${owner}/${id}`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ new_name: 'Overnight League narrator' }) })
  console.log(r.ok ? `Added. Use VOICE_ID=${(await r.json()).voice_id}` : `Failed (${r.status}): ${await r.text()}`)
  process.exit(r.ok ? 0 : 1)
}
const q = new URLSearchParams({ gender: 'female', language: 'en', page_size: '30', sort: 'trending', ...(arg('search') ? { search: arg('search') } : { use_cases: 'social_media' }) })
const r = await fetch(`https://api.elevenlabs.io/v1/shared-voices?${q}`, { headers: H })
if (!r.ok) throw new Error(`${r.status}: ${await r.text()}`)
for (const v of (await r.json()).voices) {
  console.log(`${v.name} · ${[v.accent, v.age, v.descriptive].filter(Boolean).join(', ')}\n  ${v.preview_url}\n  add: --add=${v.public_owner_id}:${v.voice_id}\n`)
}
