import type { Session } from '@supabase/supabase-js'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { supabase } from '@/lib/supabase'
import * as authService from '@/services/auth'
import type { Database } from '@/types/database'

type Profile = Database['public']['Tables']['profiles']['Row']

export const useAuthStore = defineStore('auth', () => {
  const session = shallowRef<Session | null>(null)
  const profile = ref<Profile | null>(null)
  const isAuthenticated = computed(() => session.value !== null)
  let ready: Promise<void> | null = null

  /** Restaure la session une seule fois ; le routeur l'attend avant la première page. */
  function init() {
    ready ??= supabase.auth.getSession().then(({ data }) => {
      session.value = data.session
      // Callback volontairement synchrone : appeler Supabase dedans peut bloquer le client.
      supabase.auth.onAuthStateChange((_event, next) => {
        session.value = next
        if (!next) profile.value = null
      })
    })
    return ready
  }

  async function loadProfile() {
    const userId = session.value?.user.id
    if (userId) profile.value = await authService.fetchProfile(userId)
  }

  async function signIn(email: string, password: string) {
    session.value = await authService.signIn(email, password)
  }

  /** Renvoie false si Supabase attend encore une confirmation d'e-mail. */
  async function signUp(email: string, password: string, username: string) {
    session.value = await authService.signUp(email, password, username)
    return session.value !== null
  }

  async function signOut() {
    await authService.signOut()
    session.value = null
    profile.value = null
  }

  return { session, profile, isAuthenticated, init, loadProfile, signIn, signUp, signOut }
})
