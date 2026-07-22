export type EmailCategoryKey = 'third_party' | 'gmail' | 'hotline' | 'outlook' | 'icloud'

export type EmailCategory = {
  key: EmailCategoryKey
  label: string
}

export const EMAIL_CATEGORIES: EmailCategory[] = [
  { key: 'third_party', label: '三方' },
  { key: 'gmail', label: 'Gmail' },
  { key: 'hotline', label: 'Hotline' },
  { key: 'outlook', label: 'Outlook' },
  { key: 'icloud', label: 'iCloud' },
]

export const FISSION_CHANNELS = EMAIL_CATEGORIES.map(category => ({
  value: category.key,
  label: category.label,
}))

export function emailCategoryLabel(value?: string) {
  return EMAIL_CATEGORIES.find(item => item.key === value)?.label || value || '-'
}

export type CategoryKey = EmailCategoryKey
export type LivenessStatus = 'alive' | 'dead' | 'unknown' | string
export type EmailGroupCategory = EmailCategory

export type EmailGroupItem = {
  id: number
  batch_id: number
  email: string
  normalized_email: string
  domain: string
  category: CategoryKey
  category_label: string
  source_line: string
  liveness_status?: LivenessStatus
  liveness_checked_at?: string
  liveness_latency_ms?: number
  liveness_message?: string
  created_at: string
  updated_at?: string
}

export type EmailGroupBatch = {
  id: number
  total_count: number
  category_counts: Partial<Record<CategoryKey, number>>
  source_text: string
  status: string
  metadata?: {
    import_mode?: string
    derived_from?: string
    derived_label?: string
    parent_group_batch_id?: number
    parent_group_category?: CategoryKey
    parent_group_label?: string
    parent_fission_batch_id?: number
    source_alias_count?: number
    source_email_count?: number
    registration_success_group?: boolean | string
    exclude_from_registration?: boolean | string
  }
  created_at: string
  items?: EmailGroupItem[]
}

export type EmailGroupTreeNode = {
  batch: EmailGroupBatch
  children: EmailGroupBatch[]
  latestTimestamp: number
}

export type OrphanHistoryGroup = {
  key: string
  parentId: number
  label: string
  children: EmailGroupBatch[]
}

export type LivenessStats = {
  total: number
  checked: number
  alive: number
  dead: number
  unknown: number
}

export const DEFAULT_EMAIL_CATEGORIES = EMAIL_CATEGORIES
export const EMPTY_EMAIL_GROUP_ITEMS: EmailGroupItem[] = []

function timestampOf(value?: string) {
  if (!value) return 0
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : 0
}

export function inputEmailCount(text: string) {
  const matches = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi) || []
  return new Set(matches.map((item) => item.toLowerCase())).size
}

export function makeEmptyCounts(categories: EmailGroupCategory[]) {
  return Object.fromEntries(categories.map((category) => [category.key, 0])) as Record<CategoryKey, number>
}

export function makeEmptyStats(categories: EmailGroupCategory[]) {
  return Object.fromEntries(
    categories.map((category) => [category.key, { total: 0, checked: 0, alive: 0, dead: 0, unknown: 0 }]),
  ) as Record<CategoryKey, LivenessStats>
}

export function buildCounts(categories: EmailGroupCategory[], items: EmailGroupItem[]) {
  const counts = makeEmptyCounts(categories)
  for (const item of items) {
    counts[item.category] = (counts[item.category] || 0) + 1
  }
  return counts
}

export function getParentGroupBatchId(batch: EmailGroupBatch) {
  const value = batch.metadata?.parent_group_batch_id
  const numeric = Number(value || 0)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0
}

export function isDerivedBatch(batch: EmailGroupBatch) {
  return Boolean(
    getParentGroupBatchId(batch) ||
      batch.metadata?.import_mode === 'email_fission_result' ||
      batch.metadata?.derived_from === 'email_fission',
  )
}

export function getCategoryEntries(batch: EmailGroupBatch, categories: EmailGroupCategory[]) {
  return categories
    .map((category) => ({
      ...category,
      count: Number(batch.category_counts?.[category.key] || 0),
    }))
    .filter((category) => category.count > 0)
    .sort((left, right) => right.count - left.count)
}

export function getBatchCategoryTitle(batch: EmailGroupBatch, categories: EmailGroupCategory[]) {
  const entries = getCategoryEntries(batch, categories)
  if (entries.length === 0) return '邮箱分组'
  if (entries.length === 1) return `邮箱 ${entries[0].label}`
  return `混合邮箱 · ${entries.slice(0, 2).map((entry) => entry.label).join(' / ')}`
}

export function getBatchCategorySummary(batch: EmailGroupBatch, categories: EmailGroupCategory[]) {
  const entries = getCategoryEntries(batch, categories)
  if (entries.length === 0) return '暂无类别明细'
  const summary = entries.map((entry) => `${entry.label} ${entry.count}`).join(' / ')
  return summary.length > 80 ? `${summary.slice(0, 80)}...` : summary
}

export function buildHistoryTree(history: EmailGroupBatch[]): { nodes: EmailGroupTreeNode[]; orphanDerived: EmailGroupBatch[]; derivedCount: number } {
  const parentBatches = history.filter((batch) => !isDerivedBatch(batch))
  const parentIds = new Set(parentBatches.map((batch) => batch.id))
  const childrenByParent = new Map<number, EmailGroupBatch[]>()
  const orphanDerived: EmailGroupBatch[] = []
  let derivedCount = 0

  for (const batch of history) {
    if (!isDerivedBatch(batch)) continue
    derivedCount += 1
    const parentId = getParentGroupBatchId(batch)
    if (parentId && parentIds.has(parentId)) {
      const children = childrenByParent.get(parentId) || []
      children.push(batch)
      childrenByParent.set(parentId, children)
    } else {
      orphanDerived.push(batch)
    }
  }

  const nodes = parentBatches.map((batch) => {
    const children = (childrenByParent.get(batch.id) || []).sort((left, right) => timestampOf(right.created_at) - timestampOf(left.created_at))
    const latestTimestamp = Math.max(timestampOf(batch.created_at), ...children.map((child) => timestampOf(child.created_at)))
    return { batch, children, latestTimestamp }
  })

  nodes.sort((left, right) => right.latestTimestamp - left.latestTimestamp)
  orphanDerived.sort((left, right) => timestampOf(right.created_at) - timestampOf(left.created_at))

  return { nodes, orphanDerived, derivedCount }
}

export function buildOrphanHistoryGroups(orphanDerived: EmailGroupBatch[], categories: EmailGroupCategory[]) {
  const groups = new Map<string, OrphanHistoryGroup>()

  for (const batch of orphanDerived) {
    const parentId = getParentGroupBatchId(batch)
    const parentLabel = batch.metadata?.parent_group_label || getBatchCategoryTitle(batch, categories).replace(/^邮箱\s*/, '')
    const key = parentId ? `parent:${parentId}` : `batch:${batch.id}`
    const label = parentId
      ? `邮箱 ${parentLabel} · 组 #${parentId}`
      : `手动裂变来源 · 集合 #${batch.id}`

    const group = groups.get(key) || {
      key,
      parentId,
      label,
      children: [],
    }
    group.children.push(batch)
    groups.set(key, group)
  }

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      children: group.children.sort((left, right) => timestampOf(right.created_at) - timestampOf(left.created_at)),
    }))
    .sort((left, right) => {
      const leftLatest = Math.max(...left.children.map((child) => timestampOf(child.created_at)), 0)
      const rightLatest = Math.max(...right.children.map((child) => timestampOf(child.created_at)), 0)
      return rightLatest - leftLatest
    })
}

export function isChecked(item: EmailGroupItem) {
  return Boolean(item.liveness_checked_at)
}

export function getEffectiveLivenessStatus(item: EmailGroupItem): 'alive' | 'dead' | 'unknown' | 'unchecked' {
  if (!isChecked(item)) return 'unchecked'
  if (item.liveness_status === 'alive') return 'alive'
  if (item.liveness_status === 'dead') return 'dead'
  return 'unknown'
}

export function getLivenessLabel(item: EmailGroupItem) {
  const status = getEffectiveLivenessStatus(item)
  if (status === 'alive') return '有效'
  if (status === 'dead') return '无效'
  if (status === 'unknown') return '未知'
  return '未测'
}

export function getLivenessBadgeClass(item: EmailGroupItem) {
  const status = getEffectiveLivenessStatus(item)
  if (status === 'alive') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
  if (status === 'dead') return 'border-red-500/30 bg-red-500/10 text-red-500'
  if (status === 'unknown') return 'border-amber-500/30 bg-amber-500/10 text-amber-500'
  return 'border-[var(--border)] bg-[var(--chip-bg)] text-[var(--text-muted)]'
}

export function formatLatency(value?: number) {
  if (!value || value < 0) return '-'
  return `${value} ms`
}

export function buildLivenessStats(categories: EmailGroupCategory[], items: EmailGroupItem[]) {
  const stats = makeEmptyStats(categories)
  for (const item of items) {
    const bucket = stats[item.category]
    if (!bucket) continue
    bucket.total += 1
    const status = getEffectiveLivenessStatus(item)
    if (status !== 'unchecked') bucket.checked += 1
    if (status === 'alive') bucket.alive += 1
    else if (status === 'dead') bucket.dead += 1
    else bucket.unknown += 1
  }
  return stats
}

export type FissionChannel = EmailCategoryKey

export type EmailFissionAliasRecord = {
  id: number
  batch_id: number
  provider: string
  provider_label?: string
  source_email: string
  canonical_email: string
  generated_email: string
  local_part: string
  unix_timestamp: number
  sequence: number
  status: string
  account_id?: number | null
  account_platform?: string
  account_email?: string
  note?: string
  created_at?: string
}

export type EmailFissionBatch = {
  id: number
  provider: string
  provider_label?: string
  source_count: number
  alias_count: number
  count_per_email: number
  unix_timestamp: number
  source_text: string
  status: string
  metadata?: {
    invalid_inputs?: string[]
    source_emails?: string[]
    canonical_emails?: string[]
    source_mode?: string
    group_batch_id?: number
    group_category?: string
    saved_to_group_batch_id?: number
    saved_to_group_label?: string
  }
  created_at: string
  aliases?: EmailFissionAliasRecord[]
}

export type EmailGroupFissionGroup = {
  key: string
  batch_id: number
  category: FissionChannel
  category_label: string
  count: number
  batch_total: number
  batch_status: string
  created_at: string
  updated_at: string
}

export type EmailFissionGroupItem = {
  id: number
  batch_id: number
  email: string
  normalized_email: string
  domain: string
  category: FissionChannel
  category_label: string
  liveness_status?: string
  liveness_message?: string
  fission_status?: {
    fissioned: boolean
    fission_batch_id?: number
    alias_count?: number
    latest_generated_email?: string
    created_at?: string
  }
  created_at?: string
}

export const EMPTY_EMAIL_FISSION_ALIASES: EmailFissionAliasRecord[] = []

export function emailLivenessLabel(value?: string) {
  if (value === 'alive') return '可用'
  if (value === 'dead') return '不可用'
  if (value === 'unknown') return '未知'
  return '未测活'
}

export function isGroupItemFissioned(item: EmailFissionGroupItem) {
  return Boolean(item.fission_status?.fissioned)
}

export type MailboxLivenessSourceMode = 'settings' | 'text' | 'email_group'

export type MailboxPoolEntry = {
  email: string
  source_format?: string
  graph_ready?: boolean
  imap_ready?: boolean
  method?: string
  batch_id?: number
  category?: CategoryKey
  category_label?: string
  domain?: string
}

export type MailboxPoolSummary = {
  total: number
  graph_ready: number
  imap_ready: number
  allow_reuse?: boolean
  entries?: MailboxPoolEntry[]
}

export type EmailGroupLivenessGroup = {
  key: string
  batch_id: number
  category: CategoryKey
  category_label: string
  count: number
  batch_total: number
  batch_status: string
  batch_metadata?: EmailGroupBatch['metadata']
  registration_eligible?: boolean
  created_at: string
  updated_at: string
}

export type MailboxCheckResult = MailboxPoolEntry & {
  item_id?: number
  batch_id?: number
  category?: CategoryKey | string
  category_label?: string
  domain?: string
  ok: boolean
  status: 'alive' | 'dead' | 'unsupported' | 'unknown' | string
  latency_ms?: number
  message?: string
  checked_at?: string
}

export type MailboxCheckResponse = {
  source?: MailboxLivenessSourceMode | string
  checked: number
  alive: number
  dead: number
  unknown?: number
  unsupported: number
  concurrency: number
  duration_ms: number
  results: MailboxCheckResult[]
  group_batch_id?: number
  group_category?: CategoryKey
  group_category_label?: string
}

export const EMPTY_MAILBOX_CHECK_RESULTS: MailboxCheckResult[] = []

export function parseApiError(error: unknown, fallback: string) {
  const text = error instanceof Error ? error.message : String(error || '')
  try {
    const payload = JSON.parse(text) as { detail?: unknown; error?: unknown }
    return String(payload?.detail || payload?.error || fallback)
  } catch {
    return text || fallback
  }
}

export function splitPoolLine(line: string) {
  const text = String(line || '').trim().replace(/^\uFEFF/, '')
  if (!text) return []
  if (text.includes('----')) return text.split('----').map(item => item.trim())
  if (text.includes('\t')) return text.split('\t').map(item => item.trim())
  if (text.includes('，')) return text.split('，').map(item => item.trim())
  if (text.includes(',')) return text.split(',').map(item => item.trim())
  return text.split(/\s+/).map(item => item.trim()).filter(Boolean)
}

export function isMailboxPoolHeader(parts: string[]) {
  const normalized = parts.slice(0, 4).map(item => item.trim().toLowerCase().replace(/\s+/g, ''))
  return normalized.length >= 4 &&
    ['account', 'email', 'mail', '账号', '邮箱', '郵箱'].includes(normalized[0]) &&
    ['password', 'pass', 'pwd', '密码', '密碼'].includes(normalized[1]) &&
    ['id', 'clientid', 'client_id'].includes(normalized[2]) &&
    ['token', 'refreshtoken', 'refresh_token'].includes(normalized[3])
}

export function previewTextPool(text: string) {
  const seen = new Set<string>()
  let graphReady = 0
  let imapReady = 0
  let duplicate = 0
  let ignored = 0
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith("'")) return
    const parts = splitPoolLine(line)
    if (!parts.length || isMailboxPoolHeader(parts)) return
    const email = String(parts[0] || '').trim().toLowerCase()
    if (!email.includes('@')) {
      ignored += 1
      return
    }
    if (seen.has(email)) {
      duplicate += 1
      return
    }
    seen.add(email)
    if (parts.length === 4 && parts[2]?.trim() && parts[3]?.trim()) graphReady += 1
    else if (parts[1]?.trim() && parts[3]?.trim()) imapReady += 1
  })
  return { total: seen.size, graphReady, imapReady, duplicate, ignored }
}
