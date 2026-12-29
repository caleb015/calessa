import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const TEST_EMAIL = 'e2e+guests@example.com';
const TEST_PASSWORD = 'e2e-password-123';
const BAD_TOKEN = 'Bearer this.is.not.a.valid.jwt';

describe('Guests (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let createdId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = moduleRef.get(PrismaService);
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+guests' } } });
    await prisma.guest.deleteMany({ where: { primaryName: { startsWith: 'E2E Test' } } });

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(201);

    token = `Bearer ${res.body.access_token}`;
  });

  afterAll(async () => {
    await prisma.guest.deleteMany({ where: { primaryName: { startsWith: 'E2E Test' } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+guests' } } });
    await app.close();
  });

  // ── GET /admin/guests ────────────────────────────────────────────────────────

  describe('GET /admin/guests', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer()).get('/admin/guests').expect(401);
    });

    it('returns 401 with a bad token', () => {
      return request(app.getHttpServer())
        .get('/admin/guests')
        .set('Authorization', BAD_TOKEN)
        .expect(401);
    });

    it('returns array with valid token', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/guests')
        .set('Authorization', token)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it("includes each guest's table and seat for the Seat column, or null when they have none", async () => {
      const table = await prisma.seatingTable.create({ data: { tableNumber: 98, name: 'E2E Seat Column Table', capacity: 4 } });
      try {
        const seated = await prisma.guest.create({ data: { primaryName: 'E2E Test Seated', invitationCode: 'E2ESEAT1' } });
        const unseated = await prisma.guest.create({ data: { primaryName: 'E2E Test Unseated', invitationCode: 'E2ESEAT2' } });
        await prisma.seatingAssignment.create({ data: { guestId: seated.id, tableId: table.id, seatLabel: 'Seat 2', notes: 'private note' } });

        const res = await request(app.getHttpServer()).get('/admin/guests').set('Authorization', token).expect(200);
        type Row = { id: string; seatingAssignment: unknown };
        const byId = (id: string) => (res.body as Row[]).find(g => g.id === id)!;
        // Only what the column needs: the seat and the table's name and number.
        expect(byId(seated.id).seatingAssignment).toEqual({ seatLabel: 'Seat 2', table: { id: table.id, tableNumber: 98, name: 'E2E Seat Column Table' } });
        expect(byId(unseated.id).seatingAssignment).toBeNull();
      } finally {
        await prisma.guest.deleteMany({ where: { invitationCode: { in: ['E2ESEAT1', 'E2ESEAT2'] } } });
        await prisma.seatingTable.delete({ where: { id: table.id } });
      }
    });
  });

  // ── POST /admin/guests ───────────────────────────────────────────────────────

  describe('POST /admin/guests', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer())
        .post('/admin/guests')
        .send({ primaryName: 'E2E Test Guest' })
        .expect(401);
    });

    it('creates a guest with auto-generated code', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ primaryName: 'E2E Test Guest', group: 'Family' })
        .expect(201);

      expect(res.body.primaryName).toBe('E2E Test Guest');
      expect(res.body.invitationCode).toBeDefined();
      expect(res.body.invitationCode.length).toBe(8);
      createdId = res.body.id;
    });

    it('creates a guest with a provided code', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ primaryName: 'E2E Test Guest 2', invitationCode: 'E2ECODE1' })
        .expect(201);

      expect(res.body.invitationCode).toBe('E2ECODE1');
    });

    it('returns 409 when invitation code is already taken', () => {
      return request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ primaryName: 'E2E Test Guest 3', invitationCode: 'E2ECODE1' })
        .expect(409);
    });

    it('returns 400 when primaryName is missing', () => {
      return request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ group: 'Family' })
        .expect(400);
    });

    it('rejects unknown fields', () => {
      return request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ primaryName: 'E2E Test Guest', hackField: 'bad' })
        .expect(400);
    });

    it('accepts the add-guest form with blank optional fields', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests')
        .set('Authorization', token)
        .send({ primaryName: '  E2E Test Blank  ', email: '', phone: '', group: '', invitationCode: '', notes: '', allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false })
        .expect(201);
      expect(res.body.primaryName).toBe('E2E Test Blank');
      expect(res.body.email).toBeNull();
      expect(res.body.group).toBeNull();
      expect(res.body.invitationCode).toHaveLength(8);
    });

    it('still rejects an invalid email and a blank name', async () => {
      await request(app.getHttpServer()).post('/admin/guests').set('Authorization', token)
        .send({ primaryName: 'E2E Test Bad Email', email: 'not-an-email' }).expect(400);
      await request(app.getHttpServer()).post('/admin/guests').set('Authorization', token)
        .send({ primaryName: '   ' }).expect(400);
    });
  });

  // ── POST /admin/guests/bulk ──────────────────────────────────────────────────

  describe('POST /admin/guests/bulk', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer())
        .post('/admin/guests/bulk')
        .send({ guests: [{ primaryName: 'E2E Test Bulk A' }] })
        .expect(401);
    });

    it('creates multiple guests and returns a summary', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests/bulk')
        .set('Authorization', token)
        .send({
          guests: [
            { primaryName: 'E2E Test Bulk A', group: 'Family' },
            { primaryName: 'E2E Test Bulk B', group: 'Friends' },
          ],
        })
        .expect(201);

      expect(res.body.created).toBe(2);
      expect(res.body.skipped).toBe(0);
      expect(res.body.errors).toHaveLength(0);
    });

    it('skips duplicate codes and reports errors without failing the batch', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests/bulk')
        .set('Authorization', token)
        .send({
          guests: [
            { primaryName: 'E2E Test Bulk C' },
            { primaryName: 'E2E Test Bulk D', invitationCode: 'E2ECODE1' }, // already taken
          ],
        })
        .expect(201);

      expect(res.body.created).toBe(1);
      expect(res.body.skipped).toBe(1);
      expect(res.body.errors[0].name).toBe('E2E Test Bulk D');
    });

    it('skips invalid rows with a reason and imports the rest', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/guests/bulk')
        .set('Authorization', token)
        .send({
          guests: [
            { primaryName: 'E2E Test Bulk E', email: 'e@example.com', group: 'Family' },
            { primaryName: 'E2E Test Bulk F', email: '09171234567' }, // phone in the email column
            { primaryName: '', email: 'g@example.com' },
            { primaryName: 'E2E Test Bulk H', email: '', group: '' },
          ],
        })
        .expect(201);

      expect(res.body.created).toBe(2);
      expect(res.body.skipped).toBe(2);
      expect(res.body.errors.map((e: any) => e.row)).toEqual([2, 3]);
      expect(res.body.errors[0].reason).toMatch(/email/);
      expect(res.body.errors[1].reason).toMatch(/primaryName/);
    });

    it('returns 400 when guests array is empty', () => {
      return request(app.getHttpServer())
        .post('/admin/guests/bulk')
        .set('Authorization', token)
        .send({ guests: [] })
        .expect(400);
    });
  });

  // ── GET /admin/guests/:id ────────────────────────────────────────────────────

  describe('GET /admin/guests/:id', () => {
    it('returns the guest', async () => {
      const res = await request(app.getHttpServer())
        .get(`/admin/guests/${createdId}`)
        .set('Authorization', token)
        .expect(200);
      expect(res.body.id).toBe(createdId);
    });

    it('returns 404 for unknown id', () => {
      return request(app.getHttpServer())
        .get('/admin/guests/nonexistent-id')
        .set('Authorization', token)
        .expect(404);
    });
  });

  // ── PATCH /admin/guests/:id ──────────────────────────────────────────────────

  describe('PATCH /admin/guests/:id', () => {
    it('updates guest fields', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/admin/guests/${createdId}`)
        .set('Authorization', token)
        .send({ allowedPartySize: 4 })
        .expect(200);
      expect(res.body.allowedPartySize).toBe(4);
    });

    it('saves the profile form with blank optional fields, clearing them', async () => {
      await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token)
        .send({ email: 'kept@example.com', phone: '555', group: 'Family', notes: 'hi' }).expect(200);
      // What the guest page sends when the email and other optional boxes are empty.
      const res = await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token)
        .send({ primaryName: ' E2E Renamed ', email: '', phone: '', group: '', notes: '', partyName: '', plusOneOfId: '', allowedPartySize: 2, plusOneAllowed: false, requiresMealSelection: false })
        .expect(200);
      expect(res.body).toMatchObject({ primaryName: 'E2E Renamed', email: null, phone: null, group: null, notes: null, partyName: null, allowedPartySize: 2 });
    });

    it('trims a typed email, and still rejects an invalid email, a blank name, or a blank code', async () => {
      const ok = await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token)
        .send({ email: ' new@example.com ' }).expect(200);
      expect(ok.body.email).toBe('new@example.com');
      const bad = await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token)
        .send({ email: 'not-an-email' }).expect(400);
      expect(JSON.stringify(bad.body)).toContain('Email must be a valid email address');
      await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token).send({ primaryName: '  ' }).expect(400);
      await request(app.getHttpServer()).patch(`/admin/guests/${createdId}`).set('Authorization', token).send({ invitationCode: '' }).expect(400);
    });

    it('returns 404 for unknown id', () => {
      return request(app.getHttpServer())
        .patch('/admin/guests/nonexistent-id')
        .set('Authorization', token)
        .send({ allowedPartySize: 2 })
        .expect(404);
    });
  });

  // ── DELETE /admin/guests/:id ─────────────────────────────────────────────────

  describe('DELETE /admin/guests/:id', () => {
    it('deletes the guest and returns 204', () => {
      return request(app.getHttpServer())
        .delete(`/admin/guests/${createdId}`)
        .set('Authorization', token)
        .expect(204);
    });

    it('returns 404 after deletion', () => {
      return request(app.getHttpServer())
        .get(`/admin/guests/${createdId}`)
        .set('Authorization', token)
        .expect(404);
    });
  });

  // ── Bulk import with plus ones ────────────────────────────────────────────────

  describe('Bulk import with plus ones', () => {
    const bulk = (guests: object[]) =>
      request(app.getHttpServer()).post('/admin/guests/bulk').set('Authorization', token).send({ guests }).expect(201).then(r => r.body);
    const find = (primaryName: string) =>
      prisma.guest.findFirst({ where: { primaryName }, include: { plusOneOf: { select: { primaryName: true } } } });

    it('links plus ones by name, to guests earlier, later or already on the list, and sets party names', async () => {
      await prisma.guest.create({ data: { primaryName: 'E2E Test Already Here', invitationCode: 'E2EBULK01' } });
      const result = await bulk([
        { primaryName: 'E2E Test Bulk Ella', plusOneOfName: 'e2e test  bulk marco' }, // before Marco; case and spaces ignored
        { primaryName: 'E2E Test Bulk Marco', group: 'Family', partyName: 'The Reyes Family' },
        { primaryName: 'E2E Test Bulk Theo', plusOneOfName: 'E2E Test Bulk Ella' }, // a plus one's plus one
        { primaryName: 'E2E Test Bulk Ana', plusOneOfName: 'E2E Test Already Here' },
        { primaryName: 'E2E Test Bulk Solo', plusOneOfName: '' },
      ]);
      expect(result).toEqual({ created: 5, skipped: 0, errors: [] });
      expect((await find('E2E Test Bulk Ella'))?.plusOneOf?.primaryName).toBe('E2E Test Bulk Marco');
      expect((await find('E2E Test Bulk Theo'))?.plusOneOf?.primaryName).toBe('E2E Test Bulk Ella');
      expect((await find('E2E Test Bulk Ana'))?.plusOneOf?.primaryName).toBe('E2E Test Already Here');
      expect(await find('E2E Test Bulk Marco')).toMatchObject({ partyName: 'The Reyes Family', plusOneOfId: null });
      expect(await find('E2E Test Bulk Solo')).toMatchObject({ plusOneOfId: null });
    });

    it('skips rows whose guest is missing, ambiguous, themselves, or in a loop, and adds the rest', async () => {
      await prisma.guest.createMany({ data: [
        { primaryName: 'E2E Test Twin', invitationCode: 'E2EBULK02' },
        { primaryName: 'E2E Test Twin', invitationCode: 'E2EBULK03' },
      ] });
      const result = await bulk([
        { primaryName: 'E2E Test Skip Missing', plusOneOfName: 'E2E Test Nobody' },
        { primaryName: 'E2E Test Skip Twin', plusOneOfName: 'E2E Test Twin' },
        { primaryName: 'E2E Test Skip Self', plusOneOfName: 'E2E Test Skip Self' },
        { primaryName: 'E2E Test Skip Loop A', plusOneOfName: 'E2E Test Skip Loop B' },
        { primaryName: 'E2E Test Skip Loop B', plusOneOfName: 'E2E Test Skip Loop A' },
        { primaryName: 'E2E Test Fine' },
      ]);
      expect(result.created).toBe(1);
      expect(result.errors.map((e: { row: number; reason: string }) => [e.row, e.reason])).toEqual([
        [1, expect.stringContaining('No guest named "E2E Test Nobody"')],
        [2, expect.stringContaining('More than one guest is named "E2E Test Twin"')],
        [3, expect.stringContaining("can't be their own plus one")],
        [4, expect.stringContaining('loop')],
        [5, expect.stringContaining('loop')],
      ]);
      expect(await prisma.guest.count({ where: { primaryName: { startsWith: 'E2E Test Skip' } } })).toBe(0);
    });

    it("skips a plus one whose guest couldn't be added, so both can be fixed and imported again", async () => {
      const result = await bulk([
        { primaryName: 'E2E Test Bad Host', email: 'not-an-email' },
        { primaryName: 'E2E Test Bad Host Plus', plusOneOfName: 'E2E Test Bad Host' },
      ]);
      expect(result.created).toBe(0);
      expect(result.errors.map((e: { row: number; reason: string }) => [e.row, e.reason])).toEqual([
        [1, expect.stringContaining('email')],
        [2, 'Not added because "E2E Test Bad Host" (line 1) wasn\'t added'],
      ]);
      // Fixed and imported again, both go in, linked.
      expect(await bulk([
        { primaryName: 'E2E Test Bad Host', email: 'host@example.com' },
        { primaryName: 'E2E Test Bad Host Plus', plusOneOfName: 'E2E Test Bad Host' },
      ])).toEqual({ created: 2, skipped: 0, errors: [] });
      expect((await find('E2E Test Bad Host Plus'))?.plusOneOf?.primaryName).toBe('E2E Test Bad Host');
    });
  });

  // ── Parties shown around the dashboard ────────────────────────────────────────

  describe('Parties on the RSVPs and Seating pages', () => {
    it('says whose plus one each guest is, with the party name, wherever guests are listed', async () => {
      const auth = (r: request.Test) => r.set('Authorization', token).expect(200).then(res => res.body);
      const host = await prisma.guest.create({ data: { primaryName: 'E2E Test Party Host', invitationCode: 'E2EPARTY1', partyName: 'The E2E Family' } });
      const plus = await prisma.guest.create({ data: { primaryName: 'E2E Test Party Plus', invitationCode: 'E2EPARTY2', plusOneOfId: host.id } });
      await prisma.rsvp.create({ data: { guestId: plus.id, status: 'ATTENDING', attendeeCount: 1 } });
      const table = await prisma.seatingTable.create({ data: { name: 'E2E Party Table', capacity: 4 } });
      try {
        const rsvps = await auth(request(app.getHttpServer()).get('/admin/rsvps'));
        expect(rsvps.find((r: { guestId: string }) => r.guestId === plus.id).guest.plusOneOf).toEqual({ id: host.id, primaryName: 'E2E Test Party Host' });

        const unassigned = await auth(request(app.getHttpServer()).get('/admin/seating/unassigned'));
        const byId = (id: string) => unassigned.find((g: { id: string }) => g.id === id);
        expect(byId(host.id)).toMatchObject({ partyName: 'The E2E Family', plusOneOf: null });
        expect(byId(plus.id).plusOneOf).toEqual({ id: host.id, primaryName: 'E2E Test Party Host' });

        await prisma.seatingAssignment.create({ data: { guestId: plus.id, tableId: table.id } });
        const tables = await auth(request(app.getHttpServer()).get('/admin/seating/tables'));
        const seated = tables.find((t: { id: string }) => t.id === table.id).assignments[0].guest;
        expect(seated.plusOneOf).toEqual({ id: host.id, primaryName: 'E2E Test Party Host' });
      } finally {
        await prisma.seatingTable.delete({ where: { id: table.id } }).catch(() => undefined);
      }
    });
  });

  // ── Plus ones ─────────────────────────────────────────────────────────────────

  describe('Plus ones', () => {
    const create = (body: object) =>
      request(app.getHttpServer()).post('/admin/guests').set('Authorization', token).send(body).expect(201).then(r => r.body);
    const patch = (id: string, body: object) =>
      request(app.getHttpServer()).patch(`/admin/guests/${id}`).set('Authorization', token).send(body);
    const get = (id: string) =>
      request(app.getHttpServer()).get(`/admin/guests/${id}`).set('Authorization', token).expect(200).then(r => r.body);

    it('links several plus ones to one guest, and shows them both ways', async () => {
      const host = await create({ primaryName: 'E2E Test Host' });
      const first = await create({ primaryName: 'E2E Test Plus A', plusOneOfId: host.id });
      const second = await create({ primaryName: 'E2E Test Plus B' });
      await patch(second.id, { plusOneOfId: host.id }).expect(200);

      const hostView = await get(host.id);
      expect(hostView.plusOneOf).toBeNull();
      expect(hostView.plusOnes.map((g: { primaryName: string }) => g.primaryName)).toEqual(['E2E Test Plus A', 'E2E Test Plus B']);
      expect(hostView.plusOnes[0]).toMatchObject({ id: first.id, rsvp: null });
      expect((await get(first.id)).plusOneOf).toEqual({ id: host.id, primaryName: 'E2E Test Host' });

      const list = (await request(app.getHttpServer()).get('/admin/guests').set('Authorization', token).expect(200)).body;
      expect(list.find((g: { id: string }) => g.id === second.id).plusOneOf).toEqual({ id: host.id, primaryName: 'E2E Test Host' });
      expect(list.find((g: { id: string }) => g.id === host.id).plusOnes).toHaveLength(2);
    });

    it('unlinks a plus one with null or an empty value', async () => {
      const host = await create({ primaryName: 'E2E Test Host 2' });
      const a = await create({ primaryName: 'E2E Test Plus C', plusOneOfId: host.id });
      const b = await create({ primaryName: 'E2E Test Plus D', plusOneOfId: host.id });
      expect((await patch(a.id, { plusOneOfId: null }).expect(200)).body.plusOneOfId).toBeNull();
      expect((await patch(b.id, { plusOneOfId: '' }).expect(200)).body.plusOneOfId).toBeNull();
      expect((await get(host.id)).plusOnes).toEqual([]);
    });

    it('keeps the plus ones (unlinked) when their guest is deleted', async () => {
      const host = await create({ primaryName: 'E2E Test Host 3' });
      const plus = await create({ primaryName: 'E2E Test Plus E', plusOneOfId: host.id });
      await request(app.getHttpServer()).delete(`/admin/guests/${host.id}`).set('Authorization', token).expect(204);
      const kept = await get(plus.id);
      expect(kept.primaryName).toBe('E2E Test Plus E');
      expect(kept.plusOneOfId).toBeNull();
    });

    it('refuses a guest being their own plus one, or a loop', async () => {
      const a = await create({ primaryName: 'E2E Test Loop A' });
      const b = await create({ primaryName: 'E2E Test Loop B', plusOneOfId: a.id });
      const c = await create({ primaryName: 'E2E Test Loop C', plusOneOfId: b.id });
      expect((await patch(a.id, { plusOneOfId: a.id }).expect(400)).body.message).toMatch(/own plus one/);
      expect((await patch(a.id, { plusOneOfId: b.id }).expect(400)).body.message).toMatch(/loop/);
      expect((await patch(a.id, { plusOneOfId: c.id }).expect(400)).body.message).toMatch(/loop/);
      expect((await get(a.id)).plusOneOfId).toBeNull(); // unchanged
    });

    it('refuses a guest that doesn\'t exist, or a value that isn\'t a guest id', async () => {
      const a = await create({ primaryName: 'E2E Test Lonely' });
      await patch(a.id, { plusOneOfId: '00000000-0000-4000-8000-000000000000' }).expect(400);
      await patch(a.id, { plusOneOfId: 'not-an-id' }).expect(400);
      await request(app.getHttpServer()).post('/admin/guests').set('Authorization', token)
        .send({ primaryName: 'E2E Test Orphan', plusOneOfId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    });

    it('needs a login', () => request(app.getHttpServer()).patch('/admin/guests/x').send({ plusOneOfId: null }).expect(401));
  });
});
