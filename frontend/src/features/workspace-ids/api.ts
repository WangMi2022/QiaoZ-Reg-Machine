import { invalidateConfigCache } from '@/lib/app-data'
import { apiFetch } from '@/lib/utils'
import {
  CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY,
  CHATGPT_WORKSPACE_IDS_CONFIG_KEY,
} from '@/lib/workspace-ids'

export async function saveWorkspaceIdsConfig(payload: { normalizedText: string; structuredText: string }) {
  await apiFetch('/config', {
    method: 'PUT',
    body: JSON.stringify({
      data: {
        [CHATGPT_WORKSPACE_IDS_CONFIG_KEY]: payload.normalizedText,
        [CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY]: payload.structuredText,
      },
    }),
  })
  invalidateConfigCache()
}
