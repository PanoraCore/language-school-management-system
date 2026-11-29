import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import {
  accommodationSchema,
  accommodationUpdateSchema,
  listQuerySchema,
  placementSchema,
  placementUpdateSchema,
  queryBool,
} from '@lsms/shared';
import { badRequest, parse } from '../../lib/errors';
import { discardUploads, requestFiles, uploader } from '../../lib/files';
import { authOf, requirePermission } from '../../middleware/auth';
import * as accommodation from './service';

export const accommodationRouter = Router();
accommodationRouter.use(requirePermission('ACCOMMODATION'));

const listSchema = listQuerySchema.extend({ city: z.string().max(100).optional(), includeInactive: queryBool.optional() });

accommodationRouter.get('/', async (req, res) => {
  const { city, includeInactive, ...q } = parse(listSchema, req.query);
  res.json(await accommodation.listAccommodation(q, { city, includeInactive }));
});

accommodationRouter.post('/', async (req, res) => {
  const created = await accommodation.createAccommodation(parse(accommodationSchema, req.body));
  res.status(201).json(await accommodation.getAccommodation(created.id));
});

accommodationRouter.get('/:id', async (req, res) => {
  res.json(await accommodation.getAccommodation(param(req, 'id')));
});

accommodationRouter.patch('/:id', async (req, res) => {
  res.json(await accommodation.updateAccommodation(param(req, 'id'), parse(accommodationUpdateSchema, req.body)));
});

accommodationRouter.delete('/:id', async (req, res) => {
  res.json(await accommodation.removeAccommodation(param(req, 'id')));
});

accommodationRouter.post('/:id/images', uploader('image').array('files', 10), async (req, res) => {
  const files = requestFiles(req);
  if (files.length === 0) throw badRequest('Choose at least one image');
  try {
    res.status(201).json(await accommodation.addImages(param(req, 'id'), files, authOf(req).sub));
  } catch (err) {
    await discardUploads(files);
    throw err;
  }
});

accommodationRouter.delete('/:id/images/:fileId', async (req, res) => {
  await accommodation.removeImage(param(req, 'id'), param(req, 'fileId'));
  res.status(204).end();
});

accommodationRouter.post('/:id/placements', async (req, res) => {
  res.status(201).json(await accommodation.createPlacement(param(req, 'id'), parse(placementSchema, req.body)));
});

accommodationRouter.patch('/:id/placements/:placementId', async (req, res) => {
  res.json(
    await accommodation.updatePlacement(param(req, 'id'), param(req, 'placementId'), parse(placementUpdateSchema, req.body)),
  );
});

accommodationRouter.delete('/:id/placements/:placementId', async (req, res) => {
  await accommodation.deletePlacement(param(req, 'id'), param(req, 'placementId'));
  res.status(204).end();
});
