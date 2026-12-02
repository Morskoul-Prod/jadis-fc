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
  <div class="min-h-dvh">
    <!-- Tablette : rail d'icônes ; ordinateur : menu latéral avec sous-menus dépliés -->
    <aside
      class="fixed inset-y-0 left-0 z-10 hidden w-16 flex-col gap-1.5 border-r border-line bg-night-deep px-2 py-4 md:flex lg:w-58 lg:px-3 lg:py-5"
      aria-label="Navigation principale"
    >
      <RouterLink :to="{ name: 'home' }" class="hidden items-center gap-2 px-2 pb-2 font-display text-3xl leading-none font-black uppercase lg:flex">
        <img src="/logo.png" alt="" class="size-10" />
        <span>Jadis <span class="text-action">FC</span></span>
      </RouterLink>
      <label v-if="leagues.mine.length" class="relative mb-2 hidden lg:block">
        <span class="sr-only">Ligue active</span>
        <select class="field appearance-none truncate !py-2 pr-9 text-sm font-semibold" :value="leagueId ?? ''" @change="switchTo">
          <option v-for="league in leagues.mine" :key="league.id" :value="league.id">{{ league.name }}</option>
        </select>
        <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted" aria-hidden="true">▾</span>
      </label>

      <nav class="flex flex-col gap-0.5">
        <template v-for="item in sections" :key="item.key">
          <RouterLink
            :to="to(item.route)"
            :title="item.label"
            class="flex items-center justify-center gap-3 rounded-xl py-2.5 font-semibold transition-colors lg:justify-start lg:px-3"
            :class="current?.key === item.key ? 'bg-action/15 text-action' : 'text-muted hover:text-ink'"
            :aria-current="current?.key === item.key ? 'page' : undefined"
          >
            <NavIcon :name="item.icon" :active="current?.key === item.key" />
            <span class="hidden lg:inline">{{ item.label }}</span>
          </RouterLink>
          <ul v-if="current?.key === item.key && item.subs.length" class="ml-5 hidden border-l border-line pl-2 lg:block">
            <li v-for="sub in item.subs" :key="sub.route">
              <RouterLink
                :to="to(sub.route)"
                class="block rounded-lg px-3 py-1.5 text-sm"
                :class="isSubActive(sub, routeName) ? 'font-bold text-ink' : 'text-muted hover:text-ink'"
              >
                {{ sub.label }}
              </RouterLink>
            </li>
          </ul>
        </template>
      </nav>

      <RouterLink
        :to="{ name: 'my-leagues' }"
        class="mt-auto flex items-center justify-center gap-3 border-t border-line pt-4 lg:justify-start lg:px-2"
        aria-label="Mon compte et mes ligues"
      >
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-reward font-bold text-night">{{ initial }}</span>
        <span class="hidden min-w-0 lg:block">
          <b class="block truncate text-sm">{{ auth.profile?.username ?? '…' }}</b>
          <span class="text-xs text-muted">Compte et ligues</span>
        </span>
      </RouterLink>
    </aside>

    <div class="md:pl-16 lg:pl-58">
      <div
        class="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-24 md:max-w-3xl md:px-8 md:pb-10 lg:max-w-300 lg:px-10 lg:pt-8"
      >
        <!-- Mobile et tablette : sélecteur de ligue et compte en haut -->
        <header class="flex items-center gap-3 lg:hidden">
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
          <span v-else class="flex flex-1 items-center gap-2 font-display text-2xl font-black uppercase">
            <img src="/logo.png" alt="" class="size-8" />Jadis FC
          </span>
          <RouterLink
            :to="{ name: 'my-leagues' }"
            class="grid size-9 shrink-0 place-items-center rounded-full bg-reward font-bold text-night md:hidden"
            aria-label="Mon compte et mes ligues"
          >
            {{ initial }}
          </RouterLink>
        </header>

        <nav v-if="current?.subs.length" class="-mx-1 flex gap-1 overflow-x-auto border-b border-line lg:hidden" aria-label="Sous-menu">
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
      </div>
    </div>

    <!-- Mobile : barre du bas -->
    <nav
      class="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-night-deep pb-[env(safe-area-inset-bottom)] md:hidden"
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
