export type ApiError = { error?: string }

export async function apiRequest<T>(path: string, token?: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Token ${token}`)
  const response = await fetch(`/api${path}`, { ...options, headers })
  const payload = response.status === 204 ? undefined : await response.json()
  if (!response.ok) throw new Error((payload as ApiError | undefined)?.error ?? 'Something went wrong. Please try again.')
  return payload as T
}
