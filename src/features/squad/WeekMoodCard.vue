<script setup lang="ts">
// Message de la semaine : ce que le tirage impose (« va falloir jouer béton ») et la formation qui colle au groupe.
import { computed } from 'vue'
import type { FormationId } from '@game/lineup/formations.ts'
import type { SquadCard } from '@/lib/squad'
import { weekMood } from '@/lib/weekMood'

const props = defineProps<{ cards: SquadCard[]; current?: FormationId; canApply?: boolean }>()
const emit = defineEmits<{ apply: [formation: FormationId] }>()
const mood = computed(() => weekMood(props.cards))
</script>

<template>
  <aside class="mood flex gap-3 rounded-2xl border p-3" :class="`mood-${mood.kind}`" role="status">
    <span class="text-3xl leading-none" aria-hidden="true">{{ mood.icon }}</span>
    <div class="min-w-0 flex-1 space-y-1">
      <p class="font-display text-xl leading-tight font-black uppercase">{{ mood.title }}</p>
      <p class="text-sm text-muted">{{ mood.text }}</p>
      <p class="text-xs text-muted">
        {{ mood.counts.defence }} déf. · {{ mood.counts.midfield }} mil. · {{ mood.counts.attack }} att. · formation conseillée
        <b class="text-ink">{{ mood.formation }}</b>
      </p>
      <button
        v-if="canApply && current !== mood.formation"
        type="button"
        class="mt-1 min-h-11 rounded-full border border-action px-4 text-sm font-bold text-action"
        @click="emit('apply', mood.formation)"
      >
        Passer en {{ mood.formation }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.mood {
  animation: pop-in 0.45s cubic-bezier(0.2, 0.8, 0.2, 1.3) backwards;
  border-color: var(--color-line);
  background: var(--color-surface);
}
.mood-concrete { border-color: var(--color-muted); background: linear-gradient(135deg, rgb(169 193 232 / 0.18), var(--color-surface) 70%); }
.mood-fire { border-color: var(--color-reward); background: linear-gradient(135deg, rgb(255 201 60 / 0.2), var(--color-surface) 70%); }
.mood-midfield { border-color: var(--color-action); background: linear-gradient(135deg, rgb(53 208 186 / 0.18), var(--color-surface) 70%); }
@keyframes pop-in {
  from { opacity: 0; transform: scale(0.9) translateY(8px); }
}
@media (prefers-reduced-motion: reduce) {
  .mood { animation: none; }
}
</style>
