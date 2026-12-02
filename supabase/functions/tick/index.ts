// Edge Function déclenchée par pg_cron (toutes les 5 minutes) : matchs et tirages dus.
// Appelée sans connexion (verify_jwt désactivé dans config.toml) : elle exige le secret partagé,
// qui vit dans le vault de la base et se vérifie par verify_cron_secret.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { tick } from '../_shared/jobs/tick.ts'

Deno.serve(async (request) => {
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const { data: allowed } = await client.rpc('verify_cron_secret', { candidate: request.headers.get('x-cron-secret') ?? '' })
  if (allowed !== true) return new Response('forbidden', { status: 403 })

  const report = await tick(client as never)
  return Response.json(report, { status: report.errors.length ? 500 : 200 })
})
