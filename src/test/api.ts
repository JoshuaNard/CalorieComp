import { vi } from 'vitest'

/** Answers each request with the first route whose "METHOD /path" it starts with. An Error is sent as a 503. */
export function mockApi(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const request = `${options?.method ?? 'GET'} ${String(input).replace('/api', '')}`
    const route = Object.keys(routes).find(key => request.startsWith(key))
    if (!route) throw new Error(`No mock for ${request}`)
    const body = routes[route]
    if (body instanceof Response) return body.clone()
    if (body instanceof Error) return new Response(JSON.stringify({ error: body.message }), { status: 503 })
    return new Response(JSON.stringify(body))
  })

  vi.stubGlobal('fetch', fetchMock)

  /** The bodies sent to a path, in order. */
  const sent = (path: string) => fetchMock.mock.calls
    .filter(([input]) => String(input) === `/api${path}`)
    .map(([, options]) => options?.body ? JSON.parse(String(options.body)) : undefined)

  return { fetchMock, sent }
}
