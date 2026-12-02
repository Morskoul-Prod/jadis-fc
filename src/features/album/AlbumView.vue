<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { POSITION_LABELS } from '@/lib/squad'
import { fetchAlbum, type AlbumEntry } from '@/services/progress'
import { fetchClubs } from '@/services/leagues'

const entries = ref<AlbumEntry[]>([])
const clubs = ref<Awaited<ReturnType<typeof fetchClubs>>>([])
const loading = ref(true)
const error = ref('')

const groups = computed(() =>
  clubs.value
    .map((club) => ({ club, entries: entries.value.filter((e) => e.club_id === club.id).sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name)) }))
    .filter((g) => g.entries.length),
)

onMounted(async () => {
  try {
    ;[entries.value, clubs.value] = await Promise.all([fetchAlbum(), fetchClubs()])
  } catch {
    error.value = 'Impossible de charger ton album.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <RouterLink :to="{ name: 'home' }" class="text-sm text-muted">← Accueil</RouterLink>
    <h1 class="text-3xl">Mon album</h1>
    <p class="text-sm text-muted">Chaque joueur tiré entre dans l'album, avec la date de sa première apparition.</p>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!groups.length && !error" class="rounded-xl bg-surface p-4 text-muted">Aucune vignette pour le moment : le premier tirage la remplira.</p>

    <section v-for="group in groups" :key="group.club.id" class="space-y-2">
      <h2 class="text-lg">{{ group.club.name }} <span class="text-sm font-normal text-muted normal-case">{{ group.entries.length }} vignette{{ group.entries.length > 1 ? 's' : '' }}</span></h2>
      <ul class="grid grid-cols-2 gap-2">
        <li
          v-for="entry in group.entries"
          :key="entry.player_id"
          class="rounded-xl border p-3"
          :class="entry.stars >= 4 ? 'border-reward bg-gradient-to-br from-reward/25 to-surface' : 'border-line bg-surface'"
        >
          <p class="truncate text-sm font-semibold">{{ entry.name }}</p>
          <p class="text-xs text-muted">{{ POSITION_LABELS[entry.position] }}</p>
          <p class="text-reward">{{ '★'.repeat(entry.stars) }}</p>
          <p class="text-xs text-muted">vu le {{ new Date(entry.first_seen_at).toLocaleDateString('fr-FR') }}</p>
          <p v-if="entry.acquired" class="mt-1 text-xs font-bold text-reward uppercase">Légende acquise</p>
        </li>
      </ul>
    </section>
  </div>
</template>
