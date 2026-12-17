// Vercel serverless function: reads a post-match "highlights" screenshot with Claude vision and returns the
// score, goal times and match stats as JSON. It never writes to the database and holds no database key.
// Needs ONE key in Vercel's environment variables: OPENROUTER_API_KEY (free vision models work) or ANTHROPIC_API_KEY.
// If both are set, OpenRouter is used. Optional model overrides: OPENROUTER_MODEL, HIGHLIGHTS_MODEL.
// A valid player PIN is required first (checked through the public verify_player function), so a stranger
// cannot spend your credit by calling this URL.

const MODEL = process.env.HIGHLIGHTS_MODEL || 'claude-sonnet-5-5'
// Tried in turn: a model that is rate-limited, out of credit or answers without JSON falls through to the next.
// Tested on three mock screens and one real photo: qwen4-35b-a3b (paid, about $0.0001 a picture, 2-3 s) and
// nemotron-3.5-super-vl (free, about 11 s) read everything correctly; the free Gemma models were 429 at the time.
const OR_MODELS = [process.env.OPENROUTER_MODEL, 'qwen/qwen4-35b-a3b', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'].filter(Boolean)

// A slow free model can take 15 s or more; Vercel's default limit is 10 s.
export const config = { maxDuration: 60 }
const MAX_B64 = 1_500_000 // about 1.1 MB of JPEG, the browser shrinks every picture well below this

const PROMPT = `This is a photo or screenshot of an EA SPORTS FC / FIFA post-match screen (results, stats table, or events list).
Reply with ONLY one JSON object, no prose, in this exact shape:
{
 "left":  {"team": string|null, "goals": number|null},
 "right": {"team": string|null, "goals": number|null},
 "scorers": [{"side": "left"|"right", "minute": number, "player": string|null, "ownGoal": boolean}],
 "stats": {
   "left":  {"possession": number|null, "shots": number|null, "shotsOnTarget": number|null, "passes": number|null, "tackles": number|null, "tacklesWon": number|null, "dribbles": number|null, "interceptions": number|null, "fouls": number|null, "offsides": number|null, "corners": number|null, "saves": number|null, "xg": number|null, "dribbleSuccess": number|null, "shotAccuracy": number|null, "passAccuracy": number|null},
   "right": {same keys}
 },
 "rows": [{"label": string, "left": number|null, "right": number|null}],
 "confidence": "high"|"medium"|"low"
}
"rows" lists EVERY labelled row of the stats table on screen, exactly as printed, in order, whatever the tab (Summary, Possession, Shooting, Passing, Defending, ...), e.g. {"label":"Key Pass","left":13,"right":0}. Include percentages as plain numbers. Skip section headings (like "STYLE") and rows with no numbers.
How to read a stats table: each row is  [left number]  [LABEL]  [right number]  on ONE horizontal line. Work row by row. Take a number only from the row whose printed label matches the stat; never use the number from the row above or below, even when a coloured bar is drawn nearby. Only fill a stat if its exact label is on screen:
 possession = "Possession %"; shots = "Shots"; shotsOnTarget = "Shots on Target"; passes = "Passes" or "Total Passes"; tackles = "Tackles"; tacklesWon = "Tackles Won"; dribbles = "Dribbles" (a count); interceptions = "Interceptions"; fouls = "Fouls" or "Fouls Committed"; offsides = "Offsides"; corners = "Corners"; saves = "Saves"; xg = "Expected Goals".
Ignore "Ball Recovery Time", free kicks and penalty kicks. The big circles show percentages: "Dribble Success Rate" -> dribbleSuccess, "Shot Accuracy" -> shotAccuracy, "Pass Accuracy" -> passAccuracy (left circle = left team).
Left/right is where the team is drawn on screen. A goal minute like 45+2 is 47. Use null for anything you cannot read; never guess. If this is not a football match screen, return {"error":"not a match screen"}.`

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const orKey = process.env.OPENROUTER_API_KEY, key = process.env.ANTHROPIC_API_KEY
  if (!orKey && !key) return res.status(503).json({ error: 'The screenshot reader is not switched on yet. Type the score instead.' })
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const { playerId, pin, image } = body
  if (!playerId || !pin || typeof image !== 'string' || image.length > MAX_B64) return res.status(400).json({ error: 'Missing or oversized picture.' })

  // Check the PIN with the public key; the same function the site itself calls.
  const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anon) return res.status(503).json({ error: 'Server is not configured.' })
  const who = await fetch(`${url}/rest/v1/rpc/verify_player`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${anon}` },
    body: JSON.stringify({ p_player: playerId, p_pin: pin }),
  }).then((r) => r.json()).catch(() => null)
  if (!who?.ok) return res.status(401).json({ error: who?.error || 'Wrong PIN' })

  let text = ''
  if (orKey) {
    for (const model of OR_MODELS) {
      const ai = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${orKey}` },
        body: JSON.stringify({ model, max_tokens: 3000, temperature: 0, messages: [{ role: 'user', content: [
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}` } },
          { type: 'text', text: PROMPT },
        ] }] }),
      }).then((r) => r.json()).catch(() => null)
      text = ai?.choices?.[0]?.message?.content || ''
      if (/\{[\s\S]*\}/.test(text)) break // got something that looks like JSON; otherwise try the next model
    }
    if (!text) return res.status(429).json({ error: 'The free reader is busy right now. Try again in a minute, or type the score.' })
  } else {
    const ai = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1200, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
        { type: 'text', text: PROMPT },
      ] }] }),
    }).then((r) => r.json()).catch(() => null)
    text = ai?.content?.find((c) => c.type === 'text')?.text || ''
  }
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) return res.status(502).json({ error: 'Could not read that picture. Try a clearer screenshot or type the score.' })
  try { return res.status(200).json({ reading: JSON.parse(match[0]) }) } catch { return res.status(502).json({ error: 'The reader gave an unreadable answer. Try again.' }) }
}
