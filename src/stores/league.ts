import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as leagueService from '@/services/leagues'

type LeagueSummary = Awaited<ReturnType<typeof leagueService.fetchMyLeagues>>[number]
type League = NonNullable<Awaited<ReturnType<typeof leagueService.fetchLeague>>>
type Club = Awaited<ReturnType<typeof leagueService.fetchClubs>>[number]

const ACTIVE_KEY = 'jadis.activeLeague'

export const useLeagueStore = defineStore('league', () => {
  const mine = ref<LeagueSummary[]>([])
  const current = ref<League | null>(null)
  const clubs = ref<Club[]>([])
  const activeId = ref<string | null>(localStorage.getItem(ACTIVE_KEY))

  /** Ligue sur laquelle portent les onglets : la dernière ouverte, sinon la première. */
  const active = computed(() => mine.value.find((l) => l.id === activeId.value) ?? mine.value[0] ?? null)
  /** Statut le plus frais : la ligue ouverte se recharge, la liste peut être périmée. */
  const activeStatus = computed(() =>
    active.value && current.value?.id === active.value.id ? current.value.status : (active.value?.status ?? null),
  )

  function setActive(id: string) {
    activeId.value = id
    localStorage.setItem(ACTIVE_KEY, id)
  }

  async function loadMine() {
    mine.value = await leagueService.fetchMyLeagues()
  }

  async function load(id: string) {
    if (current.value?.id !== id) current.value = null
    // La liste des clubs ne change pas pendant une session.
    if (!clubs.value.length) clubs.value = await leagueService.fetchClubs()
    current.value = await leagueService.fetchLeague(id)
  }

  /** À la déconnexion : le compte suivant ne doit pas voir ces données. */
  function reset() {
    mine.value = []
    current.value = null
    activeId.value = null
    localStorage.removeItem(ACTIVE_KEY)
  }

  return { mine, current, clubs, active, activeStatus, setActive, loadMine, load, reset }
})
