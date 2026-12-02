<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { LEAGUE_STATUS_LABELS } from '@/lib/leagueRules'
import { fetchHonours } from '@/services/progress'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const auth = useAuthStore()
const leagues = useLeagueStore()
const honours = ref<Awaited<ReturnType<typeof fetchHonours>>>([])

onMounted(async () => {
  honours.value = await fetchHonours().catch(() => [])
})
</script>

<template>
  <div class="flex flex-1 flex-col gap-6">
    <h1 class="text-4xl">
      Salut <span class="text-reward">{{ auth.profile?.username ?? '…' }}</span>
    </h1>

    <RouterLink
      v-if="leagues.active"
      :to="{ name: 'league', params: { id: leagues.active.id } }"
      class="block space-y-1 rounded-xl border border-action bg-surface p-4"
    >
      <span class="block text-sm text-muted">Ligue active</span>
      <span class="block truncate font-display text-2xl font-black uppercase">{{ leagues.active.name }}</span>
      <span class="block text-sm text-muted">{{ LEAGUE_STATUS_LABELS[leagues.active.status] }} · ouvrir ›</span>
    </RouterLink>

    <section v-else class="space-y-3">
      <p class="rounded-xl bg-surface p-4 text-muted">
        Le vestiaire est vide. Crée une ligue ou rejoins celle d'un pote.
      </p>
      <RouterLink :to="{ name: 'league-create' }" class="btn-primary block text-center">Créer une ligue</RouterLink>
      <RouterLink :to="{ name: 'league-join' }" class="btn-secondary block text-center">Rejoindre avec un code</RouterLink>
    </section>

    <section v-if="honours.length" class="space-y-2">
      <h2 class="text-lg">Palmarès</h2>
      <ul class="space-y-2">
        <li v-for="honour in honours" :key="honour.id" class="flex items-center gap-3 rounded-xl border border-reward bg-surface p-3">
          <span class="text-2xl" aria-hidden="true">🏆</span>
          <span class="min-w-0">
            <span class="block truncate font-medium">Champion · {{ honour.leagues?.name }}</span>
            <span class="block text-sm text-muted">avec {{ honour.clubs?.name }}</span>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
