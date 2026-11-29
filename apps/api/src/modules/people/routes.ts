import { param } from '../../lib/http';
import { Router } from 'express';
import { documentLabelSchema } from '@lsms/shared';
import { badRequest, parse } from '../../lib/errors';
import { discardUploads, uploader } from '../../lib/files';
import { authOf } from '../../middleware/auth';
import { addPersonDocument, removePersonDocument, setProfileImage } from './files';

/**
 * Profile image + document routes for a person collection (students or employees).
 * `ensure` checks the id belongs to that collection before any file is stored.
 */
export function personFileRoutes(ensure: (id: string) => Promise<void>) {
  const router = Router({ mergeParams: true });

  router.post('/:id/image', uploader('image').single('file'), async (req, res) => {
    if (!req.file) throw badRequest('Choose an image to upload');
    try {
      await ensure(param(req, 'id'));
    } catch (err) {
      await discardUploads([req.file]);
      throw err;
    }
    res.json(await setProfileImage(param(req, 'id'), req.file, authOf(req).sub));
  });

  router.post('/:id/documents', uploader('document').single('file'), async (req, res) => {
    if (!req.file) throw badRequest('Choose a file to upload');
    try {
      await ensure(param(req, 'id'));
      const { label } = parse(documentLabelSchema, req.body);
      res.status(201).json(await addPersonDocument(param(req, 'id'), req.file, label, authOf(req).sub));
    } catch (err) {
      await discardUploads([req.file]);
      throw err;
    }
  });

  router.delete('/:id/documents/:documentId', async (req, res) => {
    await ensure(param(req, 'id'));
    await removePersonDocument(param(req, 'id'), param(req, 'documentId'));
    res.status(204).end();
  });

  return router;
}
