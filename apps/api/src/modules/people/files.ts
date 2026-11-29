import { notFound } from '../../lib/errors';
import { removeStoredFile, saveFileAsset } from '../../lib/files';
import { prisma } from '../../lib/prisma';

// Profile images and personal documents work the same way for students and employees.

export const fileSummarySelect = {
  id: true,
  originalName: true,
  mimeType: true,
  size: true,
  createdAt: true,
} as const;

export async function setProfileImage(userId: string, file: Express.Multer.File, actorId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { profileImage: true } });
  if (!user) throw notFound('User');
  const asset = await prisma.$transaction(async (tx) => {
    const created = await saveFileAsset(tx, file, actorId);
    await tx.user.update({ where: { id: userId }, data: { profileImageId: created.id } });
    if (user.profileImage) await tx.fileAsset.delete({ where: { id: user.profileImage.id } });
    return created;
  });
  if (user.profileImage) await removeStoredFile(user.profileImage.storageKey);
  return { profileImageId: asset.id };
}

export async function addPersonDocument(
  userId: string,
  file: Express.Multer.File,
  label: string | null | undefined,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const asset = await saveFileAsset(tx, file, actorId);
    return tx.personDocument.create({
      data: { userId, fileId: asset.id, label, uploadedById: actorId },
      include: { file: { select: fileSummarySelect } },
    });
  });
}

export async function removePersonDocument(userId: string, documentId: string) {
  const doc = await prisma.personDocument.findFirst({ where: { id: documentId, userId }, include: { file: true } });
  if (!doc) throw notFound('Document');
  await prisma.fileAsset.delete({ where: { id: doc.fileId } }); // cascades to the document row
  await removeStoredFile(doc.file.storageKey);
}
