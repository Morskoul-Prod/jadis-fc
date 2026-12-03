<script setup lang="ts">
// Ouverture de la pochette du tirage, plein écran sur l'accueil.
// Scellée → déchirée → pile de vignettes (mode auto, pause au toucher) → podium des mieux notés.
import { computed, onUnmounted, ref } from 'vue'
import { autoDelays, podium, revealOrder, tierOf } from '@/lib/pack'
import { POSITION_LABELS, type SquadCard } from '@/lib/squad'
import WeekMoodCard from '@/features/squad/WeekMoodCard.vue'

const props = defineProps<{
  cards: SquadCard[]
  weekId: string
  weekNumber: number
  logo: { path: string } | null
  club: { name: string; primary_color: string; secondary_color: string } | null
}>()
const emit = defineEmits<{ open: []; later: []; close: []; squad: [] }>()

type Phase = 'sealed' | 'opening' | 'reveal' | 'recap'
const phase = ref<Phase>('sealed')
const torn = ref(false)
const dropped = ref(false)
const dealt = ref(false)
const index = ref(0)
const flipped = ref(false)
const auto = ref(true)
const exits = ref<Record<number, number>>({})
const drag = ref<{ x0: number; dx: number } | null>(null)
const confetti = ref<{ key: number; pieces: { x: number; y: number; r: number; delay: number; color: string }[] } | null>(null)

const order = computed(() => revealOrder(props.cards, props.weekId))
const best = computed(() => podium(props.cards, props.weekId))
const rest = computed(() => {
  const top = new Set(best.value.map((c) => c.player_id))
  return [...order.value].reverse().filter((c) => !top.has(c.player_id))
})
const totalStars = computed(() => props.cards.reduce((t, c) => t + c.stars, 0))
const current = computed(() => order.value[index.value] ?? null)
const isLast = computed(() => index.value === order.value.length - 1)

const message = computed(() => {
  const card = current.value
  if (phase.value === 'sealed') return { title: 'Le tirage est fait !', text: `Ton groupe de la semaine ${props.weekNumber} t'attend dans cette pochette.` }
  if (phase.value === 'opening') return { title: 'Ça s’ouvre…', text: '' }
  if (phase.value === 'recap') return { title: 'Ton groupe est prêt', text: `${totalStars.value} étoiles au total · compose ton onze avant samedi 21 h.` }
  if (!card) return { title: '', text: '' }
  const pause = auto.value ? '' : flipped.value ? 'En pause · touche ou glisse la vignette pour avancer.' : 'En pause · touche la vignette pour la retourner.'
  if (flipped.value) {
    const legend = tierOf(card.stars) === 'legend'
    return {
      title: legend ? 'Légende !' : card.name,
      text: pause || (legend ? `${card.name} rejoint ton groupe.` : `${POSITION_LABELS[card.position]} · ${card.stars} étoile${card.stars > 1 ? 's' : ''}`),
    }
  }
  if (isLast.value) return { title: 'Dernière vignette…', text: pause || 'La mieux notée du groupe.' }
  if (tierOf(card.stars) === 'legend') return { title: 'Ça brille…', text: pause || 'Une légende se cache sous ce blason.' }
  return { title: '', text: pause || 'Touche la vignette pour faire une pause.' }
})

// Minuteurs : tous annulés à la fermeture.
let timers: ReturnType<typeof setTimeout>[] = []
let autoTimer: ReturnType<typeof setTimeout> | undefined
const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms))
const clearAuto = () => clearTimeout(autoTimer)
onUnmounted(() => {
  timers.forEach(clearTimeout)
  clearAuto()
})

function open() {
  if (phase.value !== 'sealed') return
  phase.value = 'opening'
  emit('open')
  later(() => (torn.value = true), 1000)
  later(() => (dropped.value = true), 1700)
  later(() => {
    phase.value = 'reveal'
    later(() => (dealt.value = true), 600 + Math.min(order.value.length, 6) * 70)
    schedule()
  }, 2100)
}

function schedule() {
  clearAuto()
  if (!auto.value || phase.value !== 'reveal' || !current.value) return
  const { flip: f, hold } = autoDelays(current.value.stars)
  autoTimer = flipped.value ? setTimeout(() => next(-1), hold) : setTimeout(flip, f)
}

function setAuto(value: boolean) {
  auto.value = value
  value ? schedule() : clearAuto()
}

function flip() {
  const card = current.value
  if (flipped.value || phase.value !== 'reveal' || !card) return
  flipped.value = true
  const tier = tierOf(card.stars)
  if (tier === 'legend') later(() => burst(card.stars === 5 ? 70 : 30), 320)
  schedule()
}

function next(dir: number) {
  if (!flipped.value || phase.value !== 'reveal') return
  clearAuto()
  exits.value = { ...exits.value, [index.value]: dir }
  drag.value = null
  flipped.value = false
  if (isLast.value) {
    later(finish, 350)
    return
  }
  index.value++
  schedule()
}

function finish() {
  clearAuto()
  phase.value = 'recap'
  burst(40)
}

function skip() {
  timers.forEach(clearTimeout)
  timers = []
  finish()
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

// Toucher la vignette du dessus : en auto, met en pause ; sinon retourne, puis fait passer (toucher ou glisser).
function onDown(e: PointerEvent, j: number) {
  if (j !== index.value || phase.value !== 'reveal') return
  clearAuto()
  drag.value = { x0: e.clientX, dx: 0 }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (!drag.value || !flipped.value || auto.value) return
  drag.value = { ...drag.value, dx: e.clientX - drag.value.x0 }
}
function onUp() {
  const d = drag.value
  if (!d) return
  drag.value = null
  if (auto.value) return setAuto(false)
  if (!flipped.value) return flip()
  if (Math.abs(d.dx) > 70) next(Math.sign(d.dx))
  else if (Math.abs(d.dx) < 6) next(-1)
}
function onCancel() {
  drag.value = null
  schedule()
}

function cardStyle(j: number) {
  const d = j - index.value
  if (j in exits.value) {
    const dir = exits.value[j]!
    return { translate: `${dir * 140}% -20px`, rotate: `${dir * 22}deg`, opacity: 0, zIndex: 101 }
  }
  const style: Record<string, string | number> = {
    '--d': Math.min(d, 3),
    zIndex: 100 - d,
    opacity: d > 3 ? 0 : 1,
  }
  if (!dealt.value) style.animationDelay = `${Math.min(j, 5) * 70}ms`
  if (d === 0 && drag.value && drag.value.dx) {
    style.translate = `${drag.value.dx}px ${Math.abs(drag.value.dx) * -0.08}px`
    style.rotate = `${drag.value.dx / 18}deg`
  }
  return style
}
// On ne garde dans le DOM que la pile visible et la vignette qui part.
const visible = (j: number) => j >= index.value - 1 && j <= index.value + 4

const mainAction = computed(() => {
  if (phase.value === 'sealed') return { label: 'Ouvrir la pochette', run: open }
  if (phase.value === 'recap') return { label: 'Voir mon groupe', run: () => emit('squad') }
  if (phase.value === 'reveal') return auto.value ? { label: 'Pause', run: () => setAuto(false) } : { label: 'Reprendre', run: () => setAuto(true) }
  return null
})
</script>

<template>
  <div class="pack-screen fixed inset-0 z-50 flex flex-col text-ink" role="dialog" aria-modal="true" aria-label="Ouverture du tirage">
    <div class="mx-auto flex h-full w-full max-w-md flex-col px-4 pt-[max(14px,env(safe-area-inset-top))] pb-[max(18px,env(safe-area-inset-bottom))]">
      <header class="flex items-center gap-2 text-sm text-muted">
        <span>Semaine {{ weekNumber }}<template v-if="club"> · {{ club.name }}</template></span>
        <span v-if="phase === 'reveal'" class="ml-auto font-bold tabular-nums">{{ Math.min(index + 1, order.length) }} / {{ order.length }}</span>
        <button v-if="phase === 'recap'" class="ml-auto min-h-11 px-2 font-semibold text-ink" @click="emit('close')">Fermer</button>
      </header>

      <div class="stage relative grid flex-1 place-items-center">
        <!-- Pochette -->
        <template v-if="phase === 'sealed' || phase === 'opening'">
          <div class="glow" :class="{ on: torn }" />
          <button
            class="pack"
            :class="{ shake: phase === 'opening' && !torn, torn, gone: dropped }"
            aria-label="Ouvrir la pochette"
            @click="open"
          >
            <span class="pack-top" />
            <span class="pack-body">
              <span class="pack-label">
                <img v-if="logo" :src="logo.path" alt="" class="h-28 w-24 object-contain" />
                <span v-else-if="club" class="crest-fallback size-24" :style="{ background: `linear-gradient(135deg, ${club.primary_color} 50%, ${club.secondary_color} 50%)` }" />
                <b class="font-display text-4xl font-black uppercase">Jadis FC</b>
                <small class="rounded-full bg-action px-3 py-0.5 text-sm font-bold text-action-ink">Groupe de {{ cards.length }}</small>
              </span>
            </span>
          </button>
        </template>

        <!-- Pile de vignettes -->
        <template v-else-if="phase === 'reveal'">
          <template v-for="(card, j) in order" :key="card.player_id">
            <div
              v-if="visible(j)"
              class="card"
              :class="[
                `t-${tierOf(card.stars)}`,
                {
                  deal: !dealt,
                  top: j === index,
                  up: j < index || (j === index && flipped),
                  pop: j === index && flipped,
                  aura: j === index && !flipped && tierOf(card.stars) === 'legend',
                  drag: j === index && !!drag?.dx,
                },
              ]"
              :style="cardStyle(j)"
              @pointerdown="onDown($event, j)"
              @pointermove="onMove"
              @pointerup="onUp"
              @pointercancel="onCancel"
            >
              <div class="inner">
                <div class="back">
                  <img v-if="logo" :src="logo.path" alt="" class="h-32 w-28 object-contain" />
                  <span v-else-if="club" class="crest-fallback size-24" :style="{ background: `linear-gradient(135deg, ${club.primary_color} 50%, ${club.secondary_color} 50%)` }" />
                </div>
                <div class="face">
                  <div class="relative grid h-[58%] place-items-end overflow-hidden bg-night-deep">
                    <img
                      v-if="card.photo_url"
                      :src="card.photo_url"
                      :alt="card.name"
                      :title="card.photo_author ? `${card.photo_author} · ${card.photo_license}` : undefined"
                      class="absolute inset-0 size-full object-cover object-top"
                    />
                    <svg v-else viewBox="0 0 64 64" class="h-[90%] w-[70%] text-line" aria-hidden="true">
                      <circle cx="32" cy="24" r="11" fill="currentColor" />
                      <path d="M10 64c0-14 10-24 22-24s22 10 22 24z" fill="currentColor" />
                    </svg>
                    <span class="tag">{{ tierOf(card.stars) === 'legend' ? 'Légende' : card.position }}</span>
                    <img v-if="logo" :src="logo.path" alt="" class="absolute top-2 right-2 h-8 w-7 object-contain" />
                  </div>
                  <div class="flex flex-1 flex-col items-center px-3 py-2 text-center">
                    <p class="font-display text-2xl leading-none font-black uppercase text-balance">{{ card.name }}</p>
                    <p class="mt-1 text-sm text-muted">{{ POSITION_LABELS[card.position] }}<template v-if="card.years"> · {{ card.years }}</template></p>
                    <p v-if="card.appearances" class="text-sm font-semibold">
                      {{ card.appearances }} {{ card.appearances > 1 ? 'matchs' : 'match' }} au club
                    </p>
                    <p class="mt-auto text-2xl leading-none tracking-wide text-reward" :aria-label="`${card.stars} étoiles`">
                      {{ '★'.repeat(card.stars) }}<span class="text-line">{{ '★'.repeat(5 - card.stars) }}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </template>

        <!-- Récap -->
        <div v-else class="recap absolute inset-0 overflow-y-auto py-1">
          <WeekMoodCard class="mood-late mb-3" :cards="cards" />
          <h3 class="font-display text-xl font-black uppercase">Les mieux notés</h3>
          <div class="my-2 mb-4 grid grid-cols-[1fr_1.2fr_1fr] items-end gap-2">
            <div
              v-for="(card, k) in [best[1], best[0], best[2]].filter((c) => !!c)"
              :key="card!.player_id"
              class="podium relative overflow-hidden rounded-2xl border-2 px-1.5 text-center"
              :class="[`t-${tierOf(card!.stars)}`, k === 1 ? 'py-5' : 'py-3']"
            >
              <div class="text-sm tracking-wide text-reward">{{ '★'.repeat(card!.stars) }}</div>
              <b class="mt-1 block font-display leading-none font-black uppercase" :class="k === 1 ? 'text-2xl' : 'text-lg'">{{ card!.name }}</b>
              <span class="text-xs text-muted">{{ POSITION_LABELS[card!.position] }}</span>
            </div>
          </div>
          <h3 class="font-display text-xl font-black uppercase">Le reste du groupe</h3>
          <ul>
            <li v-for="card in rest" :key="card.player_id" class="flex items-center gap-3 border-b border-line/60 px-1 py-2 text-[15px]">
              <span class="w-16 shrink-0 text-sm text-reward">{{ '★'.repeat(card.stars) }}</span>
              <span class="truncate">{{ card.name }}</span>
              <span class="ml-auto shrink-0 text-sm text-muted">{{ card.position }}</span>
            </li>
          </ul>
        </div>

        <div v-if="confetti" :key="confetti.key" class="pointer-events-none absolute inset-0" aria-hidden="true">
          <i
            v-for="(p, k) in confetti.pieces"
            :key="k"
            class="confetti"
            :style="{ background: p.color, '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${p.r}deg`, animationDelay: `${p.delay}s` }"
          />
        </div>
      </div>

      <div class="min-h-16 text-center" aria-live="polite">
        <h2 class="mt-1.5 mb-1 text-3xl leading-none">{{ message.title || ' ' }}</h2>
        <p class="text-[15px] text-muted">{{ message.text }}</p>
      </div>
      <div class="mt-2 flex gap-2.5">
        <button v-if="mainAction" class="btn-primary min-h-13 flex-1" @click="mainAction.run()">{{ mainAction.label }}</button>
        <button v-if="phase === 'sealed'" class="btn-secondary min-h-13 w-auto flex-[0.6]" @click="emit('later')">Plus tard</button>
        <button v-if="phase === 'reveal'" class="btn-secondary min-h-13 w-auto flex-[0.6]" @click="skip">Tout voir</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pack-screen {
  background: radial-gradient(120% 60% at 50% 0%, #1f4a7a 0%, var(--color-night) 55%, var(--color-night-deep) 100%);
  overscroll-behavior: contain;
}
.stage { perspective: 1000px; }
.crest-fallback { display: inline-block; border-radius: 9999px; border: 2px solid rgb(255 248 236 / 0.4); }

/* Pochette */
.pack { position: relative; width: 220px; height: 320px; cursor: pointer; animation: float 3s ease-in-out infinite; filter: drop-shadow(0 30px 40px #000a); }
.pack-top, .pack-body {
  position: absolute; left: 0; right: 0; overflow: hidden; border: 2px solid var(--color-line);
  background: linear-gradient(115deg, var(--color-night-deep) 0%, var(--color-surface) 38%, #2f7f9c 48%, var(--color-surface) 58%, var(--color-night-deep) 100%);
}
.pack-top { top: 0; height: 44px; border-radius: 16px 16px 0 0; border-bottom: 2px dashed var(--color-action); }
.pack-body { top: 42px; bottom: 0; border-top: 0; border-radius: 0 0 16px 16px; }
.pack-top::after, .pack-body::after {
  content: ''; position: absolute; inset: -50%;
  background: linear-gradient(100deg, transparent 40%, rgb(53 208 186 / 0.25) 50%, transparent 60%);
  animation: shine 2.6s linear infinite;
}
.pack-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
.pack.shake { animation: shake 0.5s ease-in-out 2; }
.pack.torn .pack-top { animation: tear 0.7s cubic-bezier(0.3, 0.6, 0.4, 1) forwards; }
.pack.gone { animation: drop 0.6s ease-in forwards; }
.glow { position: absolute; width: 260px; height: 260px; border-radius: 50%; background: radial-gradient(var(--color-action), transparent 65%); opacity: 0; pointer-events: none; }
.glow.on { animation: flash 0.9s ease-out; }

/* Vignettes */
.card {
  --d: 0;
  position: absolute; width: 236px; height: 340px; touch-action: none; user-select: none;
  transform: translateY(calc(var(--d) * -12px)) scale(calc(1 - var(--d) * 0.05));
  transition: transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1), translate 0.45s cubic-bezier(0.3, 0.7, 0.3, 1), rotate 0.45s cubic-bezier(0.3, 0.7, 0.3, 1), opacity 0.35s;
}
.card.top { cursor: pointer; }
.card.drag { transition: none; }
.card.deal { animation: deal 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) backwards; }
.card.pop { animation: pop 0.5s ease-out 0.3s; }
.card.aura { animation: tremble 0.35s ease-in-out 2 0.5s; }
.inner { position: absolute; inset: 0; transform-style: preserve-3d; transition: transform 0.65s cubic-bezier(0.2, 0.8, 0.2, 1); }
.card.up .inner { transform: rotateY(180deg); }
.back, .face { position: absolute; inset: 0; overflow: hidden; border-radius: 18px; backface-visibility: hidden; box-shadow: 0 18px 30px #0007; }
.back { display: grid; place-items: center; border: 3px solid var(--color-line); background: radial-gradient(circle at 50% 45%, var(--color-surface), var(--color-night-deep)); }
.back::before { content: ''; position: absolute; inset: 10px; border: 1px solid rgb(53 208 186 / 0.35); border-radius: 12px; }
.card.aura .back { border-color: var(--color-reward); animation: aura 1.1s ease-in-out infinite; }
.face { display: flex; flex-direction: column; transform: rotateY(180deg); border: 3px solid var(--bc); background: linear-gradient(165deg, var(--c1), var(--c2)); }
.tag { position: absolute; top: 10px; left: 10px; border-radius: 9999px; background: #0009; padding: 2px 9px; font-size: 12px; font-weight: 700; }
.t-legend .tag { background: var(--color-reward); color: #2a2108; }
.t-standard { --bc: var(--color-line); --c1: var(--color-surface); --c2: var(--color-night-deep); }
.t-good { --bc: var(--color-action); --c1: #1d4a63; --c2: var(--color-night-deep); }
.t-legend { --bc: var(--color-reward); --c1: #6b5414; --c2: #2a2108; }
.podium { border-color: var(--bc); background: linear-gradient(165deg, var(--c1), var(--c2)); }
.t-legend .face::after, .t-good .face::after, .podium.t-legend::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen;
  background: linear-gradient(120deg, transparent 25%, #ffffff40 40%, #35d0ba40 50%, #ffc93c50 60%, transparent 75%);
  background-size: 250% 250%; animation: holo 2.4s linear infinite;
}
.t-good .face::after { opacity: 0.45; }
.recap { animation: fade 0.5s; }
.recap :deep(.mood-late) { animation-delay: 0.6s; }
.confetti { position: absolute; left: 50%; top: 45%; width: 9px; height: 14px; border-radius: 2px; animation: conf 1.4s ease-out forwards; }

@keyframes float { 50% { transform: translateY(-10px) rotate(1deg); } }
@keyframes shine { to { transform: translateX(60%); } }
@keyframes shake { 25% { transform: rotate(-4deg); } 75% { transform: rotate(4deg); } }
@keyframes tear { to { transform: translate(120px, -90px) rotate(35deg); opacity: 0; } }
@keyframes drop { to { transform: translateY(110vh) rotate(8deg); } }
@keyframes flash { 30% { opacity: 0.8; transform: scale(1.3); } 100% { opacity: 0; transform: scale(2); } }
@keyframes deal { from { translate: 0 60vh; rotate: -8deg; opacity: 0; } }
@keyframes pop { 45% { scale: 1.08; } }
@keyframes aura { 50% { box-shadow: 0 0 0 3px #ffc93c66, 0 0 40px #ffc93caa; } }
@keyframes tremble { 25% { rotate: -2deg; } 75% { rotate: 2deg; } }
@keyframes holo { to { background-position: 250% 250%; } }
@keyframes conf { to { transform: translate(var(--x), var(--y)) rotate(var(--r)); opacity: 0; } }
@keyframes fade { from { opacity: 0; transform: translateY(12px); } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}
</style>
