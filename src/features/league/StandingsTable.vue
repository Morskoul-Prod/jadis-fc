<script setup lang="ts">
defineProps<{
  rows: {
    team_id: string
    name: string
    rank: number
    played: number
    won: number
    drawn: number
    lost: number
    goals_for: number
    goals_against: number
    points: number
  }[]
  myTeamId?: string
  logoByTeam?: Record<string, string>
}>()
</script>

<template>
  <div class="overflow-x-auto rounded-xl border border-line bg-surface">
    <table class="w-full text-sm">
      <thead class="text-xs text-muted">
        <tr>
          <th class="p-2 text-left">#</th>
          <th class="p-2 text-left">Équipe</th>
          <th class="p-2">J</th>
          <th class="p-2">G</th>
          <th class="p-2">N</th>
          <th class="p-2">P</th>
          <th class="p-2">Diff</th>
          <th class="p-2 text-reward">Pts</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.team_id" class="border-t border-line text-center" :class="row.team_id === myTeamId ? 'bg-action/10' : ''">
          <td class="p-2 text-left text-muted">{{ row.rank }}</td>
          <td class="max-w-36 p-2 text-left font-medium lg:max-w-none">
            <span class="flex items-center gap-2">
              <img v-if="logoByTeam?.[row.team_id]" :src="logoByTeam[row.team_id]" alt="" loading="lazy" class="size-5 shrink-0 object-contain" />
              <span class="truncate">{{ row.name }}</span>
            </span>
          </td>
          <td class="p-2">{{ row.played }}</td>
          <td class="p-2">{{ row.won }}</td>
          <td class="p-2">{{ row.drawn }}</td>
          <td class="p-2">{{ row.lost }}</td>
          <td class="p-2">{{ row.goals_for - row.goals_against > 0 ? '+' : '' }}{{ row.goals_for - row.goals_against }}</td>
          <td class="p-2 font-bold text-reward">{{ row.points }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
