import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config';
import { badRequest } from './errors';
import type { Db } from './prisma';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const DOCUMENT_TYPES = [
  ...IMAGE_TYPES,
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  // language-learning media
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/x-wav',
  'video/mp4',
];

export type UploadKind = 'image' | 'document';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    const dir = path.join(config.storageDir, month);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

/** Multer instance that accepts only the allowed MIME types for the kind. */
export function uploader(kind: UploadKind) {
  const allowed = kind === 'image' ? IMAGE_TYPES : DOCUMENT_TYPES;
  return multer({
    storage,
    limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 10 },
    fileFilter: (_req, file, cb) => {
      if (allowed.includes(file.mimetype)) cb(null, true);
      else cb(badRequest(kind === 'image' ? 'Images only (JPG, PNG, WebP, GIF)' : 'This file type is not allowed'));
    },
  });
}

export const storageKeyOf = (file: Express.Multer.File) =>
  path.relative(config.storageDir, file.path).split(path.sep).join('/');

export const absolutePath = (storageKey: string) => {
  const full = path.resolve(config.storageDir, storageKey);
  // guard against path traversal via a tampered storage key
  if (!full.startsWith(config.storageDir)) throw badRequest('Invalid file path');
  return full;
};

/** Records an uploaded file in FileAsset and returns the row. */
export function saveFileAsset(db: Db, file: Express.Multer.File, uploadedById: string) {
  return db.fileAsset.create({
    data: {
      storageKey: storageKeyOf(file),
      originalName: file.originalname.slice(0, 255),
      mimeType: file.mimetype,
      size: file.size,
      uploadedById,
    },
  });
}

/** Deletes a stored file from disk, ignoring files that are already gone. */
export async function removeStoredFile(storageKey: string) {
  await fs.promises.rm(absolutePath(storageKey), { force: true });
}

/** Removes files multer wrote to disk when the request then fails validation. */
export async function discardUploads(files: Express.Multer.File[] | undefined) {
  await Promise.all((files ?? []).map((f) => fs.promises.rm(f.path, { force: true })));
}

export const requestFiles = (req: { files?: unknown; file?: Express.Multer.File }): Express.Multer.File[] => {
  if (Array.isArray(req.files)) return req.files as Express.Multer.File[];
  return req.file ? [req.file] : [];
};
