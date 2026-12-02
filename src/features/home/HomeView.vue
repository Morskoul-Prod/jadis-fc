<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { authErrorMessage } from '@/lib/authErrors'
import { LEAGUE_STATUS_LABELS } from '@/lib/leagueRules'
import { useAuthStore } from '@/stores/auth'
import { fetchHonours } from '@/services/progress'
import { useLeagueStore } from '@/stores/league'

const auth = useAuthStore()
const leagues = useLeagueStore()
const router = useRouter()
const error = ref('')
const loading = ref(true)
const honours = ref<Awaited<ReturnType<typeof fetchHonours>>>([])

onMounted(async () => {
  try {
    await Promise.all([auth.loadProfile(), leagues.loadMine()])
    honours.value = await fetchHonours()
  } catch {
    error.value = 'Impossible de charger tes données.'
  } finally {
    loading.value = false
  }
})

async function logout() {
  try {
    await auth.signOut()
    leagues.reset()
    await router.push({ name: 'login' })
  } catch (e) {
    error.value = authErrorMessage(e)
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-6">
    <h1 class="text-4xl">
      Salut <span class="text-reward">{{ auth.profile?.username ?? '…' }}</span>
    </h1>

    <section class="space-y-2">
      <h2 class="text-lg">Mes ligues</h2>
      <p v-if="loading" class="text-muted">Chargement…</p>
      <ul v-else-if="leagues.mine.length" class="space-y-2">
        <li v-for="league in leagues.mine" :key="league.id">
          <RouterLink
            :to="{ name: 'league', params: { id: league.id } }"
            class="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4"
          >
            <span class="min-w-0">
              <span class="block truncate font-medium">{{ league.name }}</span>
              <span class="block text-sm text-muted">{{ LEAGUE_STATUS_LABELS[league.status] }}</span>
            </span>
            <span class="text-sm text-muted">{{ league.teams.length }} équipe{{ league.teams.length > 1 ? 's' : '' }}</span>
          </RouterLink>
        </li>
      </ul>
      <p v-else-if="!error" class="rounded-xl bg-surface p-4 text-muted">
        Le vestiaire est vide. Crée une ligue ou rejoins celle d'un pote.
      </p>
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

    <div class="space-y-3">
      <RouterLink :to="{ name: 'album' }" class="btn-secondary block text-center">Mon album</RouterLink>
      <RouterLink :to="{ name: 'league-create' }" class="btn-primary block text-center">Créer une ligue</RouterLink>
      <RouterLink :to="{ name: 'league-join' }" class="btn-secondary block text-center">Rejoindre avec un code</RouterLink>
    </div>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>

    <button class="btn-secondary mt-auto" @click="logout">Se déconnecter</button>
  </div>
</template>
