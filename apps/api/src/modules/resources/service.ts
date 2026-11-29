import type { ResourceInput } from '@lsms/shared';
import { toDate, todayIso } from '../../lib/dates';
import { badRequest, notFound } from '../../lib/errors';
import { removeStoredFile, saveFileAsset } from '../../lib/files';
import { prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { fileSummarySelect } from '../people/files';

const resourceInclude = {
  file: { select: fileSummarySelect },
  uploadedBy: { select: userRefSelect },
  course: { select: { id: true, code: true, name: true } },
} as const;

/** Students only see resources whose visibleFrom date has arrived. */
export function listResources(courseIds: string[], opts: { visibleOnly: boolean }) {
  return prisma.resource.findMany({
    where: {
      courseId: { in: courseIds },
      ...(opts.visibleOnly && { OR: [{ visibleFrom: null }, { visibleFrom: { lte: toDate(todayIso()) } }] }),
    },
    include: resourceInclude,
    orderBy: { createdAt: 'desc' },
  });
}

export async function getResource(id: string) {
  const r = await prisma.resource.findUnique({ where: { id }, include: resourceInclude });
  if (!r) throw notFound('Resource');
  return r;
}

export async function createResource(
  courseId: string,
  input: ResourceInput,
  file: Express.Multer.File | undefined,
  actorId: string,
) {
  if (!file && !input.url) throw badRequest('Attach a file or enter a link');
  if (file && input.url) throw badRequest('Choose either a file or a link, not both');
  const { visibleFrom, url, ...rest } = input;
  return prisma.$transaction(async (tx) => {
    const asset = file ? await saveFileAsset(tx, file, actorId) : null;
    return tx.resource.create({
      data: {
        ...rest,
        courseId,
        type: asset ? 'FILE' : 'LINK',
        fileId: asset?.id,
        url: asset ? null : url,
        visibleFrom: visibleFrom ? toDate(visibleFrom) : null,
        uploadedById: actorId,
      },
      include: resourceInclude,
    });
  });
}

export async function updateResource(id: string, input: Partial<ResourceInput>) {
  const existing = await getResource(id);
  if (input.url && existing.type === 'FILE') throw badRequest('A file resource cannot be turned into a link');
  const { visibleFrom, ...rest } = input;
  return prisma.resource.update({
    where: { id },
    data: { ...rest, ...(visibleFrom !== undefined && { visibleFrom: visibleFrom ? toDate(visibleFrom) : null }) },
    include: resourceInclude,
  });
}

export async function deleteResource(id: string) {
  const r = await prisma.resource.findUnique({ where: { id }, include: { file: true } });
  if (!r) throw notFound('Resource');
  if (r.file) {
    await prisma.fileAsset.delete({ where: { id: r.file.id } }); // cascades to the resource
    await removeStoredFile(r.file.storageKey);
  } else {
    await prisma.resource.delete({ where: { id } });
  }
}
