<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()
</script>

<template>
  <!-- Connexion et inscription : colonne étroite. Le reste est dans AppShell, qui gère sa largeur. -->
  <main
    v-if="route.meta.guestOnly"
    class="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
  >
    <RouterView />
  </main>
  <RouterView v-else />
</template>
