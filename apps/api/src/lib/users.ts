/** User columns that are safe to return (never passwordHash). */
export const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  firstName: true,
  lastName: true,
  phone: true,
  profileImageId: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

/** Minimal user reference for embedding in other records. */
export const userRefSelect = {
  id: true,
  firstName: true,
  lastName: true,
  role: true,
  profileImageId: true,
} as const;

export const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

/** Splits an object into the listed keys and the rest (undefined values dropped). */
export function splitFields<T extends Record<string, unknown>>(obj: T, keys: readonly string[]) {
  const picked: Partial<T> = {};
  const rest: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (keys.includes(k)) (picked as Record<string, unknown>)[k] = v;
    else (rest as Record<string, unknown>)[k] = v;
  }
  return { picked, rest };
}
