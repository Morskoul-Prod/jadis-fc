<script setup lang="ts">
import ClubBadge from './ClubBadge.vue'

defineProps<{
  clubs: { id: string; name: string; primary_color: string; secondary_color: string }[]
  /** Club pris → nom de l'équipe qui le détient. */
  takenBy: Map<string, string>
  selected: string | null
  disabled: boolean
}>()
defineEmits<{ choose: [clubId: string] }>()
</script>

<template>
  <ul class="grid grid-cols-2 gap-2">
    <li v-for="club in clubs" :key="club.id">
      <button
        type="button"
        class="flex h-full w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left"
        :class="club.id === selected ? 'border-action' : 'border-line disabled:opacity-50'"
        :aria-pressed="club.id === selected"
        :disabled="disabled || (takenBy.has(club.id) && club.id !== selected)"
        @click="$emit('choose', club.id)"
      >
        <ClubBadge :club="club" />
        <span class="min-w-0">
          <span class="block font-medium">{{ club.name }}</span>
          <span v-if="takenBy.has(club.id)" class="block truncate text-xs text-muted">
            {{ takenBy.get(club.id) }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>
