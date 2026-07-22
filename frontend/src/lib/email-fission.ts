export type EmailFissionMode = 'plus' | 'dot' | 'mixed'

export type ParsedGmailAddress = {
  sourceEmail: string
  sourceDomain: 'gmail.com' | 'googlemail.com'
  canonicalLocal: string
  canonicalEmail: string
}

export type GmailAlias = {
  email: string
  localPart: string
  method: 'canonical' | 'plus' | 'dot' | 'mixed'
  note: string
  unixTimestamp?: number
  sequence?: number
}

export type GmailFissionOptions = {
  sourceEmail: string
  mode: EmailFissionMode
  count: number
  startIndex: number
  tagPrefix: string
  includeCanonical: boolean
  unixTimestamp?: number
}

export type GmailFissionResult = {
  parsed: ParsedGmailAddress
  aliases: GmailAlias[]
  warning: string
}

export const MAX_GMAIL_ALIAS_COUNT = 5

export function clampAliasCount(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(Math.max(Math.floor(value), 1), MAX_GMAIL_ALIAS_COUNT)
}

export function getCurrentUnixTimestamp(): number {
  return Math.floor(Date.now() / 1000)
}

export function sanitizeGmailTagPrefix(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
  return normalized || 'alias'
}

export function parseGmailAddress(value: string): ParsedGmailAddress {
  const sourceEmail = value.trim().toLowerCase()
  const match = sourceEmail.match(/^([^@\s]+)@(gmail\.com|googlemail\.com)$/)
  if (!match) {
    throw new Error('请输入 Gmail 地址，目前仅支持 @gmail.com / @googlemail.com')
  }

  const sourceDomain = match[2] as ParsedGmailAddress['sourceDomain']
  const baseLocal = match[1].split('+')[0] || ''
  const canonicalLocal = baseLocal.replaceAll('.', '')

  if (!canonicalLocal) {
    throw new Error('Gmail 用户名不能为空')
  }
  if (!/^[a-z0-9]+$/.test(canonicalLocal)) {
    throw new Error('Gmail 用户名仅支持字母、数字和点号；+标签会自动忽略')
  }

  return {
    sourceEmail,
    sourceDomain,
    canonicalLocal,
    canonicalEmail: `${canonicalLocal}@gmail.com`,
  }
}

function createAlias(
  localPart: string,
  method: GmailAlias['method'],
  note: string,
  meta: Pick<GmailAlias, 'unixTimestamp' | 'sequence'> = {},
): GmailAlias {
  return {
    email: `${localPart}@gmail.com`,
    localPart,
    method,
    note,
    ...meta,
  }
}

function generateDottedLocalParts(canonicalLocal: string, limit: number, includeCanonical: boolean): string[] {
  if (canonicalLocal.length <= 1) {
    return includeCanonical ? [canonicalLocal] : []
  }

  const results: string[] = []

  function walk(index: number, current: string) {
    if (results.length >= limit) return
    if (index >= canonicalLocal.length) {
      if (includeCanonical || current !== canonicalLocal) {
        results.push(current)
      }
      return
    }

    const char = canonicalLocal[index]
    walk(index + 1, `${current}${char}`)
    walk(index + 1, `${current}.${char}`)
  }

  walk(1, canonicalLocal[0])
  return results
}

function dotVariantCapacity(canonicalLocal: string, includeCanonical: boolean): number {
  if (canonicalLocal.length <= 1) return includeCanonical ? 1 : 0
  const exponent = canonicalLocal.length - 1
  if (exponent >= 53) return Number.MAX_SAFE_INTEGER
  const capacity = 2 ** exponent
  return includeCanonical ? capacity : Math.max(capacity - 1, 0)
}

export function generateGmailAliases(options: GmailFissionOptions): GmailFissionResult {
  const parsed = parseGmailAddress(options.sourceEmail)
  const count = clampAliasCount(options.count)
  const unixTimestamp = Math.max(
    Math.floor(options.unixTimestamp || getCurrentUnixTimestamp()),
    1,
  )

  const aliases = Array.from({ length: count }, (_, index) => {
    const sequence = index + 1
    const localPart = `${parsed.canonicalLocal}+${unixTimestamp}${sequence}`
    return createAlias(
      localPart,
      'plus',
      `Unix 时间戳标签 #${sequence}`,
      { unixTimestamp, sequence },
    )
  })

  return {
    parsed,
    aliases,
    warning: count === MAX_GMAIL_ALIAS_COUNT
      ? '已按单个 Gmail 主邮箱最多裂变 5 个生成'
      : '',
  }
}

export function generateLegacyGmailAliases(options: GmailFissionOptions): GmailFissionResult {
  const parsed = parseGmailAddress(options.sourceEmail)
  const count = clampAliasCount(options.count)
  const startIndex = Math.max(Math.floor(options.startIndex || 1), 1)
  const tagPrefix = sanitizeGmailTagPrefix(options.tagPrefix)
  const aliases: GmailAlias[] = []

  const pushCanonical = () => {
    if (options.includeCanonical && aliases.length < count) {
      aliases.push(createAlias(parsed.canonicalLocal, 'canonical', '规范化主邮箱'))
    }
  }

  if (options.mode === 'plus') {
    pushCanonical()
    let index = startIndex
    while (aliases.length < count) {
      const localPart = `${parsed.canonicalLocal}+${tagPrefix}${index}`
      aliases.push(createAlias(localPart, 'plus', 'Gmail +标签别名'))
      index += 1
    }
    return { parsed, aliases, warning: '' }
  }

  if (options.mode === 'dot') {
    const parts = generateDottedLocalParts(parsed.canonicalLocal, count, options.includeCanonical)
    const warning = dotVariantCapacity(parsed.canonicalLocal, options.includeCanonical) > count
      ? `点号组合数量较多，已按当前上限生成前 ${count} 条`
      : ''
    return {
      parsed,
      aliases: parts.map((localPart) =>
        createAlias(
          localPart,
          localPart === parsed.canonicalLocal ? 'canonical' : 'dot',
          localPart === parsed.canonicalLocal ? '规范化主邮箱' : 'Gmail 点号别名',
        ),
      ),
      warning,
    }
  }

  pushCanonical()
  const dottedParts = generateDottedLocalParts(
    parsed.canonicalLocal,
    Math.max(count, 1),
    true,
  )
  let index = startIndex
  let cursor = 0
  while (aliases.length < count) {
    const base = dottedParts[cursor % dottedParts.length] || parsed.canonicalLocal
    aliases.push(createAlias(`${base}+${tagPrefix}${index}`, 'mixed', '点号 + Gmail 标签混合别名'))
    cursor += 1
    index += 1
  }
  return { parsed, aliases, warning: '' }
}
