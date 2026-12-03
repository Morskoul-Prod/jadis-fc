<script setup lang="ts">
import { computed } from 'vue'
import { isLegendCard, POSITION_LABELS, type SquadCard } from '@/lib/squad'

const props = defineProps<{ card: SquadCard; compact?: boolean }>()
const legend = computed(() => isLegendCard(props.card))
</script>

<template>
  <article
    class="relative flex gap-3 rounded-xl border p-3"
    :class="legend ? 'border-reward bg-gradient-to-br from-reward/25 to-surface' : 'border-line bg-surface'"
  >
    <div class="relative h-24 w-20 shrink-0 self-start overflow-hidden rounded-lg bg-night-deep">
      <img
        v-if="card.photo_url"
        :src="card.photo_url"
        :alt="card.name"
        :title="card.photo_author ? `${card.photo_author} · ${card.photo_license}` : undefined"
        class="size-full object-cover object-top"
        loading="lazy"
      />
      <svg v-else viewBox="0 0 64 64" class="size-full text-line" aria-hidden="true">
        <circle cx="32" cy="24" r="11" fill="currentColor" />
        <path d="M10 64c0-14 10-24 22-24s22 10 22 24z" fill="currentColor" />
      </svg>
    </div>

    <div class="min-w-0 flex-1">
      <p
        class="font-display text-lg leading-tight font-bold break-words"
        :class="(card.is_protected || legend) && 'pr-16'"
      >
        {{ card.name }}
      </p>
      <p class="text-sm text-muted">
        {{ POSITION_LABELS[card.position] }}
        <span v-if="card.years"> · {{ card.years }}</span>
      </p>
      <p v-if="card.appearances" class="text-xs text-muted">
        {{ card.appearances }} {{ card.appearances > 1 ? 'matchs' : 'match' }} au club
      </p>
      <p class="text-lg leading-none text-reward" :aria-label="`${card.stars} étoiles`">
        {{ '★'.repeat(card.stars) }}<span class="text-line">{{ '★'.repeat(5 - card.stars) }}</span>
      </p>
      <p v-if="card.trait" class="text-xs text-muted">{{ card.trait }}</p>
    </div>

    <span
      v-if="card.is_protected"
      class="absolute top-2 right-2 rounded-full bg-action px-2 py-0.5 text-xs font-bold text-action-ink"
    >
      Protégé
    </span>
    <span v-else-if="legend" class="absolute top-2 right-2 text-xs font-bold text-reward uppercase">Légende</span>

    <div v-if="!compact" class="flex shrink-0 items-end"><slot /></div>
  </article>
</template>
