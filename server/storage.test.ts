import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { assertSafeKey, storage, storageBackend } from './storage.ts'

describe('storage key safety', () => {
  it('accepts portal-generated upload keys', () => {
    expect(() => assertSafeKey(`uploads/${randomUUID()}.pdf`)).not.toThrow()
  })

  it('rejects path traversal and absolute or malformed keys', () => {
    for (const key of ['../secret', 'uploads/../../etc/passwd', '/etc/passwd', 'uploads/..', './x', '', 'a/../../b']) {
      expect(() => assertSafeKey(key), key).toThrow()
    }
  })
})

describe('local storage driver roundtrip', () => {
  it('stores, retrieves, and deletes an object', async () => {
    // In test/CI no S3_* env is set, so the local driver is active.
    expect(storageBackend).toBe('local')
    const key = `uploads/${randomUUID()}.pdf`
    const body = Buffer.from('%PDF-1.4 test payload')
    await storage.put(key, body, 'application/pdf')
    expect(Buffer.compare(await storage.get(key), body)).toBe(0)
    await storage.delete(key)
    await expect(storage.get(key)).rejects.toThrow()
  })

  it('refuses to write the same key twice (no silent overwrite)', async () => {
    const key = `uploads/${randomUUID()}.pdf`
    await storage.put(key, Buffer.from('one'), 'application/pdf')
    await expect(storage.put(key, Buffer.from('two'), 'application/pdf')).rejects.toThrow()
    await storage.delete(key)
  })
})
