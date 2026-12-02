// Edge Function déclenchée par pg_cron (toutes les 5 minutes) : tirages et matchs dus.
// Protégée par un secret partagé ; la clé de service ne sort jamais du serveur.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { tick } from '../_shared/jobs/tick.ts'

Deno.serve(async (request) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || request.headers.get('x-cron-secret') !== secret) {
    return new Response('forbidden', { status: 403 })
  }
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const report = await tick(client as never)
  return Response.json(report, { status: report.errors.length ? 500 : 200 })
})
