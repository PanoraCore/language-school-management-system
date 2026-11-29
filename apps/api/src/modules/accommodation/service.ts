import type { AccommodationInput, ListQuery, PlacementInput, PlacementStatus } from '@lsms/shared';
import { isoDay, toDate, todayIso } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { removeStoredFile, saveFileAsset } from '../../lib/files';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma, type Tx } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { placementFits } from './capacity';

const OCCUPYING: PlacementStatus[] = ['BOOKED', 'ACTIVE'];

const accommodationData = (input: Partial<AccommodationInput>) => {
  const { availableFrom, ...rest } = input;
  return { ...rest, ...(availableFrom !== undefined && { availableFrom: availableFrom ? toDate(availableFrom) : null }) };
};

export async function listAccommodation(q: ListQuery, f: { city?: string; includeInactive?: boolean }) {
  const today = toDate(todayIso());
  const where: Prisma.AccommodationWhereInput = {
    ...(!f.includeInactive && { isActive: true }),
    ...(f.city && { city: contains(f.city) }),
    ...(q.search && {
      OR: [
        { propertyName: contains(q.search) },
        { city: contains(q.search) },
        { postcode: contains(q.search) },
        { landlordName: contains(q.search) },
      ],
    }),
  };
  const orderBy = sortArgs<Prisma.AccommodationOrderByWithRelationInput>(
    q,
    {
      propertyName: (o) => ({ propertyName: o }),
      city: (o) => ({ city: o }),
      pricePerWeek: (o) => ({ pricePerWeek: o }),
      capacity: (o) => ({ capacity: o }),
    },
    'propertyName',
  );
  const [rows, total] = await prisma.$transaction([
    prisma.accommodation.findMany({
      where,
      orderBy,
      ...pageArgs(q),
      include: {
        images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { fileId: true } },
        placements: {
          where: { status: { in: OCCUPYING }, startDate: { lte: today }, endDate: { gte: today } },
          select: { id: true, student: { select: userRefSelect } },
        },
      },
    }),
    prisma.accommodation.count({ where }),
  ]);
  const items = rows.map(({ placements, ...a }) => ({
    ...a,
    currentOccupants: placements.map((p) => p.student),
    available: placements.length < a.capacity,
  }));
  return paginated(items, total, q);
}

export async function getAccommodation(id: string) {
  const acc = await prisma.accommodation.findUnique({
    where: { id },
    include: {
      images: { orderBy: { sortOrder: 'asc' }, include: { file: { select: { id: true, originalName: true } } } },
      placements: {
        orderBy: { startDate: 'desc' },
        include: {
          student: { select: { ...userRefSelect, email: true, studentProfile: { select: { studentNumber: true } } } },
        },
      },
    },
  });
  if (!acc) throw notFound('Accommodation');
  return acc;
}

export function createAccommodation(input: AccommodationInput) {
  return prisma.accommodation.create({ data: accommodationData(input) as Prisma.AccommodationCreateInput });
}

export async function updateAccommodation(id: string, input: Partial<AccommodationInput>) {
  await ensure(id);
  if (input.capacity !== undefined) {
    const today = todayIso();
    const current = await prisma.placement.count({
      where: { accommodationId: id, status: { in: OCCUPYING }, endDate: { gte: toDate(today) }, startDate: { lte: toDate(today) } },
    });
    if (input.capacity < current) throw conflict(`${current} students are staying here now — capacity can't go below that`);
  }
  await prisma.accommodation.update({ where: { id }, data: accommodationData(input) });
  return getAccommodation(id);
}

/** Properties with placement history are deactivated; unused ones are deleted. */
export async function removeAccommodation(id: string) {
  await ensure(id);
  const placements = await prisma.placement.count({ where: { accommodationId: id } });
  if (placements > 0) {
    await prisma.accommodation.update({ where: { id }, data: { isActive: false } });
    return { deactivated: true };
  }
  const images = await prisma.accommodationImage.findMany({ where: { accommodationId: id }, include: { file: true } });
  await prisma.$transaction([
    prisma.fileAsset.deleteMany({ where: { id: { in: images.map((i) => i.fileId) } } }),
    prisma.accommodation.delete({ where: { id } }),
  ]);
  await Promise.all(images.map((i) => removeStoredFile(i.file.storageKey)));
  return { deleted: true };
}

export async function addImages(id: string, files: Express.Multer.File[], actorId: string) {
  await ensure(id);
  await prisma.$transaction(async (tx) => {
    const last = await tx.accommodationImage.aggregate({ where: { accommodationId: id }, _max: { sortOrder: true } });
    let order = (last._max.sortOrder ?? -1) + 1;
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, actorId);
      await tx.accommodationImage.create({ data: { accommodationId: id, fileId: asset.id, sortOrder: order++ } });
    }
  });
  return getAccommodation(id);
}

export async function removeImage(id: string, fileId: string) {
  const image = await prisma.accommodationImage.findUnique({
    where: { accommodationId_fileId: { accommodationId: id, fileId } },
    include: { file: true },
  });
  if (!image) throw notFound('Image');
  await prisma.fileAsset.delete({ where: { id: fileId } });
  await removeStoredFile(image.file.storageKey);
}

// ─── Placements ───────────────────────────────────────────────────────────────

async function assertPlacementFits(
  tx: Tx,
  accommodationId: string,
  studentId: string,
  startDate: string,
  endDate: string,
  excludeId?: string,
) {
  const locked = await tx.$queryRaw<{ capacity: number; isActive: boolean }[]>`
    SELECT capacity, "isActive" FROM accommodations WHERE id = ${accommodationId} FOR UPDATE`;
  if (locked.length === 0) throw notFound('Accommodation');
  if (!locked[0].isActive) throw conflict('This property is no longer active');

  const overlapWhere = {
    status: { in: OCCUPYING },
    startDate: { lte: toDate(endDate) },
    endDate: { gte: toDate(startDate) },
    ...(excludeId && { id: { not: excludeId } }),
  };
  const others = await tx.placement.findMany({
    where: { accommodationId, ...overlapWhere },
    select: { startDate: true, endDate: true },
  });
  const ranges = others.map((p) => ({ startDate: isoDay(p.startDate), endDate: isoDay(p.endDate) }));
  if (!placementFits(locked[0].capacity, ranges, startDate, endDate)) {
    throw conflict('The property is full for some of these dates');
  }
  const doubleBooked = await tx.placement.findFirst({ where: { studentId, ...overlapWhere } });
  if (doubleBooked) throw conflict('This student already has accommodation for some of these dates');
}

export async function createPlacement(accommodationId: string, input: PlacementInput) {
  return prisma.$transaction(async (tx) => {
    const student = await tx.user.findFirst({ where: { id: input.studentId, role: 'STUDENT' } });
    if (!student) throw notFound('Student');
    if (OCCUPYING.includes(input.status)) {
      await assertPlacementFits(tx, accommodationId, input.studentId, input.startDate, input.endDate);
    }
    return tx.placement.create({
      data: {
        accommodationId,
        studentId: input.studentId,
        startDate: toDate(input.startDate),
        endDate: toDate(input.endDate),
        status: input.status,
        notes: input.notes,
      },
      include: { student: { select: userRefSelect } },
    });
  });
}

export async function updatePlacement(
  accommodationId: string,
  placementId: string,
  input: { startDate?: string; endDate?: string; status?: PlacementStatus; notes?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.placement.findFirst({ where: { id: placementId, accommodationId } });
    if (!existing) throw notFound('Placement');
    const startDate = input.startDate ?? isoDay(existing.startDate);
    const endDate = input.endDate ?? isoDay(existing.endDate);
    if (endDate < startDate) throw badRequest('End date must be on or after start date');
    const status = input.status ?? existing.status;
    if (OCCUPYING.includes(status)) {
      await assertPlacementFits(tx, accommodationId, existing.studentId, startDate, endDate, placementId);
    }
    return tx.placement.update({
      where: { id: placementId },
      data: { startDate: toDate(startDate), endDate: toDate(endDate), status, notes: input.notes },
      include: { student: { select: userRefSelect } },
    });
  });
}

export async function deletePlacement(accommodationId: string, placementId: string) {
  const existing = await prisma.placement.findFirst({
    where: { id: placementId, accommodationId },
    include: { _count: { select: { invoiceLines: true } } },
  });
  if (!existing) throw notFound('Placement');
  if (existing._count.invoiceLines > 0) throw conflict('This stay has been invoiced — cancel it instead');
  await prisma.placement.delete({ where: { id: placementId } });
}

async function ensure(id: string) {
  if (!(await prisma.accommodation.findUnique({ where: { id }, select: { id: true } }))) throw notFound('Accommodation');
}
