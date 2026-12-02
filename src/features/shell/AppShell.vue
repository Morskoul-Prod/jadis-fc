<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { activeSection, buildSections, isSubActive } from '@/lib/navigation'
import NavIcon from './NavIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const leagues = useLeagueStore()

const routeLeagueId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const routeName = computed(() => (typeof route.name === 'string' ? route.name : null))
const leagueId = computed(() => routeLeagueId.value ?? leagues.active?.id ?? null)
const status = computed(() => {
  // La ligue ouverte peut être plus récente que la liste (créée à l'instant).
  if (routeLeagueId.value && leagues.current?.id === routeLeagueId.value) return leagues.current.status
  return leagues.mine.find((l) => l.id === leagueId.value)?.status ?? null
})
const sections = computed(() => buildSections(leagueId.value, status.value))
const current = computed(() => activeSection(sections.value, routeName.value))

function to(name: string, id: string | null = leagueId.value) {
  return id ? { name, params: { id } } : { name }
}

watch(
  routeLeagueId,
  async (id) => {
    if (!id) return
    leagues.setActive(id)
    // Ligue inconnue de la liste (créée ou rejointe à l'instant) : on recharge.
    if (!leagues.mine.some((l) => l.id === id)) await leagues.loadMine().catch(() => {})
  },
  { immediate: true },
)

onMounted(async () => {
  await Promise.all([auth.loadProfile(), leagues.loadMine()]).catch(() => {})
})

const initial = computed(() => (auth.profile?.username ?? '?').slice(0, 1).toUpperCase())
const switchTo = (event: Event) =>
  router.push({ name: 'league', params: { id: (event.target as HTMLSelectElement).value } })
</script>

<template>
  <div class="flex flex-1 flex-col gap-4 pb-24">
    <header class="flex items-center gap-3">
      <label v-if="leagues.mine.length" class="relative min-w-0 flex-1">
        <span class="sr-only">Ligue active</span>
        <select
          class="field appearance-none truncate !py-2 pr-9 font-semibold"
          :value="leagueId ?? ''"
          @change="switchTo"
        >
          <option v-for="league in leagues.mine" :key="league.id" :value="league.id">{{ league.name }}</option>
        </select>
        <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted" aria-hidden="true">▾</span>
      </label>
      <span v-else class="flex-1 font-display text-2xl font-black uppercase">Jadis FC</span>
      <RouterLink
        :to="{ name: 'my-leagues' }"
        class="grid size-9 shrink-0 place-items-center rounded-full bg-reward font-bold text-night"
        aria-label="Mon compte et mes ligues"
      >
        {{ initial }}
      </RouterLink>
    </header>

    <nav v-if="current?.subs.length" class="-mx-1 flex gap-1 overflow-x-auto border-b border-line" aria-label="Sous-menu">
      <RouterLink
        v-for="sub in current.subs"
        :key="sub.route"
        :to="to(sub.route)"
        class="border-b-[3px] px-3 py-2 font-semibold whitespace-nowrap"
        :class="isSubActive(sub, routeName) ? 'border-action text-action' : 'border-transparent text-muted'"
      >
        {{ sub.label }}
      </RouterLink>
    </nav>

    <RouterView class="flex flex-1 flex-col" />

    <nav
      class="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-night-deep pb-[env(safe-area-inset-bottom)]"
      aria-label="Navigation principale"
    >
      <ul class="mx-auto flex max-w-md">
        <li v-for="item in sections" :key="item.key" class="flex-1">
          <RouterLink
            :to="to(item.route)"
            class="relative flex flex-col items-center gap-1 pt-2.5 pb-1.5 text-[11px] font-medium transition-colors"
            :class="current?.key === item.key ? 'text-action' : 'text-muted'"
            :aria-current="current?.key === item.key ? 'page' : undefined"
          >
            <span
              v-if="current?.key === item.key"
              class="absolute top-0 h-0.5 w-8 rounded-full bg-action"
              aria-hidden="true"
            />
            <NavIcon :name="item.icon" :active="current?.key === item.key" />
            {{ item.label }}
          </RouterLink>
        </li>
      </ul>
    </nav>
  </div>
</template>
