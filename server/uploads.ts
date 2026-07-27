import { randomUUID } from 'node:crypto'
import { fileTypeFromBuffer } from 'file-type'
import multer from 'multer'
import { storage } from './storage.ts'

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 4 },
})

const idImageTypes = new Set(['application/pdf', 'image/jpeg', 'image/png'])
const allowedByField: Record<string, ReadonlySet<string>> = {
  resume: new Set(['application/pdf']),
  identityDocument: idImageTypes,
  identityDocumentBack: idImageTypes,
  profilePicture: new Set(['image/jpeg', 'image/png']),
  otherDocument: idImageTypes,
}

const extensions: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

// Validates magic bytes, then stores the file in object storage and returns its opaque key.
export async function validateAndStoreUpload(file: Express.Multer.File | undefined) {
  if (!file) return null
  const allowed = allowedByField[file.fieldname]
  if (!allowed) throw new Error('Unexpected upload field')
  const detected = await fileTypeFromBuffer(file.buffer)
  if (!detected || !allowed.has(detected.mime)) throw new Error('File content does not match an allowed type')
  if (file.mimetype !== detected.mime) throw new Error('Declared and detected file types do not match')
  const key = `uploads/${randomUUID()}.${extensions[detected.mime]}`
  await storage.put(key, file.buffer, detected.mime)
  return key
}
