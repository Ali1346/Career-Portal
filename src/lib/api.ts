export type Job = {
  id: string
  title: string
  department: string
  location: string
  employmentType: string
  description: string
}

export type Provider = {
  id: 'paypal' | 'stripe' | 'binance_pay' | 'payoneer'
  label: string
  available: boolean
  mode: string
}

export class ApiError extends Error {
  status: number
  fields?: Record<string, string[]>

  constructor(message: string, status: number, fields?: Record<string, string[]>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  const body = await response.json().catch(() => ({})) as { error?: string; fields?: Record<string, string[]> } & T
  if (!response.ok) throw new ApiError(body.error ?? 'Request failed. Please try again.', response.status, body.fields)
  return body
}

export function jsonRequest(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

export function request(method: string, body?: unknown): RequestInit {
  const init: RequestInit = { method }
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  return init
}
