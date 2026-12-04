<script setup lang="ts">
// Carte mystère, plein écran : confirmation → le joueur donné part → la carte mystère tremble (lueur selon
// l'issue, déjà connue du serveur) → elle se retourne. Même habillage que l'ouverture de la pochette.
import { computed, onUnmounted, ref } from 'vue'
import { leagueErrorMessage } from '@/lib/leagueRules'
import { OUTCOME_TEXT, type MysterySwap } from '@/lib/mystery'
import { tierOf } from '@/lib/pack'
import { POSITION_LABELS, type SquadCard } from '@/lib/squad'
import { openMysteryCard } from '@/services/squad'

const props = defineProps<{
  leagueId: string
  card: SquadCard
  logo: { path: string } | null
  club: { name: string; primary_color: string; secondary_color: string } | null
}>()
const emit = defineEmits<{ close: []; done: [swap: MysterySwap] }>()

type Phase = 'confirm' | 'sending' | 'charging' | 'revealed'
const phase = ref<Phase>('confirm')
const swap = ref<MysterySwap | null>(null)
const error = ref('')
const outGone = ref(false)
const flipped = ref(false)
const confetti = ref<{ key: number; pieces: { x: number; y: number; r: number; delay: number; color: string }[] } | null>(null)

let timers: ReturnType<typeof setTimeout>[] = []
const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms))
const wait = (ms: number) => new Promise((resolve) => later(() => resolve(null), ms))
onUnmounted(() => timers.forEach(clearTimeout))

const received = computed(() => swap.value?.in ?? null)
const outcome = computed(() => swap.value?.outcome ?? null)
// Suspense plus long pour le gros lot.
const chargeMs = computed(() => (outcome.value === 'legend' ? 2600 : outcome.value === 'better' ? 2000 : 1600))

const message = computed(() => {
  if (phase.value === 'confirm')
    return {
      title: 'Carte mystère',
      text: `Échange ${props.card.name} contre un joueur inconnu de la même ligne. Mieux, pareil ou moins bien : c’est définitif.`,
    }
  if (phase.value === 'sending') return { title: 'Mélange…', text: '' }
  if (phase.value === 'charging') return { title: outcome.value === 'legend' ? 'Ça brille fort…' : 'Ça vient…', text: 'Touche la carte pour la retourner.' }
  return outcome.value ? OUTCOME_TEXT[outcome.value] : { title: '', text: '' }
})

async function confirm() {
  if (phase.value !== 'confirm') return
  error.value = ''
  phase.value = 'sending'
  outGone.value = true
  try {
    // Le serveur tranche tout de suite ; l'animation ne fait que dévoiler un résultat déjà enregistré.
    const [result] = await Promise.all([openMysteryCard(props.leagueId, props.card.player_id), wait(700)])
    swap.value = result
    phase.value = 'charging'
    later(reveal, chargeMs.value)
  } catch (e) {
    error.value = leagueErrorMessage(e)
    outGone.value = false
    phase.value = 'confirm'
  }
}

function reveal() {
  if (phase.value !== 'charging') return
  timers.forEach(clearTimeout)
  timers = []
  phase.value = 'revealed'
  flipped.value = true
  if (outcome.value === 'legend') later(() => burst(70), 320)
  else if (outcome.value === 'better') later(() => burst(30), 320)
}

function burst(n: number) {
  const colors = ['#35d0ba', '#ffc93c', '#fff8ec', '#1f7a4d']
  confetti.value = {
    key: Date.now(),
    pieces: Array.from({ length: n }, (_, k) => ({
      x: Math.random() * 360 - 180,
      y: Math.random() * -320 + 40,
      r: Math.random() * 720,
      delay: Math.random() * 0.15,
      color: colors[k % colors.length]!,
    })),
  }
}

const stars = (n: number) => '★'.repeat(n)
</script>

<template>
  <div class="mystery-screen fixed inset-0 z-50 flex flex-col text-ink" role="dialog" aria-modal="true" aria-label="Carte mystère">
    <div class="mx-auto flex h-full w-full max-w-md flex-col px-4 pt-[max(14px,env(safe-area-inset-top))] pb-[max(18px,env(safe-area-inset-bottom))]">
      <header class="flex min-h-11 items-center gap-2 text-sm text-muted">
        <span>Carte mystère<template v-if="club"> · {{ club.name }}</template></span>
        <button v-if="phase === 'confirm'" class="ml-auto min-h-11 px-2 font-semibold text-ink" @click="emit('close')">Annuler</button>
      </header>

      <div class="stage relative grid flex-1 place-items-center">
        <!-- Joueur donné -->
        <div v-if="phase === 'confirm' || phase === 'sending'" class="card up" :class="[`t-${tierOf(card.stars)}`, { leave: outGone }]">
          <div class="inner">
            <div class="face">
              <div class="relative grid h-[58%] place-items-end overflow-hidden bg-night-deep">
                <img v-if="card.photo_url" :src="card.photo_url" :alt="card.name" class="absolute inset-0 size-full object-cover object-top" />
                <svg v-else viewBox="0 0 64 64" class="h-[90%] w-[70%] text-line" aria-hidden="true">
                  <circle cx="32" cy="24" r="11" fill="currentColor" />
                  <path d="M10 64c0-14 10-24 22-24s22 10 22 24z" fill="currentColor" />
                </svg>
                <span class="tag">{{ card.position }}</span>
              </div>
              <div class="flex flex-1 flex-col items-center px-3 py-2 text-center">
                <p class="font-display text-2xl leading-none font-black uppercase text-balance">{{ card.name }}</p>
                <p class="mt-1 text-sm text-muted">{{ POSITION_LABELS[card.position] }}<template v-if="card.years"> · {{ card.years }}</template></p>
                <p class="mt-auto text-2xl leading-none tracking-wide text-reward" :aria-label="`${card.stars} étoiles`">
                  {{ stars(card.stars) }}<span class="text-line">{{ stars(5 - card.stars) }}</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- Carte mystère -->
        <button
          v-else-if="received"
          type="button"
          class="card deal"
          :class="[`t-${tierOf(received.stars)}`, `o-${outcome}`, { charging: phase === 'charging', up: flipped, pop: flipped }]"
          :style="{ '--charge': `${chargeMs}ms` }"
          :aria-label="phase === 'charging' ? 'Retourner la carte' : received.name"
          @click="reveal"
        >
          <span class="inner">
            <span class="back">
              <img v-if="logo" :src="logo.path" alt="" class="h-28 w-24 object-contain opacity-80" />
              <span
                v-else-if="club"
                class="crest-fallback size-24"
                :style="{ background: `linear-gradient(135deg, ${club.primary_color} 50%, ${club.secondary_color} 50%)` }"
              />
              <b class="qmark font-display font-black">?</b>
            </span>
            <span class="face">
              <span class="relative grid h-[58%] place-items-end overflow-hidden bg-night-deep">
                <img
                  v-if="received.photo_url"
                  :src="received.photo_url"
                  :alt="received.name"
                  :title="received.photo_author ? `${received.photo_author} · ${received.photo_license}` : undefined"
                  class="absolute inset-0 size-full object-cover object-top"
                />
                <svg v-else viewBox="0 0 64 64" class="h-[90%] w-[70%] text-line" aria-hidden="true">
                  <circle cx="32" cy="24" r="11" fill="currentColor" />
                  <path d="M10 64c0-14 10-24 22-24s22 10 22 24z" fill="currentColor" />
                </svg>
                <span class="tag">{{ tierOf(received.stars) === 'legend' ? 'Légende' : received.position }}</span>
                <img v-if="logo" :src="logo.path" alt="" class="absolute top-2 right-2 h-8 w-7 object-contain" />
              </span>
              <span class="flex flex-1 flex-col items-center px-3 py-2 text-center">
                <span class="font-display text-2xl leading-none font-black uppercase text-balance">{{ received.name }}</span>
                <span class="mt-1 text-sm text-muted">{{ POSITION_LABELS[received.position] }}<template v-if="received.years"> · {{ received.years }}</template></span>
                <span v-if="received.appearances" class="text-sm font-semibold">
                  {{ received.appearances }} {{ received.appearances > 1 ? 'matchs' : 'match' }} au club
                </span>
                <span class="mt-auto text-2xl leading-none tracking-wide text-reward" :aria-label="`${received.stars} étoiles`">
                  {{ stars(received.stars) }}<span class="text-line">{{ stars(5 - received.stars) }}</span>
                </span>
              </span>
            </span>
          </span>
        </button>

        <div v-if="confetti" :key="confetti.key" class="pointer-events-none absolute inset-0" aria-hidden="true">
          <i
            v-for="(p, k) in confetti.pieces"
            :key="k"
            class="confetti"
            :style="{ background: p.color, '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${p.r}deg`, animationDelay: `${p.delay}s` }"
          />
        </div>
      </div>

      <div class="min-h-20 text-center" aria-live="polite">
        <h2 class="mt-1.5 mb-1 text-3xl leading-none">{{ message.title || ' ' }}</h2>
        <p class="text-[15px] text-muted">{{ message.text }}</p>
        <p v-if="phase === 'revealed' && swap" class="mt-1 text-sm">
          <span class="text-muted line-through">{{ swap.out.name }} {{ stars(swap.out.stars) }}</span>
          →
          <b>{{ swap.in.name }}</b> <span class="text-reward">{{ stars(swap.in.stars) }}</span>
        </p>
        <p v-if="error" class="mt-1 text-sm text-danger" role="alert">{{ error }}</p>
      </div>
      <div class="mt-2 flex gap-2.5">
        <template v-if="phase === 'confirm'">
          <button class="btn-primary min-h-13 flex-1" @click="confirm">Échanger</button>
          <button class="btn-secondary min-h-13 w-auto flex-[0.6]" @click="emit('close')">Garder</button>
        </template>
        <button v-else-if="phase === 'charging'" class="btn-primary min-h-13 flex-1" @click="reveal">Retourner</button>
        <button v-else-if="phase === 'revealed' && swap" class="btn-primary min-h-13 flex-1" @click="emit('done', swap)">Voir mon groupe</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mystery-screen {
  background: radial-gradient(120% 60% at 50% 0%, #3a2a6b 0%, var(--color-night) 55%, var(--color-night-deep) 100%);
  overscroll-behavior: contain;
}
.stage { perspective: 1000px; }
.crest-fallback { display: inline-block; border-radius: 9999px; border: 2px solid rgb(255 248 236 / 0.4); }

.card { position: relative; display: block; width: 236px; height: 340px; user-select: none; transition: transform 0.6s cubic-bezier(0.3, 0.6, 0.4, 1), opacity 0.6s; }
.card.leave { transform: translate(-40px, -70vh) rotate(-18deg) scale(0.8); opacity: 0; }
.card.deal { animation: deal 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) backwards; }
.card.pop { animation: pop 0.5s ease-out 0.3s; }
.inner { position: absolute; inset: 0; display: block; transform-style: preserve-3d; transition: transform 0.65s cubic-bezier(0.2, 0.8, 0.2, 1); }
.card.up .inner { transform: rotateY(180deg); }
.back, .face { position: absolute; inset: 0; overflow: hidden; border-radius: 18px; backface-visibility: hidden; box-shadow: 0 18px 30px #0007; }
.back { display: grid; place-items: center; border: 3px solid var(--color-line); background: radial-gradient(circle at 50% 45%, #2b2350, var(--color-night-deep)); }
.back::before { content: ''; position: absolute; inset: 10px; border: 1px solid rgb(255 201 60 / 0.35); border-radius: 12px; }
.back > * { grid-area: 1 / 1; }
.qmark { font-size: 120px; line-height: 1; color: #fff8ec; text-shadow: 0 4px 0 #0008; opacity: 0.9; }
.face { display: flex; flex-direction: column; transform: rotateY(180deg); border: 3px solid var(--bc); background: linear-gradient(165deg, var(--c1), var(--c2)); text-align: center; }
.tag { position: absolute; top: 10px; left: 10px; border-radius: 9999px; background: #0009; padding: 2px 9px; font-size: 12px; font-weight: 700; }
.t-legend .tag { background: var(--color-reward); color: #2a2108; }
.t-standard { --bc: var(--color-line); --c1: var(--color-surface); --c2: var(--color-night-deep); }
.t-good { --bc: var(--color-action); --c1: #1d4a63; --c2: var(--color-night-deep); }
.t-legend { --bc: var(--color-reward); --c1: #6b5414; --c2: #2a2108; }
.t-legend .face::after, .t-good .face::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen;
  background: linear-gradient(120deg, transparent 25%, #ffffff40 40%, #35d0ba40 50%, #ffc93c50 60%, transparent 75%);
  background-size: 250% 250%; animation: holo 2.4s linear infinite;
}
.t-good .face::after { opacity: 0.45; }

/* Lueur pendant la charge : couleur de l'issue, de plus en plus forte. */
.o-legend { --glow: #ffc93c; }
.o-better { --glow: #35d0ba; }
.o-equal { --glow: #fff8ec; }
.o-worse { --glow: #7d8aa3; }
.card.charging { animation: deal 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) backwards, tremble 0.32s ease-in-out 0.6s infinite; }
.card.charging .back { border-color: var(--glow); animation: charge var(--charge) ease-in forwards; }
.card.charging.o-legend { animation: deal 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) backwards, tremble 0.2s ease-in-out 0.6s infinite; }

.confetti { position: absolute; left: 50%; top: 45%; width: 9px; height: 14px; border-radius: 2px; animation: conf 1.4s ease-out forwards; }

@keyframes deal { from { translate: 0 60vh; rotate: -8deg; opacity: 0; } }
@keyframes pop { 45% { scale: 1.08; } }
@keyframes tremble { 25% { rotate: -2deg; } 75% { rotate: 2deg; } }
@keyframes charge {
  from { box-shadow: 0 18px 30px #0007, 0 0 0 0 transparent; }
  to { box-shadow: 0 18px 30px #0007, 0 0 0 4px var(--glow), 0 0 60px 10px var(--glow); }
}
@keyframes holo { to { background-position: 250% 250%; } }
@keyframes conf { to { transform: translate(var(--x), var(--y)) rotate(var(--r)); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}
</style>
