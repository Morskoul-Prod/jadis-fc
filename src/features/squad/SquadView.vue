<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { leagueErrorMessage } from '@/lib/leagueRules'
import {
  formatMatchDate,
  LINE_LABELS,
  LINES,
  lineOf,
  PROFILE_LABELS,
  type MySquad,
  type SquadCard,
} from '@/lib/squad'
import { formatOpening, mysteryState, OUTCOME_TEXT, type MyMystery } from '@/lib/mystery'
import { fetchAcquiredLegends, type RecallableLegend } from '@/services/progress'
import { clearProtection, fetchMyMystery, fetchMySquad, setProtection } from '@/services/squad'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'
import MysteryReveal from './MysteryReveal.vue'
import PlayerCard from './PlayerCard.vue'
import WeekMoodCard from './WeekMoodCard.vue'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const leagues = useLeagueStore()
const squad = ref<MySquad | null>(null)
const mystery = ref<MyMystery | null>(null)
/** Joueur en cours d'échange contre la carte mystère (écran plein). */
const swapping = ref<SquadCard | null>(null)
const legends = ref<RecallableLegend[]>([])
const loading = ref(true)
const pending = ref(false)
const error = ref('')

const byLine = computed(() =>
  LINES.map((line) => ({
    line,
    cards: (squad.value?.cards ?? []).filter((card) => lineOf(card.position) === line),
  })),
)
const mysteryNow = computed(() => mysteryState(mystery.value))
// Dos de la carte mystère : logo et couleurs du club de l'équipe.
const myTeam = computed(() =>
  leagues.current?.id === props.id ? leagues.current.teams.find((t) => t.manager_id === auth.session?.user.id) : undefined,
)
const myClub = computed(() => leagues.clubs.find((c) => c.id === myTeam.value?.club_id) ?? null)
const myLogo = computed(() => (myTeam.value ? leagues.logoOf(myTeam.value) : null))

const chosen = computed(() => new Map((squad.value?.protections ?? []).map((p) => [p.line, p.player_id])))

async function load() {
  try {
    squad.value = await fetchMySquad(props.id)
    if (squad.value) {
      const [acquired, state] = await Promise.all([fetchAcquiredLegends(props.id), fetchMyMystery(props.id).catch(() => null)])
      legends.value = acquired
      mystery.value = state
    } else {
      legends.value = []
      mystery.value = null
    }
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(() => {
  load()
  if (leagues.current?.id !== props.id) leagues.load(props.id).catch(() => {})
})

async function afterSwap() {
  swapping.value = null
  await load()
}

async function toggle(card: SquadCard) {
  const line = lineOf(card.position)
  error.value = ''
  pending.value = true
  try {
    if (chosen.value.get(line) === card.player_id || (card as { recalled?: boolean }).recalled) await clearProtection(props.id, line)
    else await setProtection(props.id, card.player_id)
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    await load()
    pending.value = false
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!squad" class="rounded-xl bg-surface p-4 text-muted">
      Le premier tirage n'a pas encore eu lieu. Reviens un peu plus tard.
    </p>

    <template v-if="squad">
      <header>
        <h1 class="text-3xl">Semaine {{ squad.week.number }}</h1>
        <p class="text-muted">
          {{ PROFILE_LABELS[squad.profile ?? ''] ?? 'Ton groupe' }} · {{ squad.week.star_total }} ★ au total
        </p>
        <p class="text-sm text-muted">Match {{ formatMatchDate(squad.week.match_at) }}</p>
      </header>

      <WeekMoodCard :cards="squad.cards" />

      <!-- Carte mystère : un échange par semaine, du mardi au coup d'envoi -->
      <section
        v-if="mysteryNow !== 'hidden' && mystery"
        class="mystery-banner rounded-xl border p-3 text-sm"
        :class="mysteryNow === 'open' ? 'border-reward' : 'border-line'"
      >
        <p class="font-display text-lg leading-tight font-bold"><span aria-hidden="true">🃏</span> Carte mystère</p>
        <p v-if="mysteryNow === 'open'" class="text-muted">
          Une fois cette semaine, échange un joueur (hors protégé) contre un inconnu de la même ligne : touche
          <b class="text-ink">?</b> sur sa carte. 25 % mieux noté, 45 % pareil, 30 % moins bien. Jusqu'au coup d'envoi.
        </p>
        <p v-else-if="mysteryNow === 'soon'" class="text-muted">
          Un échange contre un joueur inconnu de la même ligne, à tenter à partir de {{ formatOpening(mystery.opens_at) }}.
        </p>
        <p v-else-if="mystery.swap" class="text-muted">
          <b class="text-ink">{{ OUTCOME_TEXT[mystery.swap.outcome].title }}</b>
          {{ mystery.swap.out.name }} {{ '★'.repeat(mystery.swap.out.stars) }} →
          <b class="text-ink">{{ mystery.swap.in.name }}</b> {{ '★'.repeat(mystery.swap.in.stars) }}.
          Prochaine carte la semaine prochaine.
        </p>
      </section>

      <p class="rounded-xl bg-surface p-3 text-sm text-muted">
        Protège un joueur par ligne (4 au plus) : il restera dans ton prochain groupe et comptera dans le total.
        À décider avant le tirage de lundi ; sans choix, tout ton groupe est renouvelé.
        <b class="text-ink">{{ chosen.size }} / 4 gardé{{ chosen.size > 1 ? 's' : '' }}.</b>
      </p>

      <section v-for="group in byLine" :key="group.line" class="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 xl:grid-cols-3">
        <h2 class="text-lg lg:col-span-full">{{ LINE_LABELS[group.line] }}</h2>
        <PlayerCard v-for="card in group.cards" :key="card.player_id" :card="card">
          <button
            v-if="mysteryNow === 'open' && !card.is_protected"
            type="button"
            class="mr-1.5 size-8 rounded-full border border-reward font-display text-base font-black text-reward disabled:opacity-50"
            :disabled="pending"
            :aria-label="`Échanger ${card.name} contre une carte mystère`"
            :title="`Échanger ${card.name} contre une carte mystère`"
            @click="swapping = card"
          >
            ?
          </button>
          <button
            type="button"
            class="rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50"
            :class="chosen.get(group.line) === card.player_id ? 'border-action bg-action text-action-ink' : 'border-line'"
            :disabled="pending"
            :aria-pressed="chosen.get(group.line) === card.player_id"
            @click="toggle(card)"
          >
            {{ chosen.get(group.line) === card.player_id ? 'Gardé' : 'Garder' }}
          </button>
        </PlayerCard>
      </section>

      <section v-if="legends.length" class="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 xl:grid-cols-3">
        <h2 class="text-lg lg:col-span-full">Légendes acquises</h2>
        <p class="text-sm text-muted lg:col-span-full">Acquises pour de bon : rappelle-en une comme protégé de sa ligne. Elle compte dans le total.</p>
        <PlayerCard v-for="card in legends" :key="card.player_id" :card="card">
          <button
            type="button"
            class="rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50"
            :class="card.recalled ? 'border-action bg-action text-action-ink' : 'border-line'"
            :disabled="pending"
            @click="toggle(card)"
          >
            {{ card.recalled ? 'Rappelée' : 'Rappeler' }}
          </button>
        </PlayerCard>
      </section>
    </template>

    <MysteryReveal
      v-if="swapping"
      :league-id="id"
      :card="swapping"
      :logo="myLogo"
      :club="myClub"
      @close="swapping = null"
      @done="afterSwap"
    />
  </div>
</template>

<style scoped>
.mystery-banner {
  background: linear-gradient(135deg, rgb(255 201 60 / 0.12), var(--color-surface) 60%);
}
</style>
