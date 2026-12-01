<script setup lang="ts">
// Pas de logo : une pastille aux couleurs génériques du club.
defineProps<{ club: { primary_color: string; secondary_color: string } }>()
</script>

<template>
  <span
    class="inline-block size-5 shrink-0 rounded-full border border-ink/40"
    :style="{ background: `linear-gradient(135deg, ${club.primary_color} 50%, ${club.secondary_color} 50%)` }"
    aria-hidden="true"
  />
</template>
