<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { LEAGUE_SIZE, LEAGUE_STATUS_LABELS, leagueErrorMessage, startBlocker } from '@/lib/leagueRules'
import { formatMatchDate } from '@/lib/squad'
import { chooseClub, chooseLogo, startSeason } from '@/services/leagues'
import { advanceLeague, fetchStandings, fetchWeeks, setTestMode } from '@/services/matches'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'
import ClubBadge from './ClubBadge.vue'
import ClubPicker from './ClubPicker.vue'
import LogoPicker from './LogoPicker.vue'
import StandingsTable from './StandingsTable.vue'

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
const myLogos = computed(() => leagues.logos.filter((l) => l.club_id === myTeam.value?.club_id))
const logoByTeam = computed(() => {
  const byTeam: Record<string, string> = {}
  for (const team of league.value?.teams ?? []) {
    const logo = leagues.logoOf(team)
    if (logo) byTeam[team.id] = logo.path
  }
  return byTeam
})
const blocker = computed(() => startBlocker(league.value?.teams ?? [], league.value?.test_mode))
const standings = ref<Awaited<ReturnType<typeof fetchStandings>>>([])
const nextWeek = ref<Awaited<ReturnType<typeof fetchWeeks>>[number] | null>(null)
const loading = ref(true)
const pending = ref(false)
const error = ref('')
const actionError = ref('')
const feedback = ref('')

async function refresh() {
  error.value = ''
  try {
    await leagues.load(props.id)
    if (leagues.current?.status !== 'lobby') {
      const [table, weeks] = await Promise.all([fetchStandings(props.id), fetchWeeks(props.id)])
      standings.value = table
      nextWeek.value = weeks.find((w) => !w.played_at) ?? null
    }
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
const chooseTeamLogo = (logoId: string) => act(() => chooseLogo(props.id, logoId))
const toggleTestMode = () => act(() => setTestMode(props.id, !league.value?.test_mode))
const advance = () => act(async () => void (await advanceLeague(props.id)))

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
  <!-- Ordinateur : deux colonnes (contenu à gauche, actions à droite), chaque bloc se range dans sa colonne. -->
  <div class="flex flex-1 flex-col gap-6 lg:grid lg:grid-flow-dense lg:grid-cols-[1fr_20rem] lg:content-start lg:items-start lg:gap-x-6">
    <p v-if="error" class="text-sm text-danger lg:col-span-2" role="alert">{{ error }}</p>
    <p v-if="!league && !error" class="text-muted lg:col-span-2">{{ loading ? 'Chargement…' : 'Ligue introuvable.' }}</p>

    <template v-if="league">
      <header class="lg:col-span-2">
        <h1 class="text-3xl">{{ league.name }}</h1>
        <p class="text-muted">{{ LEAGUE_STATUS_LABELS[league.status] }}</p>
      </header>

      <section v-if="league.status === 'lobby'" class="space-y-3 rounded-xl border border-line bg-surface p-4 lg:col-start-2">
        <p class="text-sm text-muted">Code d'invitation</p>
        <p class="font-display text-3xl font-bold tracking-[0.2em] text-reward select-all">
          {{ league.invite_code }}
        </p>
        <button class="btn-primary" @click="invite">Inviter des potes</button>
        <p v-if="feedback" class="text-sm break-all text-muted" role="status">{{ feedback }}</p>
      </section>

      <section v-if="league.status === 'lobby'" class="space-y-2 lg:col-start-1">
        <h2 class="text-lg">Équipes {{ league.teams.length }}/{{ LEAGUE_SIZE.maxTeams }}</h2>
        <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
          <li v-for="team in league.teams" :key="team.id" class="flex items-center gap-3 p-4">
            <ClubBadge v-if="clubById.get(team.club_id ?? '')" :club="clubById.get(team.club_id ?? '')!" :logo="leagues.logoOf(team)" size="md" />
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

      <section v-if="league.status !== 'lobby'" class="space-y-2 lg:col-start-1">
        <h2 class="text-lg">Classement</h2>
        <StandingsTable :rows="standings" :my-team-id="myTeam?.id" :logo-by-team="logoByTeam" />
        <p v-if="nextWeek" class="text-sm text-muted">
          Prochain match : semaine {{ nextWeek.number }}, {{ formatMatchDate(nextWeek.match_at) }}.
        </p>
      </section>

      <section v-if="league.status !== 'finished' && league.owner_id === userId" class="space-y-2 rounded-xl border border-dashed border-line p-4 lg:col-start-2">
        <h2 class="text-lg">Mode test</h2>
        <p class="text-sm text-muted">
          <template v-if="league.status === 'lobby'">
            Pour essayer le jeu seul : avec le mode test, la saison peut être lancée avec un seul manager, complété par des bots.
          </template>
          <template v-else>
            Pour essayer le jeu sans attendre le calendrier : « Avancer » joue le prochain match ou fait le prochain tirage.
          </template>
        </p>
        <button class="btn-secondary" :disabled="pending" @click="toggleTestMode">
          {{ league.test_mode ? 'Désactiver le mode test' : 'Activer le mode test' }}
        </button>
        <button v-if="league.test_mode && league.status === 'season'" class="btn-primary" :disabled="pending" @click="advance">Avancer</button>
      </section>

      <p v-if="actionError" class="text-sm text-danger lg:col-start-2" role="alert">{{ actionError }}</p>

      <template v-if="league.status === 'lobby'">
        <section v-if="myTeam" class="space-y-2 lg:col-start-1">
          <h2 class="text-lg">Ton club</h2>
          <ClubPicker
            :clubs="leagues.clubs"
            :teams-by-club="teamsByClub"
            :selected="myTeam.club_id"
            :disabled="pending"
            @choose="choose"
          />
        </section>

        <section v-if="myTeam && myLogos.length > 1" class="space-y-2 lg:col-start-1">
          <h2 class="text-lg">Ton logo</h2>
          <p class="text-sm text-muted">Ton club a changé de logo au fil des années : choisis celui qui te représente.</p>
          <LogoPicker :logos="myLogos" :selected-id="leagues.logoOf(myTeam)?.id ?? null" :disabled="pending" @choose="chooseTeamLogo" />
        </section>

        <section class="space-y-2 lg:col-start-2">
          <template v-if="league.owner_id === userId">
            <button class="btn-primary" :disabled="pending || blocker !== null" @click="launch">
              Lancer la saison
            </button>
            <p class="text-center text-sm text-muted">
              {{ blocker ?? (league.test_mode ? 'Des bots complèteront la ligue jusqu’à 6 équipes.' : 'Un bot complétera la ligue si le nombre d’équipes est impair.') }}
            </p>
          </template>
          <p v-else class="text-center text-sm text-muted">Le créateur lancera la saison.</p>
        </section>
      </template>
    </template>
  </div>
</template>
