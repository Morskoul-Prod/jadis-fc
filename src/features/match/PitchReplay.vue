<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { PITCH, ReplayEngine, type PitchRating, type ReplayInput } from '@/lib/replay'
import { ratingTone } from '@/lib/stats'

const props = defineProps<{ input: ReplayInput; homeName: string; awayName: string; ratings?: Map<string, PitchRating> }>()

const COLORS = { home: { fill: '#35d0ba', ink: '#062b26' }, away: { fill: '#ffc93c', ink: '#10233f' } } as const
/** Couleurs des notes, mêmes paliers que la liste sous le terrain (charte : reward, action, night-deep, danger). */
const TONES = {
  great: { fill: '#ffc93c', ink: '#0a1830' },
  good: { fill: '#35d0ba', ink: '#062b26' },
  average: { fill: '#0a1830', ink: '#fff8ec' },
  poor: { fill: '#ffb4a2', ink: '#0a1830' },
} as const
/** Nom court sous le joueur : sans le prénom (« Bernard Lama » → « Lama »), 12 caractères au plus. */
function shortName(name: string) {
  const parts = name.trim().split(/\s+/)
  const last = parts.length > 1 ? parts.slice(1).join(' ') : name
  return last.length > 12 ? `${last.slice(0, 11)}.` : last
}
const formatRating = (r: number) => r.toFixed(1).replace('.', ',')
const SPEEDS = [1, 2, 4]

const engine = shallowRef(new ReplayEngine(props.input))
const frame = ref(0)
const playing = ref(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
const speed = ref(1)
let raf = 0
let last = 0

function loop(now: number) {
  const real = Math.min(0.05, (now - last) / 1000)
  last = now
  // Le ralenti suit le temps réel : le ×2 / ×4 ne l'accélère pas.
  engine.value.tick(playing.value ? real * (engine.value.mode === 'slowmo' ? 1 : speed.value) : 0)
  frame.value++
  raf = requestAnimationFrame(loop)
}
onMounted(() => {
  last = performance.now()
  raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))

// Relu à chaque image : le moteur n'est pas réactif, `frame` déclenche l'affichage.
const snap = computed(() => {
  void frame.value
  const e = engine.value
  return {
    players: e.players.map((p) => {
      const r = e.ended ? props.ratings?.get(p.id) : undefined
      return {
        id: `${p.side}${p.id}`,
        side: p.side,
        pos: p.pos,
        x: p.x,
        y: p.y,
        note: r ? { text: formatRating(r.rating), tone: TONES[ratingTone(r.rating)], motm: r.manOfTheMatch, name: shortName(p.name) } : null,
      }
    }),
    ball: { ...e.ball },
    carrier: e.carrier ? { x: e.carrier.x, y: e.carrier.y, name: e.carrier.name } : null,
    clock: Math.min(90, Math.floor(e.clock)),
    score: { ...e.score },
    caption: e.caption,
    flash: e.flash > 0,
    ended: e.ended,
    feed: e.feed,
    slow: e.slowMotion,
  }
})

const reset = () => {
  engine.value.reset()
  playing.value = true
}
const slowMotions = ref(true)
function toggleSlowMotions() {
  slowMotions.value = !slowMotions.value
  engine.value.slowMotionEnabled = slowMotions.value
  if (!slowMotions.value) engine.value.skipSlowMotion()
}
function nextAction() {
  if (engine.value.slowMotion) engine.value.skipSlowMotion()
  else engine.value.skipToNextAction()
}
const ICONS = { goal: '⚽', save: '🧤', miss: '💨', woodwork: '🥅' } as const
</script>

<template>
  <section class="space-y-3" aria-label="Rediffusion du match">
    <div class="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2">
      <span class="min-w-0 flex-1 truncate text-right text-sm font-medium">
        {{ homeName }} <span class="ml-1 inline-block size-2.5 rounded-full" :style="{ background: COLORS.home.fill }" />
      </span>
      <span class="min-w-20 text-center font-display text-4xl leading-none font-black text-reward">
        {{ snap.score.home }} - {{ snap.score.away }}
      </span>
      <span class="min-w-0 flex-1 truncate text-sm font-medium">
        <span class="mr-1 inline-block size-2.5 rounded-full" :style="{ background: COLORS.away.fill }" /> {{ awayName }}
      </span>
    </div>
    <p class="text-center text-sm font-bold tracking-wider text-action">{{ snap.ended ? 'Terminé' : `${snap.clock}'` }}</p>

    <div class="relative overflow-hidden rounded-2xl border-2" :class="snap.slow ? 'border-reward' : 'border-line'">
      <svg :class="{ 'slow-pitch': snap.slow }" :viewBox="`0 0 ${PITCH.w} ${PITCH.h}`" class="block h-auto w-full" role="img" aria-label="Terrain : position des joueurs et du ballon">
        <rect v-for="i in 10" :key="i" :x="(i - 1) * 10.5" y="0" width="10.5" :height="PITCH.h" :fill="i % 2 ? '#1f7a4d' : '#1c7047'" />
        <g fill="none" stroke="rgba(255,255,255,.75)" stroke-width=".35">
          <rect x="1" y="1" :width="PITCH.w - 2" :height="PITCH.h - 2" />
          <line :x1="PITCH.w / 2" y1="1" :x2="PITCH.w / 2" :y2="PITCH.h - 1" />
          <circle :cx="PITCH.w / 2" :cy="PITCH.h / 2" r="9.15" />
          <rect x="1" y="13.8" width="16" height="40.4" />
          <rect :x="PITCH.w - 17" y="13.8" width="16" height="40.4" />
          <rect x="1" y="24.8" width="5" height="18.4" />
          <rect :x="PITCH.w - 6" y="24.8" width="5" height="18.4" />
        </g>
        <rect x="-.2" y="30.3" width="1.2" height="7.4" fill="rgba(255,255,255,.35)" />
        <rect :x="PITCH.w - 1" y="30.3" width="1.2" height="7.4" fill="rgba(255,255,255,.35)" />

        <g v-for="p in snap.players" :key="p.id" :transform="`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`">
          <circle r="2.3" :fill="COLORS[p.side].fill" stroke="#0a1830" stroke-width=".35" />
          <text y=".7" text-anchor="middle" font-size="1.7" font-weight="700" :fill="COLORS[p.side].ink" font-family="Inter, sans-serif">{{ p.pos }}</text>
          <!-- Fin du match : note (couleur selon le palier), nom et étoile de l'homme du match -->
          <template v-if="p.note">
            <text v-if="p.note.motm" x="2" y="-1.2" font-size="2.4" fill="#ffc93c" stroke="#0a1830" stroke-width=".5" paint-order="stroke">★</text>
            <rect x="-2.7" y="2.7" width="5.4" height="2.7" rx=".7" :fill="p.note.tone.fill" stroke="#0a1830" stroke-width=".25" />
            <text y="4.6" text-anchor="middle" font-size="1.9" font-weight="800" :fill="p.note.tone.ink" font-family="Inter, sans-serif">{{ p.note.text }}</text>
            <text
              y="7.4"
              text-anchor="middle"
              font-size="1.6"
              font-weight="600"
              fill="#fff"
              stroke="#0a1830"
              stroke-width=".5"
              paint-order="stroke"
              font-family="Inter, sans-serif"
            >
              {{ p.note.name }}
            </text>
          </template>
        </g>

        <template v-if="snap.carrier">
          <circle :cx="snap.carrier.x" :cy="snap.carrier.y" r="3.4" fill="none" stroke="#fff" stroke-width=".4" opacity=".9" />
          <text
            :x="snap.carrier.x"
            :y="snap.carrier.y - 4.2"
            text-anchor="middle"
            font-size="2.6"
            font-weight="700"
            fill="#fff"
            stroke="#0a1830"
            stroke-width=".7"
            paint-order="stroke"
            font-family="Inter, sans-serif"
          >
            {{ snap.carrier.name }}
          </text>
        </template>

        <ellipse :cx="snap.ball.x + snap.ball.z * 0.3" :cy="snap.ball.y + 0.8" rx="1.1" ry=".5" fill="rgba(0,0,0,.35)" />
        <circle :cx="snap.ball.x" :cy="snap.ball.y - snap.ball.z" :r="1.15 + snap.ball.z * 0.12" fill="#fff" stroke="#0a1830" stroke-width=".3" />
      </svg>
      <div class="pointer-events-none absolute inset-0 grid place-items-center transition-opacity" :class="snap.flash ? 'opacity-100' : 'opacity-0'" aria-hidden="true">
        <span class="font-display text-6xl font-black text-reward uppercase" style="text-shadow: 0 3px 0 #10233f, 0 0 24px #000">But !</span>
      </div>

      <!-- Ralenti du but : bandeaux, repère et bouton pour passer -->
      <template v-if="snap.slow">
        <div class="pointer-events-none absolute inset-x-0 top-0 h-[9%] bg-night-deep/85" aria-hidden="true" />
        <div class="pointer-events-none absolute inset-x-0 bottom-0 h-[9%] bg-night-deep/85" aria-hidden="true" />
        <span class="slow-badge absolute top-[12%] left-2.5 rounded-md bg-reward px-2 py-0.5 font-display text-sm font-black tracking-wider text-night uppercase">
          ◉ Ralenti · {{ snap.slow.minute }}'
        </span>
        <button
          type="button"
          class="absolute right-2 bottom-[12%] min-h-11 rounded-xl bg-night-deep/85 px-3 text-sm font-bold text-ink ring-1 ring-reward"
          @click="engine.skipSlowMotion()"
        >
          Passer ⏭
        </button>
        <div class="absolute inset-x-0 bottom-0 h-1 bg-night-deep/60" aria-hidden="true">
          <div class="h-full bg-reward" :style="{ width: `${(snap.slow.progress * 100).toFixed(1)}%` }" />
        </div>
      </template>
    </div>

    <p class="min-h-11 rounded-xl border border-line bg-surface px-3 py-2 text-sm italic" role="status" aria-live="polite">{{ snap.caption }}</p>

    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="rounded-xl border px-3 py-2 text-sm font-bold" :class="playing ? 'border-action bg-action text-action-ink' : 'border-line'" @click="playing = !playing">
        {{ playing ? '⏸ Pause' : '▶ Lecture' }}
      </button>
      <button
        v-for="s in SPEEDS"
        :key="s"
        type="button"
        class="rounded-xl border px-3 py-2 text-sm font-bold"
        :class="speed === s ? 'border-action bg-action text-action-ink' : 'border-line'"
        :aria-pressed="speed === s"
        @click="speed = s"
      >
        ×{{ s }}
      </button>
      <span class="flex-1" />
      <button
        type="button"
        class="rounded-xl border px-3 py-2 text-sm font-bold"
        :class="slowMotions ? 'border-reward text-reward' : 'border-line text-muted'"
        :aria-pressed="slowMotions"
        title="Ralenti de chaque but"
        @click="toggleSlowMotions"
      >
        🎬<span class="sr-only"> Ralentis</span>
      </button>
      <button type="button" class="rounded-xl border border-line px-3 py-2 text-sm font-bold" :disabled="snap.ended" @click="nextAction">⏭ Action</button>
      <button type="button" class="rounded-xl border border-line px-3 py-2 text-sm font-bold" aria-label="Rejouer" @click="reset">↻</button>
    </div>

    <ul v-if="snap.feed.length" class="space-y-1.5">
      <li
        v-for="(item, i) in snap.feed"
        :key="`${item.minute}${i}`"
        class="rounded-lg bg-surface px-3 py-2 text-sm"
        :class="item.kind === 'goal' ? 'border-l-4 border-reward' : ''"
      >
        <span class="mr-1.5 font-bold text-reward">{{ item.minute }}'</span>{{ ICONS[item.kind] }} {{ item.text }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.slow-pitch {
  filter: saturate(0.7) contrast(1.08);
}
.slow-badge {
  animation: blink 1.2s steps(2, start) infinite;
}
@keyframes blink {
  to { opacity: 0.55; }
}
@media (prefers-reduced-motion: reduce) {
  .slow-badge { animation: none; }
}
</style>
