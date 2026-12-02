<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { LEAGUE_NAME, TEAM_NAME, leagueErrorMessage, nameError } from '@/lib/leagueRules'
import { createLeague } from '@/services/leagues'

const router = useRouter()
const leagueName = ref('')
const teamName = ref('')
const error = ref('')
const pending = ref(false)

async function submit() {
  error.value =
    nameError('Nom de la ligue', leagueName.value, LEAGUE_NAME) ??
    nameError("Nom de l'équipe", teamName.value, TEAM_NAME) ??
    ''
  if (error.value) return
  pending.value = true
  try {
    const id = await createLeague(leagueName.value.trim(), teamName.value.trim())
    await router.replace({ name: 'league', params: { id } })
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="space-y-6 lg:mx-auto lg:w-full lg:max-w-md">
    <RouterLink :to="{ name: 'my-leagues' }" class="text-sm text-muted">← Mes ligues</RouterLink>
    <h1 class="text-3xl">Créer une ligue</h1>

    <form class="space-y-4" @submit.prevent="submit">
      <label class="block space-y-1">
        <span class="text-sm text-muted">Nom de la ligue</span>
        <input v-model="leagueName" class="field" :maxlength="LEAGUE_NAME.max" required />
      </label>
      <label class="block space-y-1">
        <span class="text-sm text-muted">Nom de ton équipe</span>
        <input v-model="teamName" class="field" :maxlength="TEAM_NAME.max" required />
      </label>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <button class="btn-primary" :disabled="pending">Créer</button>
    </form>
  </div>
</template>
