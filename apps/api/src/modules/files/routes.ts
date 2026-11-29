import { param } from '../../lib/http';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { idSchema } from '@lsms/shared';
import { absolutePath } from '../../lib/files';
import { forbidden, notFound, parse } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { authenticate, authOf } from '../../middleware/auth';
import { authorizeFile, signedFileUrl, verifySignature } from './service';

export const filesRouter = Router();

const INLINE_TYPES = /^(image\/|application\/pdf$|audio\/|video\/|text\/plain$)/;

/** Streams a file. Access was checked when the signed link was issued. */
filesRouter.get('/:id/content', async (req, res) => {
  const { exp, sig, download } = parse(
    z.object({ exp: z.coerce.number(), sig: z.string().max(100), download: z.string().optional() }),
    req.query,
  );
  if (!verifySignature(param(req, 'id'), exp, sig)) throw forbidden('This link has expired');
  const file = await prisma.fileAsset.findUnique({ where: { id: param(req, 'id') } });
  if (!file) throw notFound('File');
  const full = absolutePath(file.storageKey);
  if (!fs.existsSync(full)) throw notFound('File');

  const inline = !download && INLINE_TYPES.test(file.mimeType);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.size));
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
  );
  res.setHeader('Cache-Control', 'private, max-age=600');
  fs.createReadStream(full).pipe(res);
});

filesRouter.use(authenticate);

/** Checks access and returns a short-lived signed URL for one file. */
filesRouter.get('/:id/link', async (req, res) => {
  const file = await authorizeFile(authOf(req), param(req, 'id'));
  res.json({ ...signedFileUrl(file.id), originalName: file.originalName, mimeType: file.mimeType });
});

/** Batch version for lists (e.g. avatars). Files the user can't read are simply left out. */
filesRouter.post('/links', async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(idSchema).max(100) }), req.body);
  const out: Record<string, { url: string; expiresAt: number }> = {};
  for (const id of new Set(ids)) {
    try {
      const file = await authorizeFile(authOf(req), id);
      out[file.id] = signedFileUrl(file.id);
    } catch {
      /* skip inaccessible files */
    }
  }
  res.json(out);
});
