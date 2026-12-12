import { ref, watch } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useSocketStore } from '@/stores/socket'
import { apiFetch } from '@/api/client'
import type { Workspace } from '@/types/workspace'
import { isOverADayOld } from '@/lib/utils'

export const useWorkspaceStore = defineStore('workspace', () => {
  const { workspaceId } = storeToRefs(useSocketStore())

  const workspace = ref<Workspace>()
  const fetchedAt = ref<Date>()

  watch(workspaceId, async (updatedWorkspaceId) => {
    if (!updatedWorkspaceId) return

    const isSameWorkspace = workspace.value?.id === updatedWorkspaceId
    const isFresh = fetchedAt.value !== undefined && !isOverADayOld(fetchedAt.value)
    if (isSameWorkspace && isFresh) return

    workspace.value = await apiFetch<Workspace>(`/api/workspaces/${updatedWorkspaceId}`)
    fetchedAt.value = new Date()
  })

  return {
    // state
    workspace,
    fetchedAt,
  }
})
