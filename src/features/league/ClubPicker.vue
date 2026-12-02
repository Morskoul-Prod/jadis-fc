<script setup lang="ts">
import { useLeagueStore } from '@/stores/league'
import ClubBadge from './ClubBadge.vue'

defineProps<{
  clubs: { id: string; name: string; primary_color: string; secondary_color: string }[]
  /** Club → noms des équipes qui l'ont choisi. */
  teamsByClub: Map<string, string[]>
  selected: string | null
  disabled: boolean
}>()
defineEmits<{ choose: [clubId: string] }>()
const leagues = useLeagueStore()
const currentLogo = (clubId: string) => leagues.logos.find((l) => l.club_id === clubId && l.is_current) ?? null
</script>

<template>
  <ul class="grid grid-cols-2 gap-2">
    <li v-for="club in clubs" :key="club.id">
      <button
        type="button"
        class="flex h-full w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left"
        :class="club.id === selected ? 'border-action' : 'border-line'"
        :aria-pressed="club.id === selected"
        :disabled="disabled"
        @click="$emit('choose', club.id)"
      >
        <ClubBadge :club="club" :logo="currentLogo(club.id)" size="md" />
        <span class="min-w-0">
          <span class="block font-medium">{{ club.name }}</span>
          <span v-if="teamsByClub.has(club.id)" class="block truncate text-xs text-muted">
            {{ teamsByClub.get(club.id)!.join(', ') }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>
