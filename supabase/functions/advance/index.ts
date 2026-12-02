// Mode test : le créateur d'une ligue fait avancer le jeu sans attendre le calendrier réel.
// La base vérifie qu'il est le créateur et que le mode test est actif (advance_league), puis on traite la ligue.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { tick } from '../_shared/jobs/tick.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const authorization = request.headers.get('Authorization')
  if (!authorization) return reply({ error: 'not_authenticated' }, 401)

  const { league } = await request.json().catch(() => ({}))
  if (typeof league !== 'string') return reply({ error: 'bad_request' }, 400)

  const url = Deno.env.get('SUPABASE_URL')!
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } })
  const { error } = await asUser.rpc('advance_league', { target_league: league })
  if (error) return reply({ error: error.message }, 400)

  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const report = await tick(service as never, new Date(), league)
  return reply(report, report.errors.length ? 500 : 200)
})
