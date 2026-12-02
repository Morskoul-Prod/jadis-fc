<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { LINE_LABELS } from '@/lib/squad'
import { fetchObjectiveProgress } from '@/services/progress'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'
import { OBJECTIVES } from '@game/objectives/objectives.ts'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const leagues = useLeagueStore()
const progress = ref(new Map<string, { progress: number; done: boolean }>())
const error = ref('')
const loading = ref(true)
const myTeam = computed(() => leagues.current?.teams.find((t) => t.manager_id === auth.session?.user.id))

onMounted(async () => {
  try {
    if (leagues.current?.id !== props.id) await leagues.load(props.id)
    if (myTeam.value) {
      const rows = await fetchObjectiveProgress(myTeam.value.id)
      progress.value = new Map(rows.map((r) => [r.key, { progress: r.progress, done: r.completed_at !== null }]))
    }
  } catch {
    error.value = 'Impossible de charger tes objectifs.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <RouterLink :to="{ name: 'league', params: { id } }" class="text-sm text-muted">← Ligue</RouterLink>
    <h1 class="text-3xl">Objectifs</h1>
    <p class="text-sm text-muted">Un objectif rempli augmente tes chances de tirer une légende à un poste.</p>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>

    <ul v-else class="space-y-3">
      <li v-for="o in OBJECTIVES" :key="o.key" class="rounded-xl border bg-surface p-4" :class="progress.get(o.key)?.done ? 'border-reward' : 'border-line'">
        <div class="flex items-baseline justify-between gap-2">
          <p class="font-semibold">{{ o.label }}</p>
          <p class="text-xs text-muted">{{ LINE_LABELS[o.line] }}</p>
        </div>
        <p class="mt-1 text-sm text-muted">{{ o.hint }}</p>
        <div class="mt-3 h-2 overflow-hidden rounded-full bg-night-deep">
          <div class="h-full" :class="progress.get(o.key)?.done ? 'bg-reward' : 'bg-action'" :style="{ width: `${Math.min(100, ((progress.get(o.key)?.progress ?? 0) / o.target) * 100)}%` }" />
        </div>
        <p class="mt-1 text-xs text-muted">
          {{ progress.get(o.key)?.progress ?? 0 }} / {{ o.target }}
          <span v-if="progress.get(o.key)?.done" class="font-bold text-reward"> · rempli</span>
        </p>
      </li>
    </ul>
  </div>
</template>
