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
import { fetchAcquiredLegends, type RecallableLegend } from '@/services/progress'
import { clearProtection, fetchMySquad, setProtection } from '@/services/squad'
import PlayerCard from './PlayerCard.vue'
import WeekMoodCard from './WeekMoodCard.vue'

const props = defineProps<{ id: string }>()
const squad = ref<MySquad | null>(null)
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
const chosen = computed(() => new Map((squad.value?.protections ?? []).map((p) => [p.line, p.player_id])))

async function load() {
  try {
    squad.value = await fetchMySquad(props.id)
    legends.value = squad.value ? await fetchAcquiredLegends(props.id) : []
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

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

      <p class="rounded-xl bg-surface p-3 text-sm text-muted">
        Protège un joueur par ligne (4 au plus) : il restera dans ton prochain groupe et comptera dans le total.
        À décider avant le tirage de lundi ; sans choix, tout ton groupe est renouvelé.
        <b class="text-ink">{{ chosen.size }} / 4 gardé{{ chosen.size > 1 ? 's' : '' }}.</b>
      </p>

      <section v-for="group in byLine" :key="group.line" class="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 xl:grid-cols-3">
        <h2 class="text-lg lg:col-span-full">{{ LINE_LABELS[group.line] }}</h2>
        <PlayerCard v-for="card in group.cards" :key="card.player_id" :card="card">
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
  </div>
</template>
