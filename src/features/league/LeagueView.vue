<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { LEAGUE_SIZE, LEAGUE_STATUS_LABELS, leagueErrorMessage, startBlocker } from '@/lib/leagueRules'
import { chooseClub, startSeason } from '@/services/leagues'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'
import ClubBadge from './ClubBadge.vue'
import ClubPicker from './ClubPicker.vue'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const leagues = useLeagueStore()
const league = computed(() => (leagues.current?.id === props.id ? leagues.current : null))
const userId = computed(() => auth.session?.user.id)
const myTeam = computed(() => league.value?.teams.find((team) => team.manager_id === userId.value))
const clubById = computed(() => new Map(leagues.clubs.map((club) => [club.id, club])))
const teamsByClub = computed(() => {
  const byClub = new Map<string, string[]>()
  for (const team of league.value?.teams ?? []) {
    if (team.club_id) byClub.set(team.club_id, [...(byClub.get(team.club_id) ?? []), team.name])
  }
  return byClub
})
const blocker = computed(() => startBlocker(league.value?.teams ?? []))
const loading = ref(true)
const pending = ref(false)
const error = ref('')
const actionError = ref('')
const feedback = ref('')

async function refresh() {
  error.value = ''
  try {
    await leagues.load(props.id)
  } catch {
    error.value = 'Impossible de charger la ligue.'
  } finally {
    loading.value = false
  }
}

// Sur mobile, on revient souvent sur l'app : on recharge à ce moment-là.
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}

watch(() => props.id, refresh, { immediate: true })
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible))

/** Exécute une action puis recharge, même en cas d'échec : l'état a pu changer entre-temps. */
async function act(action: () => Promise<void>) {
  actionError.value = ''
  pending.value = true
  try {
    await action()
  } catch (e) {
    actionError.value = leagueErrorMessage(e)
  } finally {
    await refresh()
    pending.value = false
  }
}

const choose = (clubId: string) => act(() => chooseClub(props.id, clubId))

function launch() {
  if (confirm('Lancer la saison ? Plus personne ne pourra rejoindre ni changer de club.')) {
    act(() => startSeason(props.id))
  }
}

async function invite() {
  if (!league.value) return
  const url = `${location.origin}/rejoindre?code=${league.value.invite_code}`
  feedback.value = ''
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Jadis FC', text: `Rejoins ma ligue « ${league.value.name} »`, url })
    } else {
      await navigator.clipboard.writeText(url)
      feedback.value = 'Lien copié.'
    }
  } catch (e) {
    // AbortError : le partage a été annulé volontairement.
    if ((e as Error).name !== 'AbortError') feedback.value = `Copie ce lien : ${url}`
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-6">
    <RouterLink :to="{ name: 'home' }" class="text-sm text-muted">← Mes ligues</RouterLink>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="!league && !error" class="text-muted">{{ loading ? 'Chargement…' : 'Ligue introuvable.' }}</p>

    <template v-if="league">
      <header>
        <h1 class="text-3xl">{{ league.name }}</h1>
        <p class="text-muted">{{ LEAGUE_STATUS_LABELS[league.status] }}</p>
      </header>

      <section v-if="league.status === 'lobby'" class="space-y-3 rounded-xl border border-line bg-surface p-4">
        <p class="text-sm text-muted">Code d'invitation</p>
        <p class="font-display text-3xl font-bold tracking-[0.2em] text-reward select-all">
          {{ league.invite_code }}
        </p>
        <button class="btn-primary" @click="invite">Inviter des potes</button>
        <p v-if="feedback" class="text-sm break-all text-muted" role="status">{{ feedback }}</p>
      </section>

      <section class="space-y-2">
        <h2 class="text-lg">Équipes {{ league.teams.length }}/{{ LEAGUE_SIZE.maxTeams }}</h2>
        <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
          <li v-for="team in league.teams" :key="team.id" class="flex items-center gap-3 p-4">
            <ClubBadge v-if="clubById.get(team.club_id ?? '')" :club="clubById.get(team.club_id ?? '')!" />
            <span v-else class="size-5 shrink-0 rounded-full border border-dashed border-muted" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ team.name }}</span>
              <span class="block text-sm text-muted">
                {{ clubById.get(team.club_id ?? '')?.name ?? 'Club à choisir' }}
              </span>
            </span>
            <span class="text-sm" :class="team.manager_id === userId ? 'text-reward' : 'text-muted'">
              {{ team.is_bot ? 'Bot' : (team.profiles?.username ?? 'Sans manager') }}
            </span>
          </li>
        </ul>
      </section>

      <nav v-if="league.status === 'season' && myTeam" class="grid gap-2">
        <RouterLink :to="{ name: 'squad', params: { id } }" class="btn-primary text-center">Mon groupe</RouterLink>
        <RouterLink :to="{ name: 'lineup', params: { id } }" class="btn-secondary text-center">Composition</RouterLink>
      </nav>

      <p v-if="actionError" class="text-sm text-danger" role="alert">{{ actionError }}</p>

      <template v-if="league.status === 'lobby'">
        <section v-if="myTeam" class="space-y-2">
          <h2 class="text-lg">Ton club</h2>
          <ClubPicker
            :clubs="leagues.clubs"
            :teams-by-club="teamsByClub"
            :selected="myTeam.club_id"
            :disabled="pending"
            @choose="choose"
          />
        </section>

        <section class="space-y-2">
          <template v-if="league.owner_id === userId">
            <button class="btn-primary" :disabled="pending || blocker !== null" @click="launch">
              Lancer la saison
            </button>
            <p class="text-center text-sm text-muted">
              {{ blocker ?? 'Un bot complétera la ligue si le nombre d’équipes est impair.' }}
            </p>
          </template>
          <p v-else class="text-center text-sm text-muted">Le créateur lancera la saison.</p>
        </section>
      </template>
    </template>
  </div>
</template>
