<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { INVITE_CODE_LENGTH, TEAM_NAME, leagueErrorMessage, nameError } from '@/lib/leagueRules'
import { joinLeague } from '@/services/leagues'

const route = useRoute()
const router = useRouter()
const code = ref(typeof route.query.code === 'string' ? route.query.code.toUpperCase() : '')
const teamName = ref('')
const error = ref('')
const pending = ref(false)

async function submit() {
  error.value = nameError("Nom de l'équipe", teamName.value, TEAM_NAME) ?? ''
  if (error.value) return
  pending.value = true
  try {
    const id = await joinLeague(code.value.trim(), teamName.value.trim())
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
    <h1 class="text-3xl">Rejoindre une ligue</h1>

    <form class="space-y-4" @submit.prevent="submit">
      <label class="block space-y-1">
        <span class="text-sm text-muted">Code d'invitation</span>
        <input
          v-model.trim="code"
          class="field font-display tracking-[0.3em] uppercase"
          :maxlength="INVITE_CODE_LENGTH"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          required
        />
      </label>
      <label class="block space-y-1">
        <span class="text-sm text-muted">Nom de ton équipe</span>
        <input v-model="teamName" class="field" :maxlength="TEAM_NAME.max" required />
      </label>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <button class="btn-primary" :disabled="pending">Rejoindre</button>
    </form>
  </div>
</template>
