export type SmsPoolBlacklistItem = {
  id: number
  phone_e164: string
  relay_url: string
  relay_host: string
  reason: string
  error_code: string
  task_id: string
  fail_count: number
  last_error_message: string
  created_at: string | null
  last_attempted_at: string | null
}
