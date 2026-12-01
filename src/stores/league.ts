import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as leagueService from '@/services/leagues'

type LeagueSummary = Awaited<ReturnType<typeof leagueService.fetchMyLeagues>>[number]
type League = NonNullable<Awaited<ReturnType<typeof leagueService.fetchLeague>>>
type Club = Awaited<ReturnType<typeof leagueService.fetchClubs>>[number]

export const useLeagueStore = defineStore('league', () => {
  const mine = ref<LeagueSummary[]>([])
  const current = ref<League | null>(null)
  const clubs = ref<Club[]>([])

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
  }

  return { mine, current, clubs, loadMine, load, reset }
})
