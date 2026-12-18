// Delivers web push notifications. Called only by the database (a shared secret in the x-push-secret header),
// with { messages: [{ player, kind, title, body, url }] }. It looks up each player's registered devices that asked for
// that kind of message, signs and encrypts the push with the VAPID key, and removes devices that no longer exist.
//
// Its settings (secret, vapid_public, vapid_private, vapid_subject) live in the private push_settings table, which
// only the service role can read. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const KINDS = new Set(['slot', 'challenge', 'banter', 'deadline'])
const MAX_MESSAGES = 300

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

let cfg: Record<string, string> | null = null
async function config() {
  if (cfg) return cfg
  const { data } = await db.from('push_settings').select('key,value')
  const c = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]))
  if (!c.secret || !c.vapid_public || !c.vapid_private || !c.vapid_subject) throw new Error('push_settings is incomplete')
  webpush.setVapidDetails(c.vapid_subject, c.vapid_public, c.vapid_private)
  return (cfg = c)
}

const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n)

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  let c: Record<string, string>
  try { c = await config() } catch { return new Response('Not configured', { status: 503 }) }
  if (req.headers.get('x-push-secret') !== c.secret) return new Response('Unauthorized', { status: 401 })
  let messages: any[]
  try { messages = (await req.json()).messages } catch { return new Response('Bad request', { status: 400 }) }
  if (!Array.isArray(messages)) return new Response('Bad request', { status: 400 })

  let sent = 0, gone = 0, failed = 0
  for (const m of messages.slice(0, MAX_MESSAGES)) {
    if (!m || typeof m.player !== 'string' || !KINDS.has(m.kind)) continue
    const url = typeof m.url === 'string' && m.url.startsWith('/') ? m.url : '/'
    const payload = JSON.stringify({ title: clip(m.title, 80), body: clip(m.body, 160), url, tag: m.kind })
    const { data: subs } = await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('player_id', m.player).contains('kinds', [m.kind])
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12 })
        sent++
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) { gone++; await db.from('push_subscriptions').delete().eq('id', s.id) } else failed++
      }
    }
  }
  return Response.json({ sent, gone, failed })
})
