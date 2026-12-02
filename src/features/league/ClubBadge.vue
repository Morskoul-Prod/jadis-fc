<script setup lang="ts">
// Logo du club s'il existe, sinon une pastille aux couleurs génériques.
withDefaults(
  defineProps<{
    club: { primary_color: string; secondary_color: string }
    logo?: { path: string } | null
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { logo: null, size: 'sm' },
)
const SIZES = { sm: 'size-6', md: 'size-10', lg: 'size-16' } as const
</script>

<template>
  <img v-if="logo" :src="logo.path" alt="" loading="lazy" class="shrink-0 object-contain" :class="SIZES[size]" />
  <span
    v-else
    class="inline-block shrink-0 rounded-full border border-ink/40"
    :class="size === 'sm' ? 'size-5' : SIZES[size]"
    :style="{ background: `linear-gradient(135deg, ${club.primary_color} 50%, ${club.secondary_color} 50%)` }"
    aria-hidden="true"
  />
</template>
