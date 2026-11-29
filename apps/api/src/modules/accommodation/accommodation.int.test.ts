import { describe, expect, it } from 'vitest';
import { addDays, todayIso } from '../../lib/dates';
import { makeUser } from '../../test/factories';

describe('accommodation placements', () => {
  it('enforces capacity per day and prevents double-booking a student', async () => {
    const office = await makeUser('STAFF', { permissions: ['ACCOMMODATION'] });
    const [s1, s2, s3] = [await makeUser('STUDENT'), await makeUser('STUDENT'), await makeUser('STUDENT')];
    const home = await office.post('/api/v1/admin/accommodation').send({ propertyName: 'Homestay', capacity: 1, pricePerWeek: 200 });
    expect(home.status).toBe(201);
    const url = `/api/v1/admin/accommodation/${home.body.id}/placements`;
    const t = todayIso();

    expect((await office.post(url).send({ studentId: s1.id, startDate: t, endDate: addDays(t, 13) })).status).toBe(201);
    // overlapping stay in a single room is refused
    expect((await office.post(url).send({ studentId: s2.id, startDate: addDays(t, 13), endDate: addDays(t, 20) })).status).toBe(409);
    // back-to-back is fine
    expect((await office.post(url).send({ studentId: s2.id, startDate: addDays(t, 14), endDate: addDays(t, 20) })).status).toBe(201);

    // a student can't be in two places at once
    const other = await office.post('/api/v1/admin/accommodation').send({ propertyName: 'Residence', capacity: 5 });
    const clash = await office
      .post(`/api/v1/admin/accommodation/${other.body.id}/placements`)
      .send({ studentId: s1.id, startDate: addDays(t, 5), endDate: addDays(t, 8) });
    expect(clash.status).toBe(409);

    // cancelled placements don't take up space
    expect(
      (await office.post(url).send({ studentId: s3.id, startDate: t, endDate: addDays(t, 3), status: 'CANCELLED' })).status,
    ).toBe(201);

    const detail = await office.get(`/api/v1/admin/accommodation/${home.body.id}`);
    expect(detail.body.placements).toHaveLength(3);
    const list = await office.get('/api/v1/admin/accommodation');
    expect(list.body.items.find((a: { id: string }) => a.id === home.body.id).available).toBe(false);
  });

  it("won't shrink capacity below current occupancy and deactivates properties with history", async () => {
    const office = await makeUser('STAFF', { permissions: ['ACCOMMODATION'] });
    const [s1, s2] = [await makeUser('STUDENT'), await makeUser('STUDENT')];
    const flat = await office.post('/api/v1/admin/accommodation').send({ propertyName: 'Flat', capacity: 2 });
    const t = todayIso();
    for (const s of [s1, s2]) {
      await office.post(`/api/v1/admin/accommodation/${flat.body.id}/placements`).send({ studentId: s.id, startDate: t, endDate: addDays(t, 10), status: 'ACTIVE' });
    }
    expect((await office.patch(`/api/v1/admin/accommodation/${flat.body.id}`).send({ capacity: 1 })).status).toBe(409);
    const removed = await office.del(`/api/v1/admin/accommodation/${flat.body.id}`);
    expect(removed.body).toEqual({ deactivated: true });
  });
});
