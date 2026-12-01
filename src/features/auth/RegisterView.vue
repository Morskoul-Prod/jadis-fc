<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authErrorMessage } from '@/lib/authErrors'
import { safeRedirect } from '@/lib/redirect'
import { passwordError, usernameError } from '@/lib/validation'
import { UsernameTakenError } from '@/services/auth'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const username = ref('')
const email = ref('')
const password = ref('')
const error = ref('')
const pending = ref(false)

async function submit() {
  error.value = usernameError(username.value) ?? passwordError(password.value) ?? ''
  if (error.value) return
  pending.value = true
  try {
    if (await auth.signUp(email.value.trim(), password.value, username.value)) {
      await router.push(safeRedirect(route.query.redirect))
    } else {
      error.value = 'Compte créé : confirme ton e-mail avant de te connecter.'
    }
  } catch (e) {
    error.value = e instanceof UsernameTakenError ? 'Ce pseudo est déjà pris.' : authErrorMessage(e)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="my-auto space-y-8">
    <header>
      <h1 class="text-4xl">Créer un compte</h1>
      <p class="mt-2 text-muted">Ton pseudo sera visible par ta ligue.</p>
    </header>

    <form class="space-y-4" @submit.prevent="submit">
      <label class="block space-y-1">
        <span class="text-sm text-muted">Pseudo</span>
        <input v-model.trim="username" class="field" autocomplete="username" maxlength="20" required />
      </label>
      <label class="block space-y-1">
        <span class="text-sm text-muted">E-mail</span>
        <input v-model="email" class="field" type="email" autocomplete="email" required />
      </label>
      <label class="block space-y-1">
        <span class="text-sm text-muted">Mot de passe</span>
        <input v-model="password" class="field" type="password" autocomplete="new-password" required />
      </label>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <button class="btn-primary" :disabled="pending">S'inscrire</button>
    </form>

    <p class="text-center text-sm text-muted">
      Déjà inscrit ?
      <RouterLink :to="{ name: 'login', query: route.query }" class="text-action">Connexion</RouterLink>
    </p>
  </div>
</template>
