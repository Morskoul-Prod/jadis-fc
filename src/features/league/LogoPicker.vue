<script setup lang="ts">
import type { ClubLogo } from '@/stores/league'

defineProps<{ logos: ClubLogo[]; selectedId: string | null; disabled: boolean }>()
defineEmits<{ choose: [logoId: string] }>()
</script>

<template>
  <ul class="grid grid-cols-3 gap-2">
    <li v-for="logo in logos" :key="logo.id">
      <button
        type="button"
        class="flex h-full w-full flex-col items-center gap-1 rounded-xl border bg-surface p-2 text-center"
        :class="logo.id === selectedId ? 'border-action ring-1 ring-action' : 'border-line'"
        :aria-pressed="logo.id === selectedId"
        :disabled="disabled"
        @click="$emit('choose', logo.id)"
      >
        <span class="grid aspect-square w-full place-items-center rounded-lg bg-ink/90 p-2">
          <img :src="logo.path" alt="" loading="lazy" class="size-full object-contain" />
        </span>
        <span class="text-xs font-semibold" :class="logo.id === selectedId ? 'text-action' : ''">{{ logo.label }}</span>
        <span v-if="logo.id === selectedId" class="text-[10px] font-bold text-action uppercase">Choisi</span>
      </button>
    </li>
  </ul>
</template>
