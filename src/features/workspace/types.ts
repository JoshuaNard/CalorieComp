import type { ThemePreference } from '@/shared/theme/ThemeProvider/ThemeProvider'

export type ProfileDetails = {
  first_name: string
  last_name: string
  email: string
  birth_date: string | null
  height_cm: number | null
  weight_kg: number | null
  theme?: ThemePreference
}
export type Account = ProfileDetails & { username: string; needs_username?: boolean; has_password?: boolean }
export type FriendRequest = { id: number; username: string }
export type FriendSummary = { username: string }
export type HealthRecord = { date: string; type: string; value: Record<string, unknown>; source?: string }
