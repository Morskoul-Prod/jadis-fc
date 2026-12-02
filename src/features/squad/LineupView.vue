<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fitFactor, fitKind, FIT_LABELS } from '@game/lineup/fit.ts'
import { FORMATION_IDS, FORMATIONS, STYLE_BEATS, STYLE_LABELS, STYLES, type FormationId, type Style } from '@game/lineup/formations.ts'
import { autoLineup, bestPlacement } from '@game/lineup/lineup.ts'
import { LINE_BY_POSITION } from '@game/positions.ts'
import { createRng } from '@game/random.ts'
import { formModifier } from '@game/form/form.ts'
import { leagueErrorMessage } from '@/lib/leagueRules'
import { formatMatchDate, POSITION_LABELS, type MySquad, type SquadCard } from '@/lib/squad'
import { fetchMySquad, saveLineup } from '@/services/squad'
import WeekMoodCard from './WeekMoodCard.vue'

const props = defineProps<{ id: string }>()
const squad = ref<MySquad | null>(null)
const formation = ref<FormationId>('4-4-2')
const style = ref<Style>('possession')
const starters = ref<(string | null)[]>(Array(11).fill(null))
const selected = ref<number | null>(0)
const loading = ref(true)
const pending = ref(false)
const error = ref('')
const saved = ref(false)

const cards = computed(() => new Map((squad.value?.cards ?? []).map((c) => [c.player_id, c])))
const slots = computed(() => FORMATIONS[formation.value])
const placedIds = computed(() => new Set(starters.value.filter((id): id is string => id !== null)))
const complete = computed(() => placedIds.value.size === 11)
// Terrain vu du côté du gardien (en bas) : l'arrière gauche se place à gauche, l'arrière droit à droite.
// Seul l'affichage change ; l'ordre des places (et donc les compositions enregistrées) reste le même.
const SIDE_RANK: Partial<Record<string, number>> = { DG: 0, DC: 1, DD: 2 }
const rows = computed(() => {
  const order = ['attack', 'midfield', 'defence', 'goal'] as const
  return order.map((line) => ({
    line,
    slots: slots.value.map((position, index) => ({ position, index })).filter((s) => LINE_BY_POSITION[s.position] === line)
      .sort((a, b) => (SIDE_RANK[a.position] ?? 0) - (SIDE_RANK[b.position] ?? 0)),
  }))
})
const toSquadPlayer = (c: SquadCard) => ({ id: c.player_id, position: c.position, secondary_positions: c.secondary_positions, stars: c.stars })

onMounted(async () => {
  try {
    squad.value = await fetchMySquad(props.id)
    const lineup = squad.value?.lineup
    if (lineup) {
      formation.value = lineup.formation as FormationId
      style.value = lineup.style as Style
      starters.value = [...lineup.starters]
    }
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    loading.value = false
  }
})

function setFormation(next: FormationId) {
  formation.value = next
  saved.value = false
  if (complete.value) {
    // On garde les mêmes onze joueurs, replacés au mieux sur la nouvelle formation.
    const chosen = [...placedIds.value].map((id) => toSquadPlayer(cards.value.get(id)!))
    starters.value = bestPlacement(next, chosen, createRng(1)).starters
  } else {
    starters.value = Array(11).fill(null)
  }
  selected.value = 0
}

function fitText(card: SquadCard, slotIndex: number) {
  const slot = slots.value[slotIndex]!
  const factor = fitFactor(card, slot)
  return factor === 1 ? FIT_LABELS.exact : `${FIT_LABELS[fitKind(card, slot)]} (−${Math.round((1 - factor) * 100)} %)`
}

function place(card: SquadCard) {
  if (selected.value === null) return
  const next = [...starters.value]
  const from = next.indexOf(card.player_id)
  // Un joueur déjà placé échange sa place avec celui de la place choisie.
  if (from >= 0) next[from] = next[selected.value] ?? null
  next[selected.value] = card.player_id
  starters.value = next
  saved.value = false
  const empty = next.findIndex((id) => id === null)
  selected.value = empty >= 0 ? empty : selected.value
}

function remove(index: number) {
  const next = [...starters.value]
  next[index] = null
  starters.value = next
  selected.value = index
  saved.value = false
}

function fillAuto() {
  if (!squad.value) return
  const lineup = autoLineup(Date.now() % 100000, squad.value.cards.map(toSquadPlayer))
  formation.value = lineup.formation
  starters.value = lineup.starters
  saved.value = false
}

async function save() {
  error.value = ''
  pending.value = true
  try {
    await saveLineup(props.id, formation.value, style.value, starters.value as string[])
    saved.value = true
  } catch (e) {
    error.value = leagueErrorMessage(e)
  } finally {
    pending.value = false
  }
}

const formLabel = (card: SquadCard) => {
  const m = formModifier(card.form_streak)
  return m === 0 ? null : `${m > 0 ? '+' : ''}${(m * 100).toFixed(0)} %`
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-5 lg:grid lg:grid-cols-[13rem_1fr_20rem] lg:content-start lg:items-start lg:gap-x-5">
    <p v-if="error" class="text-sm text-danger lg:col-span-3" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted lg:col-span-3">Chargement…</p>
    <p v-else-if="!squad" class="rounded-xl bg-surface p-4 text-muted lg:col-span-3">Pas encore de groupe : le tirage n'a pas eu lieu.</p>

    <template v-if="squad">
      <header class="lg:col-span-3">
        <h1 class="text-3xl">Composition</h1>
        <p class="text-muted">Semaine {{ squad.week.number }} · match {{ formatMatchDate(squad.week.match_at) }}</p>
        <p class="text-sm text-muted">Sans composition au coup d'envoi, onze joueurs et placement sont tirés au hasard.</p>
        <WeekMoodCard class="mt-3 lg:max-w-3xl" :cards="squad.cards" :current="formation" can-apply @apply="setFormation" />
      </header>

      <section class="space-y-2 lg:col-start-1 lg:row-start-2">
        <h2 class="text-lg">Formation</h2>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="f in FORMATION_IDS"
            :key="f"
            type="button"
            class="rounded-full border px-4 py-2 text-sm font-semibold"
            :class="f === formation ? 'border-action bg-action text-action-ink' : 'border-line'"
            @click="setFormation(f)"
          >
            {{ f }}
          </button>
        </div>
      </section>

      <section class="space-y-2 lg:col-start-1 lg:row-start-3">
        <h2 class="text-lg">Style</h2>
        <div class="grid grid-cols-2 gap-2 lg:grid-cols-1">
          <button
            v-for="s in STYLES"
            :key="s"
            type="button"
            class="rounded-xl border px-3 py-2 text-left text-sm"
            :class="s === style ? 'border-action bg-action/15' : 'border-line'"
            @click="((style = s), (saved = false))"
          >
            <span class="block font-semibold">{{ STYLE_LABELS[s] }}</span>
            <span class="text-xs text-muted">bat {{ STYLE_LABELS[STYLE_BEATS[s]].toLowerCase() }}</span>
          </button>
        </div>
      </section>

      <section class="space-y-3 rounded-xl bg-pitch p-3 lg:col-start-2 lg:row-span-3 lg:row-start-2 lg:flex lg:min-h-[36rem] lg:flex-col lg:justify-around lg:space-y-0 lg:self-stretch lg:p-5">
        <div v-for="row in rows" :key="row.line" class="flex justify-around gap-2">
          <button
            v-for="slot in row.slots"
            :key="slot.index"
            type="button"
            class="flex min-h-14 w-[4.5rem] flex-col lg:min-h-16 lg:w-24 lg:text-sm items-center justify-center rounded-lg border-2 px-1 text-center text-xs"
            :class="[
              selected === slot.index ? 'border-reward' : 'border-transparent',
              starters[slot.index] ? 'bg-night/80' : 'bg-night/30',
            ]"
            @click="selected = slot.index"
            @dblclick="remove(slot.index)"
          >
            <template v-if="starters[slot.index] && cards.get(starters[slot.index]!)">
              <span class="w-full truncate font-semibold">{{ cards.get(starters[slot.index]!)!.name.split(' ').slice(-1)[0] }}</span>
              <span class="text-reward">{{ '★'.repeat(cards.get(starters[slot.index]!)!.stars) }}</span>
              <span
                v-if="fitFactor(cards.get(starters[slot.index]!)!, slot.position) < 1"
                class="text-danger"
              >hors poste</span>
            </template>
            <span v-else class="text-muted">{{ slot.position }}</span>
          </button>
        </div>
        <p class="text-center text-xs text-ink/70">Clique une place, puis un joueur. Double-clic (ou double-touche) pour la vider.</p>
      </section>

      <section class="space-y-2 lg:sticky lg:top-8 lg:col-start-3 lg:row-span-3 lg:row-start-2 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:pr-1">
        <h2 class="text-lg">
          Joueurs
          <span v-if="selected !== null" class="text-sm font-normal text-muted normal-case">
            pour la place « {{ POSITION_LABELS[slots[selected]!] }} »
          </span>
        </h2>
        <ul class="space-y-1">
          <li v-for="card in squad.cards" :key="card.player_id">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left"
              :class="placedIds.has(card.player_id) ? 'border-action/50 bg-action/10' : 'border-line bg-surface'"
              @click="place(card)"
            >
              <span class="w-9 text-xs font-bold text-muted">{{ card.position }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ card.name }}</span>
                <span v-if="selected !== null" class="block text-xs text-muted">{{ fitText(card, selected) }}</span>
              </span>
              <span v-if="formLabel(card)" class="text-xs" :class="formLabel(card)!.startsWith('+') ? 'text-action' : 'text-danger'">
                forme {{ formLabel(card) }}
              </span>
              <span class="text-reward">{{ '★'.repeat(card.stars) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <div class="sticky bottom-3 grid gap-2 lg:static lg:col-start-1 lg:row-start-4">
        <button type="button" class="btn-secondary bg-night" :disabled="pending" @click="fillAuto">Composition automatique</button>
        <button type="button" class="btn-primary" :disabled="pending || !complete" @click="save">
          {{ saved ? 'Enregistrée ✓' : complete ? 'Enregistrer' : `Encore ${11 - placedIds.size} joueur(s)` }}
        </button>
      </div>
    </template>
  </div>
</template>
