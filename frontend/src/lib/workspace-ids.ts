export const CHATGPT_WORKSPACE_IDS_CONFIG_KEY = 'chatgpt_workspace_ids'
export const CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY = 'chatgpt_workspace_id_items'
export const DEFAULT_CHATGPT_WORKSPACE_IDS = 'K12-Team'

export const WORKSPACE_EMAIL_TYPES = ['third_party', 'gmail', 'hotline', 'outlook', 'icloud'] as const

export type WorkspaceEmailType = (typeof WORKSPACE_EMAIL_TYPES)[number]
export const DEFAULT_WORKSPACE_EMAIL_TYPE: WorkspaceEmailType = 'third_party'

export type WorkspaceIdItem = {
  id: string
  email_type: WorkspaceEmailType
  tag: string
}

export const WORKSPACE_EMAIL_TYPE_LABELS: Record<WorkspaceEmailType, string> = {
  third_party: '三方',
  gmail: 'Gmail',
  hotline: 'Hotline',
  outlook: 'Outlook',
  icloud: 'iCloud',
}

const WORKSPACE_EMAIL_TYPE_ALIASES: Record<string, WorkspaceEmailType> = {
  '': DEFAULT_WORKSPACE_EMAIL_TYPE,
  third: 'third_party',
  thirdparty: 'third_party',
  third_party: 'third_party',
  thirdparty_email: 'third_party',
  other: 'third_party',
  others: 'third_party',
  custom: 'third_party',
  '3rd': 'third_party',
  三方: 'third_party',
  第三方: 'third_party',
  gmail: 'gmail',
  google: 'gmail',
  googlemail: 'gmail',
  hotline: 'hotline',
  hotmail: 'hotline',
  outlook: 'outlook',
  live: 'outlook',
  icloud: 'icloud',
  apple: 'icloud',
}

export function parseWorkspaceIds(value: string): string[] {
  const seen = new Set<string>()
  return String(value || '')
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export function formatWorkspaceIds(ids: string[]): string {
  return ids.map((item) => item.trim()).filter(Boolean).join('\n')
}

export function isWorkspaceEmailType(value: unknown): value is WorkspaceEmailType {
  return WORKSPACE_EMAIL_TYPES.includes(value as WorkspaceEmailType)
}

export function normalizeWorkspaceEmailType(value: unknown): WorkspaceEmailType {
  const text = String(value || '').trim().toLowerCase()
  return WORKSPACE_EMAIL_TYPE_ALIASES[text] || (isWorkspaceEmailType(text) ? text : DEFAULT_WORKSPACE_EMAIL_TYPE)
}

function looksLikeWorkspaceEmailType(value: unknown): boolean {
  const text = String(value || '').trim().toLowerCase()
  return Object.prototype.hasOwnProperty.call(WORKSPACE_EMAIL_TYPE_ALIASES, text) || isWorkspaceEmailType(text)
}

function normalizeWorkspaceIdItem(input: unknown, fallback?: Partial<WorkspaceIdItem>): WorkspaceIdItem | null {
  if (typeof input === 'string') {
    const id = input.trim()
    if (!id) return null
    return {
      id,
      email_type: fallback?.email_type || DEFAULT_WORKSPACE_EMAIL_TYPE,
      tag: fallback?.tag || '',
    }
  }

  if (!input || typeof input !== 'object') return null

  const record = input as Record<string, unknown>
  const id = String(record.id ?? record.workspace_id ?? record.workspaceId ?? record.value ?? '').trim()
  if (!id) return null

  return {
    id,
    email_type: normalizeWorkspaceEmailType(
      record.email_type ?? record.emailType ?? record.mail_type ?? record.mailType ?? record.category ?? record.type ?? fallback?.email_type,
    ),
    tag: String(record.tag ?? record.label ?? record.remark ?? fallback?.tag ?? '').trim(),
  }
}

export function dedupeWorkspaceIdItems(items: WorkspaceIdItem[]): WorkspaceIdItem[] {
  const order: string[] = []
  const byKey = new Map<string, WorkspaceIdItem>()

  items.forEach((item) => {
    const normalized = normalizeWorkspaceIdItem(item)
    if (!normalized) return
    const key = normalized.id.toLowerCase()
    if (!byKey.has(key)) order.push(key)
    byKey.set(key, normalized)
  })

  return order.map((key) => byKey.get(key)).filter((item): item is WorkspaceIdItem => Boolean(item))
}

export function parseWorkspaceIdItemsFromText(
  value: string,
  fallback: Partial<WorkspaceIdItem> = {},
): WorkspaceIdItem[] {
  const items: WorkspaceIdItem[] = []
  const defaultItem: Partial<WorkspaceIdItem> = {
    email_type: fallback.email_type || DEFAULT_WORKSPACE_EMAIL_TYPE,
    tag: fallback.tag || '',
  }

  String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      let parts: string[] | null = null
      if (line.includes('----')) {
        parts = line.split(/-{4,}/)
      } else if (line.includes('\t')) {
        parts = line.split(/\t+/)
      } else if (line.includes('|')) {
        parts = line.split('|')
      } else if (line.includes(',')) {
        const commaParts = line.split(',').map((part) => part.trim()).filter(Boolean)
        if (commaParts.length >= 2 && looksLikeWorkspaceEmailType(commaParts[1])) {
          parts = commaParts
        } else {
          commaParts.forEach((id) => {
            const item = normalizeWorkspaceIdItem(id, defaultItem)
            if (item) items.push(item)
          })
          return
        }
      }

      if (!parts) {
        const item = normalizeWorkspaceIdItem(line, defaultItem)
        if (item) items.push(item)
        return
      }

      const [id, emailType, ...tagParts] = parts.map((part) => part.trim())
      const item = normalizeWorkspaceIdItem(
        {
          id,
          email_type: emailType || defaultItem.email_type,
          tag: tagParts.join(',').trim() || defaultItem.tag || '',
        },
        defaultItem,
      )
      if (item) items.push(item)
    })

  return dedupeWorkspaceIdItems(items)
}

export function parseWorkspaceIdItems(value: unknown): WorkspaceIdItem[] {
  if (Array.isArray(value)) {
    return dedupeWorkspaceIdItems(
      value
        .map((item) => normalizeWorkspaceIdItem(item))
        .filter((item): item is WorkspaceIdItem => Boolean(item)),
    )
  }

  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return []
    try {
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed)) return parseWorkspaceIdItems(parsed)
    } catch {
      // 兼容纯文本批量格式
    }
    return parseWorkspaceIdItemsFromText(text)
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (Array.isArray(record.items)) return parseWorkspaceIdItems(record.items)
    if (Array.isArray(record.workspace_ids)) return parseWorkspaceIdItems(record.workspace_ids)
  }

  return []
}

export function formatWorkspaceIdItems(items: WorkspaceIdItem[]): string {
  return JSON.stringify(dedupeWorkspaceIdItems(items))
}

export function formatWorkspaceIdItemsForEditor(items: WorkspaceIdItem[]): string {
  return dedupeWorkspaceIdItems(items)
    .map((item) => {
      const type = item.email_type || DEFAULT_WORKSPACE_EMAIL_TYPE
      const tag = item.tag.trim()
      if (!tag && type === DEFAULT_WORKSPACE_EMAIL_TYPE) return item.id
      if (!tag) return `${item.id},${type}`
      return `${item.id},${type},${tag}`
    })
    .join('\n')
}

export function getWorkspaceIdItemsFromConfig(config: Record<string, unknown> | null | undefined): WorkspaceIdItem[] {
  if (config && Object.prototype.hasOwnProperty.call(config, CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY)) {
    const items = parseWorkspaceIdItems(config[CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY])
    if (items.length > 0) return items
  }

  const text =
    config && Object.prototype.hasOwnProperty.call(config, CHATGPT_WORKSPACE_IDS_CONFIG_KEY)
      ? String(config[CHATGPT_WORKSPACE_IDS_CONFIG_KEY] ?? '')
      : DEFAULT_CHATGPT_WORKSPACE_IDS

  return parseWorkspaceIds(text).map((id) => ({
    id,
    email_type: DEFAULT_WORKSPACE_EMAIL_TYPE,
    tag: '',
  }))
}

export function getWorkspaceIdsTextFromConfig(config: Record<string, unknown> | null | undefined): string {
  if (config && Object.prototype.hasOwnProperty.call(config, CHATGPT_WORKSPACE_IDS_CONFIG_KEY)) {
    return String(config[CHATGPT_WORKSPACE_IDS_CONFIG_KEY] ?? '')
  }
  if (config && Object.prototype.hasOwnProperty.call(config, CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY)) {
    const items = parseWorkspaceIdItems(config[CHATGPT_WORKSPACE_ID_ITEMS_CONFIG_KEY])
    if (items.length > 0) return formatWorkspaceIds(items.map((item) => item.id))
  }
  return DEFAULT_CHATGPT_WORKSPACE_IDS
}
