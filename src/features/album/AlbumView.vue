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

// Une couleur par ligne (classes écrites en entier pour que Tailwind les trouve). Pas de rouge (charte).
const LINES: { line: Line; label: string; panel: string; title: string; chipOn: string; dot: string }[] = [
  { line: 'goal', label: 'Gardiens', panel: 'border-violet-300/60 bg-violet-300/10', title: 'bg-violet-300 text-night', chipOn: 'border-violet-300 bg-violet-300 text-night', dot: 'bg-violet-300' },
  { line: 'defence', label: 'Défenseurs', panel: 'border-sky-300/60 bg-sky-300/10', title: 'bg-sky-300 text-night', chipOn: 'border-sky-300 bg-sky-300 text-night', dot: 'bg-sky-300' },
  { line: 'midfield', label: 'Milieux', panel: 'border-action/60 bg-action/10', title: 'bg-action text-action-ink', chipOn: 'border-action bg-action text-action-ink', dot: 'bg-action' },
  { line: 'attack', label: 'Attaquants', panel: 'border-orange-300/60 bg-orange-300/10', title: 'bg-orange-300 text-night', chipOn: 'border-orange-300 bg-orange-300 text-night', dot: 'bg-orange-300' },
]

/** Lignes affichées ; vide = toutes. */
const selected = ref<Line[]>([])
const toggle = (line: Line) => {
  selected.value = selected.value.includes(line) ? selected.value.filter((l) => l !== line) : [...selected.value, line]
}
const shown = (line: Line) => !selected.value.length || selected.value.includes(line)

const countByLine = computed(() => {
  const counts: Record<Line, number> = { goal: 0, defence: 0, midfield: 0, attack: 0 }
  for (const e of entries.value) counts[LINE_BY_POSITION[e.position]]++
  return counts
})

const byStars = (a: AlbumEntry, b: AlbumEntry) => b.stars - a.stars || a.name.localeCompare(b.name)

// Un bloc par club, puis un encadré par ligne (gardiens, défense, milieu, attaque).
const groups = computed(() =>
  clubs.value
    .map((club) => {
      const own = entries.value.filter((e) => e.club_id === club.id)
      const lines = LINES.filter((l) => shown(l.line))
        .map((l) => ({ ...l, entries: own.filter((e) => LINE_BY_POSITION[e.position] === l.line).sort(byStars) }))
        .filter((l) => l.entries.length)
      return { club, count: lines.reduce((n, l) => n + l.entries.length, 0), lines }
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
    <p v-else-if="!entries.length && !error" class="rounded-xl bg-surface p-4 text-muted">
      Aucune vignette pour le moment : le premier tirage la remplira.
    </p>

    <div v-if="entries.length" class="flex flex-wrap gap-2" role="group" aria-label="Filtrer par poste">
      <button
        v-for="l in LINES"
        :key="l.line"
        type="button"
        class="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold"
        :class="selected.includes(l.line) ? l.chipOn : 'border-line text-muted'"
        :aria-pressed="selected.includes(l.line)"
        @click="toggle(l.line)"
      >
        <span class="size-2.5 rounded-full" :class="selected.includes(l.line) ? 'bg-night/60' : l.dot" aria-hidden="true" />
        {{ l.label }} <span class="font-normal opacity-80">{{ countByLine[l.line] }}</span>
      </button>
      <button v-if="selected.length" type="button" class="px-2 text-sm text-action" @click="selected = []">Tout afficher</button>
    </div>

    <section v-for="group in groups" :key="group.club.id" class="space-y-3">
      <h2 class="text-lg">
        {{ group.club.name }}
        <span class="text-sm font-normal text-muted normal-case">{{ group.count }} vignette{{ group.count > 1 ? 's' : '' }}</span>
      </h2>

      <div v-for="part in group.lines" :key="part.line" class="overflow-hidden rounded-2xl border-2" :class="part.panel">
        <h3 class="flex items-center justify-between px-3 py-1.5 font-display text-lg font-black tracking-wide uppercase" :class="part.title">
          {{ part.label }}
          <span class="text-sm font-bold">{{ part.entries.length }}</span>
        </h3>
        <ul class="grid grid-cols-2 gap-2 p-2 lg:grid-cols-4 xl:grid-cols-6">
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
