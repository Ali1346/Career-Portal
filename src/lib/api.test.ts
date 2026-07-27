import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api } from './api'

describe('api helper', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws ApiError with status and field details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: 'Please review the highlighted application fields.',
      fields: { email: ['Invalid email address'] },
    }), { status: 422 })))

    await expect(api('/api/applications')).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Please review the highlighted application fields.',
      status: 422,
      fields: { email: ['Invalid email address'] },
    } satisfies Partial<ApiError>)
  })
})
