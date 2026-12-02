<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import LogoPicker from '@/features/league/LogoPicker.vue'
import { leagueErrorMessage } from '@/lib/leagueRules'
import { chooseLogo } from '@/services/leagues'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const leagues = useLeagueStore()
const loading = ref(true)
const pending = ref(false)
const error = ref('')

const myTeam = computed(() =>
  leagues.current?.id === props.id ? leagues.current.teams.find((t) => t.manager_id === auth.session?.user.id) : undefined,
)
const logos = computed(() => leagues.logos.filter((l) => l.club_id === myTeam.value?.club_id))
const selected = computed(() => (myTeam.value ? (leagues.logoOf(myTeam.value)?.id ?? null) : null))

async function load() {
  try {
    await leagues.load(props.id)
  } catch {
    error.value = 'Impossible de charger ton équipe.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function choose(logoId: string) {
  error.value = ''
  pending.value = true
  try {
    await chooseLogo(props.id, logoId)
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    await load()
    pending.value = false
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-4 lg:max-w-2xl">
    <h1 class="text-3xl">Mon logo</h1>
    <p class="text-sm text-muted">Le logo n'a aucun effet sur le jeu : change-le quand tu veux, même en pleine saison.</p>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!logos.length" class="rounded-xl bg-surface p-4 text-muted">Aucun logo disponible pour ton club.</p>
    <LogoPicker v-else :logos="logos" :selected-id="selected" :disabled="pending" @choose="choose" />
  </div>
</template>
