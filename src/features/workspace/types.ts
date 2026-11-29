export type Account = { username: string; email: string }
export type FriendRequest = { id: number; username: string }
export type FriendSummary = { username: string }
export type HealthRecord = { date: string; type: string; value: Record<string, unknown>; source?: string }
