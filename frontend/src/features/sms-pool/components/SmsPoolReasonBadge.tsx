import { ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { TranslationKey } from '@/lib/i18n'
import type { SmsPoolBlacklistItem } from '../model'

export function SmsPoolReasonBadge({ item, t }: { item: SmsPoolBlacklistItem; t: (key: TranslationKey) => string }) {
  if (item.reason === 'oas_error') {
    return (
      <Badge variant="danger" className="gap-1">
        <ShieldAlert className="h-3 w-3" />
        {t('smsPool.reason.oas_error')}
      </Badge>
    )
  }
  if (item.reason === 'manual') {
    return <Badge variant="secondary">{t('smsPool.reason.manual')}</Badge>
  }
  return <Badge variant="secondary">{item.reason || '-'}</Badge>
}
