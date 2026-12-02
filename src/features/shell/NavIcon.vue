<script setup lang="ts">
import type { Section } from '@/lib/navigation'

// Pictos maison, même trait (2 px, bouts arrondis) ; l'onglet actif se remplit légèrement.
defineProps<{ name: Section['icon']; active?: boolean }>()
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    class="size-6"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'home'">
      <!-- Stade : toit, pelouse et ligne médiane -->
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" :fill="active ? 'currentColor' : 'none'" fill-opacity=".18" />
      <path d="M9 21v-6h6v6" />
    </template>
    <template v-else-if="name === 'trophy'">
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" :fill="active ? 'currentColor' : 'none'" fill-opacity=".18" />
      <path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 21h7M9.5 17h5" />
    </template>
    <template v-else-if="name === 'shirt'">
      <path d="M8.5 3 3 6l2 4.5 2.5-1V21h9V9.5l2.5 1L21 6l-5.5-3a3.5 3.5 0 0 1-7 0z" :fill="active ? 'currentColor' : 'none'" fill-opacity=".18" />
      <path d="M12 12v3" />
    </template>
    <template v-else-if="name === 'target'">
      <circle cx="12" cy="12" r="9" :fill="active ? 'currentColor' : 'none'" fill-opacity=".18" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </template>
    <template v-else>
      <circle cx="12" cy="8.5" r="3.5" :fill="active ? 'currentColor' : 'none'" fill-opacity=".18" />
      <path d="M5 20.5c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </template>
  </svg>
</template>
