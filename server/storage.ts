import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { config, s3Configured } from './config.ts'

export interface StorageDriver {
  put(key: string, body: Buffer, contentType: string): Promise<void>
  delete(key: string): Promise<void>
  get(key: string): Promise<Buffer>
}

// Keys are portal-generated (uploads/<uuid>.<ext>). Reject anything that could escape the root.
export function assertSafeKey(key: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9/_.-]*$/.test(key) || key.includes('..')) {
    throw new Error('Unsafe storage key')
  }
}

const localRoot = resolve('.data')

const localDriver: StorageDriver = {
  async put(key, body) {
    assertSafeKey(key)
    const full = resolve(localRoot, key)
    if (full !== localRoot && !full.startsWith(localRoot + sep)) throw new Error('Unsafe storage key')
    await mkdir(dirname(full), { recursive: true })
    await writeFile(full, body, { flag: 'wx', mode: 0o600 })
  },
  async delete(key) {
    assertSafeKey(key)
    const full = resolve(localRoot, key)
    if (full === localRoot || !full.startsWith(localRoot + sep)) return
    await unlink(full).catch(() => undefined)
  },
  async get(key) {
    assertSafeKey(key)
    const full = resolve(localRoot, key)
    if (full === localRoot || !full.startsWith(localRoot + sep)) throw new Error('Unsafe storage key')
    return readFile(full)
  },
}

const s3Client = s3Configured
  ? new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: config.S3_ACCESS_KEY_ID!, secretAccessKey: config.S3_SECRET_ACCESS_KEY! },
    })
  : null

const s3Driver: StorageDriver = {
  async put(key, body, contentType) {
    assertSafeKey(key)
    await s3Client!.send(new PutObjectCommand({
      Bucket: config.S3_BUCKET, Key: key, Body: body, ContentType: contentType, ServerSideEncryption: 'AES256',
    }))
  },
  async delete(key) {
    assertSafeKey(key)
    await s3Client!.send(new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key: key }))
  },
  async get(key) {
    assertSafeKey(key)
    const result = await s3Client!.send(new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }))
    return Buffer.from(await result.Body!.transformToByteArray())
  },
}

// Production enforces S3 (see config.ts). Local driver is a dev-only fallback.
export const storage: StorageDriver = s3Configured ? s3Driver : localDriver
export const storageBackend = s3Configured ? 's3' : 'local'
