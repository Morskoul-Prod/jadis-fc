<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { leagueErrorMessage } from '@/lib/leagueRules'
import { formatMatchDate, type MySquad } from '@/lib/squad'
import { fetchMySquad } from '@/services/squad'
import { fetchTraining, setTraining } from '@/services/training'
import {
  TRAINING_AXES,
  TRAINING_GAIN,
  TRAINING_HINTS,
  TRAINING_LABELS,
  TRAINING_MAX,
  type TrainingAxis,
} from '@game/training/training.ts'

const props = defineProps<{ id: string }>()
const squad = ref<MySquad | null>(null)
const levels = ref<Partial<Record<TrainingAxis, number>>>({})
const choice = ref<TrainingAxis | null>(null)
const loading = ref(true)
const pending = ref(false)
const error = ref('')

async function load() {
  try {
    squad.value = await fetchMySquad(props.id)
    if (squad.value) {
      const data = await fetchTraining(squad.value.team_id, squad.value.week.id)
      levels.value = data.levels
      choice.value = data.choice
    }
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function pick(axis: TrainingAxis) {
  error.value = ''
  pending.value = true
  try {
    await setTraining(props.id, axis)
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
    <RouterLink :to="{ name: 'league', params: { id } }" class="text-sm text-muted">← Ligue</RouterLink>
    <header>
      <h1 class="text-3xl">Entraînement</h1>
      <p class="text-sm text-muted">
        Un axe par semaine : +{{ TRAINING_GAIN }} niveaux (sur {{ TRAINING_MAX }}) pour toute l'équipe, dès le match de la semaine.
      </p>
      <p v-if="squad" class="text-sm text-muted">Match {{ formatMatchDate(squad.week.match_at) }}</p>
    </header>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!squad" class="rounded-xl bg-surface p-4 text-muted">Pas encore de semaine en cours.</p>

    <ul v-if="squad" class="space-y-3">
      <li v-for="axis in TRAINING_AXES" :key="axis">
        <button
          type="button"
          class="w-full rounded-xl border bg-surface p-4 text-left disabled:opacity-60"
          :class="choice === axis ? 'border-action' : 'border-line'"
          :disabled="pending"
          :aria-pressed="choice === axis"
          @click="pick(axis)"
        >
          <span class="flex items-baseline justify-between">
            <span class="font-semibold">{{ TRAINING_LABELS[axis] }}</span>
            <span class="text-sm" :class="choice === axis ? 'font-bold text-action' : 'text-muted'">
              {{ choice === axis ? `Choisi cette semaine (+${TRAINING_GAIN})` : `${levels[axis] ?? 0} / ${TRAINING_MAX}` }}
            </span>
          </span>
          <span class="mt-1 block text-sm text-muted">{{ TRAINING_HINTS[axis] }}</span>
          <span class="mt-3 block h-2 overflow-hidden rounded-full bg-night-deep">
            <span class="block h-full bg-action" :style="{ width: `${levels[axis] ?? 0}%` }" />
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
