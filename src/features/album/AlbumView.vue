<script setup lang="ts">
import { LINE_BY_POSITION, type Line } from '@game/positions.ts'
import { computed, onMounted, ref } from 'vue'
import { POSITION_LABELS } from '@/lib/squad'
import { fetchAlbum, type AlbumEntry } from '@/services/progress'
import { fetchClubs } from '@/services/leagues'

const entries = ref<AlbumEntry[]>([])
const clubs = ref<Awaited<ReturnType<typeof fetchClubs>>>([])
const loading = ref(true)
const error = ref('')

const LINES: { line: Line; label: string }[] = [
  { line: 'goal', label: 'Gardiens' },
  { line: 'defence', label: 'Défenseurs' },
  { line: 'midfield', label: 'Milieux' },
  { line: 'attack', label: 'Attaquants' },
]
const byStars = (a: AlbumEntry, b: AlbumEntry) => b.stars - a.stars || a.name.localeCompare(b.name)

// Un bloc par club, puis par ligne (gardiens, défense, milieu, attaque) pour voir d'un coup d'œil qui on a eu.
const groups = computed(() =>
  clubs.value
    .map((club) => {
      const own = entries.value.filter((e) => e.club_id === club.id)
      return {
        club,
        count: own.length,
        lines: LINES.map(({ line, label }) => ({
          line,
          label,
          entries: own.filter((e) => LINE_BY_POSITION[e.position] === line).sort(byStars),
        })).filter((l) => l.entries.length),
      }
    })
    .filter((g) => g.count),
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
    <h1 class="text-3xl">Mon album</h1>
    <p class="text-sm text-muted">Chaque joueur tiré entre dans l'album, avec la date de sa première apparition.</p>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!groups.length && !error" class="rounded-xl bg-surface p-4 text-muted">Aucune vignette pour le moment : le premier tirage la remplira.</p>

    <section v-for="group in groups" :key="group.club.id" class="space-y-4">
      <h2 class="text-lg">
        {{ group.club.name }}
        <span class="text-sm font-normal text-muted normal-case">{{ group.count }} vignette{{ group.count > 1 ? 's' : '' }}</span>
      </h2>
      <div v-for="part in group.lines" :key="part.line" class="space-y-2">
        <h3 class="text-sm font-semibold tracking-wide text-action uppercase">
          {{ part.label }} <span class="font-normal text-muted normal-case">{{ part.entries.length }}</span>
        </h3>
        <ul class="grid grid-cols-2 gap-2">
        <li
          v-for="entry in part.entries"
          :key="entry.player_id"
          class="rounded-xl border p-3"
          :class="entry.stars >= 4 ? 'border-reward bg-gradient-to-br from-reward/25 to-surface' : 'border-line bg-surface'"
        >
          <div class="relative mb-2 aspect-[4/5] overflow-hidden rounded-lg bg-night-deep">
            <img
              v-if="entry.photo_url"
              :src="entry.photo_url"
              :alt="entry.name"
              :title="entry.photo_author ? `${entry.photo_author} · ${entry.photo_license}` : undefined"
              class="size-full object-cover object-top"
              loading="lazy"
            />
            <svg v-else viewBox="0 0 64 64" class="size-full text-line" aria-hidden="true">
              <circle cx="32" cy="24" r="11" fill="currentColor" />
              <path d="M10 64c0-14 10-24 22-24s22 10 22 24z" fill="currentColor" />
            </svg>
            <span
              v-if="entry.acquired"
              class="absolute top-1.5 left-1.5 rounded-full bg-reward px-2 py-0.5 text-[10px] font-bold text-night uppercase"
            >
              Légende acquise
            </span>
          </div>
          <p class="truncate font-display text-lg leading-tight font-bold">{{ entry.name }}</p>
          <p class="text-xs text-muted">{{ POSITION_LABELS[entry.position] }}</p>
          <p class="text-reward">{{ '★'.repeat(entry.stars) }}<span class="text-line">{{ '★'.repeat(5 - entry.stars) }}</span></p>
          <p class="text-xs text-muted">vu le {{ new Date(entry.first_seen_at).toLocaleDateString('fr-FR') }}</p>
        </li>
        </ul>
      </div>
    </section>
  </div>
</template>
