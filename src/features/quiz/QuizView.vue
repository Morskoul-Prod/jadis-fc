<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { leagueErrorMessage } from '@/lib/leagueRules'
import { answerQuiz, fetchQuiz, startQuiz, type QuizState } from '@/services/quiz'
import { QUIZ } from '@game/quiz/quiz.ts'

const props = defineProps<{ id: string }>()
const state = ref<QuizState | null>(null)
const remaining = ref(0)
const loading = ref(true)
const pending = ref(false)
const error = ref('')
let timer: ReturnType<typeof setInterval> | undefined

const bonus = computed(() => {
  const value = (state.value?.week_bonus ?? 0) * 100
  return `${value > 0 ? '+' : ''}${value.toFixed(2).replace('.', ',')} %`
})

function track(next: QuizState) {
  state.value = next
  clearInterval(timer)
  if (next.status === 'running') {
    const deadline = Date.now() + (next.remaining_ms ?? 0)
    remaining.value = next.remaining_ms ?? 0
    timer = setInterval(async () => {
      remaining.value = Math.max(0, deadline - Date.now())
      if (remaining.value === 0) {
        clearInterval(timer)
        // Temps écoulé : le serveur considère la question comme non répondue.
        state.value = await fetchQuiz(props.id)
      }
    }, 200)
  }
}

async function run(action: () => Promise<QuizState>) {
  error.value = ''
  pending.value = true
  try {
    track(await action())
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    pending.value = false
  }
}

onMounted(async () => {
  await run(() => fetchQuiz(props.id))
  loading.value = false
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <RouterLink :to="{ name: 'league', params: { id } }" class="text-sm text-muted">← Ligue</RouterLink>
    <header>
      <h1 class="text-3xl">Question du jour</h1>
      <p class="text-sm text-muted">
        Une question sur ton club, {{ QUIZ.seconds }} secondes, un seul essai. Bonne réponse : +0,5 % au prochain match ; mauvaise : −0,25 % ; aucune réponse : rien.
      </p>
      <p v-if="state?.week_bonus !== undefined" class="mt-1 text-sm">
        Bonus pour le prochain match : <span class="font-bold text-reward">{{ bonus }}</span>
      </p>
    </header>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>

    <template v-if="state">
      <p v-if="state.status === 'none'" class="rounded-xl bg-surface p-4 text-muted">Pas encore de questions pour ton club.</p>

      <section v-if="state.status === 'ready'" class="space-y-3 rounded-xl border border-line bg-surface p-4">
        <p>Prêt ? Le chrono démarre dès que tu vois la question.</p>
        <button class="btn-primary" :disabled="pending" @click="run(() => startQuiz(id))">Voir la question</button>
      </section>

      <section v-if="state.status === 'running'" class="space-y-4">
        <div class="h-2 overflow-hidden rounded-full bg-night-deep">
          <div class="h-full bg-action transition-[width] duration-200" :style="{ width: `${(remaining / (QUIZ.seconds * 1000)) * 100}%` }" />
        </div>
        <p class="text-center text-sm text-muted">{{ Math.ceil(remaining / 1000) }} s</p>
        <h2 class="text-xl normal-case">{{ state.question }}</h2>
        <ul class="space-y-2">
          <li v-for="(choice, i) in state.choices" :key="i">
            <button class="btn-secondary text-left" :disabled="pending" @click="run(() => answerQuiz(id, i))">{{ choice }}</button>
          </li>
        </ul>
      </section>

      <section v-if="state.status === 'answered' && state.result" class="space-y-2 rounded-xl border p-4" :class="state.result.correct ? 'border-action' : 'border-line'">
        <p class="text-lg font-bold" :class="state.result.correct ? 'text-action' : 'text-danger'">
          {{ state.result.correct ? 'Bonne réponse !' : 'Raté…' }}
        </p>
        <p class="text-muted">La bonne réponse : <span class="font-semibold text-ink">{{ state.result.correct_answer }}</span></p>
        <p class="text-sm text-muted">Reviens demain pour une nouvelle question.</p>
      </section>

      <section v-if="state.status === 'expired'" class="space-y-2 rounded-xl border border-line bg-surface p-4">
        <p class="font-bold">Temps écoulé</p>
        <p class="text-sm text-muted">Pas de réponse, aucun effet sur le match. Nouvelle question demain.</p>
      </section>
    </template>
  </div>
</template>
