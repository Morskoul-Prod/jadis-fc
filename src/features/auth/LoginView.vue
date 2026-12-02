<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authErrorMessage } from '@/lib/authErrors'
import { safeRedirect } from '@/lib/redirect'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const error = ref('')
const pending = ref(false)

async function submit() {
  error.value = ''
  pending.value = true
  try {
    await auth.signIn(email.value.trim(), password.value)
    await router.push(safeRedirect(route.query.redirect))
  } catch (e) {
    error.value = authErrorMessage(e)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="my-auto space-y-8">
    <header>
      <img src="/logo.png" alt="" class="mb-4 h-32 w-auto" />
      <h1 class="text-4xl">Jadis <span class="text-reward">FC</span></h1>
      <p class="mt-2 text-muted">Les anciens t’attendent. Connecte-toi.</p>
    </header>

    <form class="space-y-4" @submit.prevent="submit">
      <label class="block space-y-1">
        <span class="text-sm text-muted">E-mail</span>
        <input v-model="email" class="field" type="email" autocomplete="email" required />
      </label>
      <label class="block space-y-1">
        <span class="text-sm text-muted">Mot de passe</span>
        <input v-model="password" class="field" type="password" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <button class="btn-primary" :disabled="pending">Se connecter</button>
    </form>

    <p class="text-center text-sm text-muted">
      Pas encore de compte ?
      <RouterLink :to="{ name: 'register', query: route.query }" class="text-action">Inscription</RouterLink>
    </p>
  </div>
</template>
