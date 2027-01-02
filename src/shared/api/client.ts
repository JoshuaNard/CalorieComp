export type ApiError = { error?: string }

/** An error response from the API, with its HTTP status (401 means the sign-in is no longer valid). */
export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

export async function apiRequest<T>(path: string, token?: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Token ${token}`)
  const response = await fetch(`/api${path}`, { ...options, headers })
  let payload

  try {
    payload = response.status === 204 ? undefined : await response.json()
  } catch {
    throw new ApiRequestError(response.status === 413 ? 'The upload is too large.' : `The server returned an unexpected response (${response.status}).`, response.status)
  }

  if (!response.ok) throw new ApiRequestError((payload as ApiError | undefined)?.error ?? 'Something went wrong. Please try again.', response.status)
  return payload as T
}

/** What to show for a failure: its own message if it has one. */
export const errorMessage = (caught: unknown, fallback: string) => caught instanceof Error ? caught.message : fallback
