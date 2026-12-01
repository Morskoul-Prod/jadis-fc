<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { authErrorMessage } from '@/lib/authErrors'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const error = ref('')

onMounted(async () => {
  try {
    await auth.loadProfile()
  } catch {
    error.value = 'Impossible de charger ton profil.'
  }
})

async function logout() {
  try {
    await auth.signOut()
    await router.push({ name: 'login' })
  } catch (e) {
    error.value = authErrorMessage(e)
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col gap-6">
    <h1 class="text-4xl">
      Salut <span class="text-reward">{{ auth.profile?.username ?? '…' }}</span>
    </h1>

    <p class="rounded-xl bg-surface p-4 text-muted">Le vestiaire est encore vide. Les ligues arrivent bientôt.</p>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>

    <button class="btn-secondary mt-auto" @click="logout">Se déconnecter</button>
  </div>
</template>
