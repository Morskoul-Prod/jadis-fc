import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as leagueService from '@/services/leagues'

type LeagueSummary = Awaited<ReturnType<typeof leagueService.fetchMyLeagues>>[number]
type League = NonNullable<Awaited<ReturnType<typeof leagueService.fetchLeague>>>
type Club = Awaited<ReturnType<typeof leagueService.fetchClubs>>[number]
export type ClubLogo = Awaited<ReturnType<typeof leagueService.fetchLogos>>[number]

const ACTIVE_KEY = 'jadis.activeLeague'

export const useLeagueStore = defineStore('league', () => {
  const mine = ref<LeagueSummary[]>([])
  const current = ref<League | null>(null)
  const clubs = ref<Club[]>([])
  const logos = ref<ClubLogo[]>([])
  const activeId = ref<string | null>(localStorage.getItem(ACTIVE_KEY))

  /** Ligue sur laquelle portent les onglets : la dernière ouverte, sinon la première. */
  const active = computed(() => mine.value.find((l) => l.id === activeId.value) ?? mine.value[0] ?? null)
  /** Statut le plus frais : la ligue ouverte se recharge, la liste peut être périmée. */
  const activeStatus = computed(() =>
    active.value && current.value?.id === active.value.id ? current.value.status : (active.value?.status ?? null),
  )

  /** Logo affiché pour une équipe : celui qu'elle a choisi, sinon l'actuel de son club (sinon aucun : pastille de couleurs). */
  function logoOf(team: { club_id: string | null; logo_id?: string | null }): ClubLogo | null {
    if (!team.club_id) return null
    return (
      logos.value.find((l) => l.id === team.logo_id) ?? logos.value.find((l) => l.club_id === team.club_id && l.is_current) ?? null
    )
  }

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
    if (!logos.value.length) logos.value = await leagueService.fetchLogos().catch(() => [])
    current.value = await leagueService.fetchLeague(id)
  }

  /** À la déconnexion : le compte suivant ne doit pas voir ces données. */
  function reset() {
    mine.value = []
    current.value = null
    activeId.value = null
    localStorage.removeItem(ACTIVE_KEY)
  }

  return { mine, current, clubs, logos, logoOf, active, activeStatus, setActive, loadMine, load, reset }
})
