<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { authErrorMessage } from '@/lib/authErrors'
import { LEAGUE_STATUS_LABELS } from '@/lib/leagueRules'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const auth = useAuthStore()
const leagues = useLeagueStore()
const router = useRouter()
const error = ref('')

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
  <div class="flex flex-1 flex-col gap-6 lg:max-w-2xl">
    <h1 class="text-3xl">
      Mon compte <span class="text-reward">{{ auth.profile?.username }}</span>
    </h1>
    <section class="space-y-2">
      <h2 class="text-lg">Mes ligues</h2>
      <ul v-if="leagues.mine.length" class="space-y-2">
        <li v-for="league in leagues.mine" :key="league.id">
          <RouterLink
            :to="{ name: 'league', params: { id: league.id } }"
            class="flex items-center justify-between gap-3 rounded-xl border bg-surface p-4"
            :class="league.id === leagues.active?.id ? 'border-action' : 'border-line'"
          >
            <span class="min-w-0">
              <span class="block truncate font-medium">{{ league.name }}</span>
              <span class="block text-sm text-muted">{{ LEAGUE_STATUS_LABELS[league.status] }}</span>
            </span>
            <span class="text-sm text-muted">{{ league.teams.length }} équipe{{ league.teams.length > 1 ? 's' : '' }}</span>
          </RouterLink>
        </li>
      </ul>
      <p v-else class="rounded-xl bg-surface p-4 text-muted">
        Le vestiaire est vide. Crée une ligue ou rejoins celle d'un pote.
      </p>
    </section>

    <div class="space-y-3">
      <RouterLink :to="{ name: 'league-create' }" class="btn-primary block text-center">Créer une ligue</RouterLink>
      <RouterLink :to="{ name: 'league-join' }" class="btn-secondary block text-center">Rejoindre avec un code</RouterLink>
    </div>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>

    <button class="btn-secondary mt-auto" @click="logout">Se déconnecter</button>
  </div>
</template>
