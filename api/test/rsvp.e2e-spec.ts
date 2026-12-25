import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const ADMIN_EMAIL = 'e2e+rsvp@example.com';
const ADMIN_PASSWORD = 'e2e-password-123';
const BAD_TOKEN = 'Bearer this.is.not.a.valid.jwt';
const TEST_CODE = 'RSVPE2E1';
const TEST_CODE_NO_PLUS = 'RSVPE2E2';

describe('RSVP (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let guestId: string;
  let rsvpId: string;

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

    // Clean up
    await prisma.rsvp.deleteMany({ where: { guest: { invitationCode: { in: [TEST_CODE, TEST_CODE_NO_PLUS] } } } });
    await prisma.guest.deleteMany({ where: { invitationCode: { in: [TEST_CODE, TEST_CODE_NO_PLUS] } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+rsvp' } } });

    // Create test guests
    const guest = await prisma.guest.create({
      data: { primaryName: 'E2E RSVP Guest', invitationCode: TEST_CODE, allowedPartySize: 2, plusOneAllowed: true },
    });
    guestId = guest.id;

    await prisma.guest.create({
      data: { primaryName: 'E2E RSVP Guest No Plus', invitationCode: TEST_CODE_NO_PLUS, allowedPartySize: 1, plusOneAllowed: false },
    });

    // Ensure RSVPs are enabled and the site is public (another spec file may have
    // left isPublic flipped off, which the test DB persists across separate runs)
    await prisma.weddingSettings.upsert({
      where: { id: 'singleton' },
      update: { isPublic: true, isRsvpEnabled: true, allowMaybe: false, rsvpDeadline: null },
      create: { id: 'singleton', isPublic: true, isRsvpEnabled: true, allowMaybe: false },
    });

    // Admin login
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });

    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(201);

    token = `Bearer ${res.body.access_token}`;
  });

  afterAll(async () => {
    await prisma.rsvp.deleteMany({ where: { guest: { invitationCode: { in: [TEST_CODE, TEST_CODE_NO_PLUS] } } } });
    await prisma.guest.deleteMany({ where: { invitationCode: { in: [TEST_CODE, TEST_CODE_NO_PLUS] } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+rsvp' } } });
    await app.close();
  });

  // ── GET /public/rsvp/:code ───────────────────────────────────────────────

  describe('GET /public/rsvp/:code', () => {
    it('returns guest data for a valid code (no auth required)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/public/rsvp/${TEST_CODE}`)
        .expect(200);

      expect(res.body.primaryName).toBe('E2E RSVP Guest');
      expect(res.body.allowedPartySize).toBe(2);
      // Tells the form whether to ask for a meal choice.
      expect(res.body.requiresMealSelection).toBe(false);
      // Own contact details are returned to prefill the form; admin-only fields are not.
      expect(res.body).toHaveProperty('email');
      expect(res.body).toHaveProperty('phone');
      expect(res.body).not.toHaveProperty('notes');
      expect(res.body).not.toHaveProperty('group');
      expect(res.body).not.toHaveProperty('invitationCode');
    });

    it('says when the guest must choose a meal', async () => {
      await prisma.guest.update({ where: { id: guestId }, data: { requiresMealSelection: true } });
      try {
        const res = await request(app.getHttpServer()).get(`/public/rsvp/${TEST_CODE}`).expect(200);
        expect(res.body.requiresMealSelection).toBe(true);
      } finally {
        await prisma.guest.update({ where: { id: guestId }, data: { requiresMealSelection: false } });
      }
    });

    it('returns 404 for an invalid code', () => {
      return request(app.getHttpServer())
        .get('/public/rsvp/BADCODE1')
        .expect(404);
    });
  });

  // ── POST /public/rsvp/:code ──────────────────────────────────────────────

  describe('POST /public/rsvp/:code', () => {
    it('submits an RSVP without auth', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 2, email: 'juan@example.com', plusOneName: 'Jane' })
        .expect(201);

      expect(res.body.status).toBe('ATTENDING');
      expect(res.body.attendeeCount).toBe(2);
      rsvpId = res.body.id;
    });

    it('trims the email and stores blank optional answers as empty, but still needs an email', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: ' juan@example.com ', phone: '', message: '  ', songRequest: '' })
        .expect(201);
      expect(res.body).toMatchObject({ email: 'juan@example.com', phone: null, message: null, songRequest: null });
      await request(app.getHttpServer()).post(`/public/rsvp/${TEST_CODE}`).send({ status: 'ATTENDING', attendeeCount: 1, email: '' }).expect(400);
      await request(app.getHttpServer()).post(`/public/rsvp/${TEST_CODE}`).send({ status: 'ATTENDING', attendeeCount: 1 }).expect(400);
    });

    it('updates an existing RSVP on resubmit (upsert)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'DECLINED', attendeeCount: 0, email: 'juan@example.com' })
        .expect(201);

      expect(res.body.id).toBe(rsvpId);
      expect(res.body.status).toBe('DECLINED');
    });

    it('returns 400 when attendeeCount exceeds allowedPartySize', () => {
      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 5, email: 'juan@example.com' })
        .expect(400);
    });

    it('returns 400 when MAYBE is submitted but not allowed', () => {
      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'MAYBE', attendeeCount: 1, email: 'juan@example.com' })
        .expect(400);
    });

    it('returns 400 when plusOneName provided but plus-one not allowed', () => {
      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE_NO_PLUS}`)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: 'test@example.com', plusOneName: 'Someone' })
        .expect(400);
    });

    it('returns 400 for invalid status value', () => {
      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'INVALID', attendeeCount: 1, email: 'juan@example.com' })
        .expect(400);
    });

    it('returns 404 for invalid code', () => {
      return request(app.getHttpServer())
        .post('/public/rsvp/BADCODE1')
        .send({ status: 'ATTENDING', attendeeCount: 1, email: 'juan@example.com' })
        .expect(404);
    });

    it('returns 400 when ATTENDING with attendeeCount 0', () => {
      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 0, email: 'juan@example.com' })
        .expect(400);
    });

    it('allows DECLINED with attendeeCount 0', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'DECLINED', attendeeCount: 0, email: 'juan@example.com' })
        .expect(201);
      expect(res.body.status).toBe('DECLINED');
    });
  });

  // ── POST /public/rsvp/:code — settings-dependent rules, exercised end-to-end ─

  describe('POST /public/rsvp/:code with site-wide settings toggled', () => {
    afterEach(async () => {
      // Restore the baseline settings set up in beforeAll so later tests aren't affected.
      await prisma.weddingSettings.update({
        where: { id: 'singleton' },
        data: { isPublic: true, isRsvpEnabled: true, allowMaybe: false, rsvpDeadline: null },
      });
    });

    it('returns 503 when the site is not public, for both lookup and submission', async () => {
      await prisma.weddingSettings.update({ where: { id: 'singleton' }, data: { isPublic: false } });

      await request(app.getHttpServer()).get(`/public/rsvp/${TEST_CODE}`).expect(503);
      await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: 'juan@example.com' })
        .expect(503);
    });

    it('returns 422 when RSVPs are disabled', async () => {
      await prisma.weddingSettings.update({ where: { id: 'singleton' }, data: { isRsvpEnabled: false } });

      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: 'juan@example.com' })
        .expect(422);
    });

    it('returns 422 when the RSVP deadline has passed', async () => {
      await prisma.weddingSettings.update({
        where: { id: 'singleton' },
        data: { rsvpDeadline: new Date(Date.now() - 1000) },
      });

      return request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: 'juan@example.com' })
        .expect(422);
    });

    it('allows MAYBE when allowMaybe is enabled', async () => {
      await prisma.weddingSettings.update({ where: { id: 'singleton' }, data: { allowMaybe: true } });

      const res = await request(app.getHttpServer())
        .post(`/public/rsvp/${TEST_CODE}`)
        .send({ status: 'MAYBE', attendeeCount: 1, email: 'juan@example.com' })
        .expect(201);
      expect(res.body.status).toBe('MAYBE');
    });
  });

  // ── Household: answering for plus ones from the main guest's link ────────

  describe('Household RSVP', () => {
    const CODES = { host: 'HOUSEE2E1', ella: 'HOUSEE2E2', theo: 'HOUSEE2E3', other: 'HOUSEE2E4' };
    const ids: Record<keyof typeof CODES, string> = { host: '', ella: '', theo: '', other: '' };
    const clean = async () => {
      await prisma.rsvp.deleteMany({ where: { guest: { invitationCode: { startsWith: 'HOUSEE2E' } } } });
      await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: 'HOUSEE2E' } } });
    };

    beforeAll(async () => {
      await clean();
      // Marco's plus one is Ella; Ella's plus one is Theo. Oscar is someone else's guest.
      ids.host = (await prisma.guest.create({ data: { primaryName: 'E2E Marco', invitationCode: CODES.host } })).id;
      ids.ella = (await prisma.guest.create({ data: { primaryName: 'E2E Ella', invitationCode: CODES.ella, plusOneOfId: ids.host } })).id;
      ids.theo = (await prisma.guest.create({ data: { primaryName: 'E2E Theo', invitationCode: CODES.theo, plusOneOfId: ids.ella } })).id;
      ids.other = (await prisma.guest.create({ data: { primaryName: 'E2E Oscar', invitationCode: CODES.other } })).id;
    });
    afterAll(clean);

    it("lists the guest's whole party, with only names and their own answers", async () => {
      await prisma.rsvp.create({ data: { guestId: ids.theo, status: 'DECLINED', attendeeCount: 0, email: 'theo@example.com', message: 'private' } });
      const res = await request(app.getHttpServer()).get(`/public/rsvp/${CODES.host}`).expect(200);
      expect(res.body.household).toEqual([
        { id: ids.ella, primaryName: 'E2E Ella', rsvp: null },
        { id: ids.theo, primaryName: 'E2E Theo', rsvp: { status: 'DECLINED', dietaryRestrictions: null } },
      ]);
      // A plus one's link shows only their own plus ones.
      const ella = await request(app.getHttpServer()).get(`/public/rsvp/${CODES.ella}`).expect(200);
      expect(ella.body.household.map((g: { primaryName: string }) => g.primaryName)).toEqual(['E2E Theo']);
      const oscar = await request(app.getHttpServer()).get(`/public/rsvp/${CODES.other}`).expect(200);
      expect(oscar.body.household).toEqual([]);
    });

    it('saves answers for the whole party at once, leaving out anyone not answered', async () => {
      await request(app.getHttpServer())
        .post(`/public/rsvp/${CODES.host}`)
        .send({
          status: 'ATTENDING', attendeeCount: 1, email: 'marco@example.com',
          household: [{ guestId: ids.ella, status: 'ATTENDING', dietaryRestrictions: 'Vegetarian' }],
        })
        .expect(201);
      const ella = await prisma.rsvp.findUnique({ where: { guestId: ids.ella } });
      expect(ella).toMatchObject({ status: 'ATTENDING', attendeeCount: 1, dietaryRestrictions: 'Vegetarian' });
      const theo = await prisma.rsvp.findUnique({ where: { guestId: ids.theo } });
      expect(theo).toMatchObject({ status: 'DECLINED', email: 'theo@example.com', message: 'private' }); // untouched
    });

    it("updates a plus one's earlier answer, keeping the rest of it", async () => {
      await request(app.getHttpServer())
        .post(`/public/rsvp/${CODES.host}`)
        .send({ status: 'DECLINED', attendeeCount: 0, email: 'marco@example.com', household: [{ guestId: ids.theo, status: 'ATTENDING' }] })
        .expect(201);
      const theo = await prisma.rsvp.findUnique({ where: { guestId: ids.theo } });
      expect(theo).toMatchObject({ status: 'ATTENDING', attendeeCount: 1, email: 'theo@example.com', message: 'private' });
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ status: 'DECLINED' });
    });

    it("refuses answers for someone outside the guest's party, and saves nothing", async () => {
      const before = await prisma.rsvp.findUnique({ where: { guestId: ids.host } });
      for (const guestId of [ids.other, ids.host]) {
        await request(app.getHttpServer())
          .post(`/public/rsvp/${CODES.ella}`)
          .send({ status: 'ATTENDING', attendeeCount: 1, email: 'ella@example.com', household: [{ guestId, status: 'ATTENDING' }] })
          .expect(400);
      }
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.other } })).toBeNull();
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toEqual(before);
    });

    it('gives the RSVP page the party name set in the dashboard, and clears it when blanked', async () => {
      const setPartyName = (partyName: unknown) =>
        request(app.getHttpServer()).patch(`/admin/guests/${ids.host}`).set('Authorization', token).send({ partyName }).expect(200);
      const greeting = async () => (await request(app.getHttpServer()).get(`/public/rsvp/${CODES.host}`).expect(200)).body.partyName;

      expect(await greeting()).toBeNull();
      await setPartyName('The Reyes Family');
      expect(await greeting()).toBe('The Reyes Family');
      await setPartyName('   ');
      expect(await greeting()).toBeNull();
      await request(app.getHttpServer()).patch(`/admin/guests/${ids.host}`).set('Authorization', token).send({ partyName: 'x'.repeat(121) }).expect(400);
    });

    it('refuses a bad answer', async () => {
      for (const household of [[{ guestId: ids.ella, status: 'PENDING' }], [{ guestId: 'not-a-uuid', status: 'ATTENDING' }], [{ status: 'ATTENDING' }]]) {
        await request(app.getHttpServer())
          .post(`/public/rsvp/${CODES.host}`)
          .send({ status: 'ATTENDING', attendeeCount: 1, email: 'marco@example.com', household })
          .expect(400);
      }
    });
  });

  describe('Declining without an email', () => {
    const CODES = { host: 'NOMAILE2E1', plus: 'NOMAILE2E2' };
    const ids = { host: '', plus: '' };
    const clean = async () => {
      await prisma.rsvp.deleteMany({ where: { guest: { invitationCode: { startsWith: 'NOMAILE2E' } } } });
      await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: 'NOMAILE2E' } } });
    };
    const submit = (body: object) => request(app.getHttpServer()).post(`/public/rsvp/${CODES.host}`).send(body);

    beforeEach(async () => {
      await clean();
      // A guest with no email on file, and their plus one: what the RSVP page sends when the email box is hidden.
      ids.host = (await prisma.guest.create({ data: { primaryName: 'E2E Nina', invitationCode: CODES.host } })).id;
      ids.plus = (await prisma.guest.create({ data: { primaryName: 'E2E Leo', invitationCode: CODES.plus, plusOneOfId: ids.host } })).id;
    });
    afterAll(clean);

    it('saves a decline for the guest and their plus one when neither is coming', async () => {
      await submit({ status: 'DECLINED', attendeeCount: 0, email: '', household: [{ guestId: ids.plus, status: 'DECLINED' }] }).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ status: 'DECLINED', attendeeCount: 0, email: null });
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.plus } })).toMatchObject({ status: 'DECLINED', attendeeCount: 0 });
    });

    it('saves a decline from a guest on their own with no email', async () => {
      await submit({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ status: 'DECLINED', email: null });
    });

    it('needs an email when a plus one is coming, and saves nothing without one', async () => {
      const res = await submit({ status: 'DECLINED', attendeeCount: 0, email: '', household: [{ guestId: ids.plus, status: 'ATTENDING' }] }).expect(400);
      expect((res.body as { message: string[] }).message).toEqual(['Please enter a valid email address']);
      expect(await prisma.rsvp.count({ where: { guestId: { in: [ids.host, ids.plus] } } })).toBe(0);
    });

    it('needs an email when the guest is coming', async () => {
      await submit({ status: 'ATTENDING', attendeeCount: 1, email: '' }).expect(400);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toBeNull();
    });

    it('refuses a badly typed email even when declining', async () => {
      await submit({ status: 'DECLINED', attendeeCount: 0, email: 'not-an-email' }).expect(400);
    });

    it('keeps an email already saved when the guest later declines with the box blank', async () => {
      await submit({ status: 'ATTENDING', attendeeCount: 1, email: 'nina@example.com', message: 'See you!' }).expect(201);
      await submit({ status: 'DECLINED', attendeeCount: 0, email: '  ', household: [{ guestId: ids.plus, status: 'DECLINED' }] }).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ status: 'DECLINED', email: 'nina@example.com', message: 'See you!' });
    });
  });

  // ── GET /admin/rsvps ─────────────────────────────────────────────────────

  describe('GET /admin/rsvps', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer()).get('/admin/rsvps').expect(401);
    });

    it('returns 401 with a bad token', () => {
      return request(app.getHttpServer())
        .get('/admin/rsvps')
        .set('Authorization', BAD_TOKEN)
        .expect(401);
    });

    it('returns all RSVPs with valid token', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/rsvps')
        .set('Authorization', token)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  // ── GET /admin/rsvps/:id ─────────────────────────────────────────────────

  describe('GET /admin/rsvps/:id', () => {
    it('returns the RSVP by id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/admin/rsvps/${rsvpId}`)
        .set('Authorization', token)
        .expect(200);

      expect(res.body.id).toBe(rsvpId);
      expect(res.body.guest).toBeDefined();
    });

    it('returns 404 for unknown id', () => {
      return request(app.getHttpServer())
        .get('/admin/rsvps/nonexistent-id')
        .set('Authorization', token)
        .expect(404);
    });
  });

  // ── PATCH /admin/rsvps/:id ───────────────────────────────────────────────

  describe('PATCH /admin/rsvps/:id', () => {
    it('allows admin to override RSVP status', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/admin/rsvps/${rsvpId}`)
        .set('Authorization', token)
        .send({ status: 'ATTENDING', attendeeCount: 1 })
        .expect(200);

      expect(res.body.status).toBe('ATTENDING');
    });

    it('saves the RSVP editor with blank fields, clearing them, and still checks a typed email', async () => {
      // What the guest page sends when the RSVP's email and other boxes are empty.
      const res = await request(app.getHttpServer()).patch(`/admin/rsvps/${rsvpId}`).set('Authorization', token)
        .send({ status: 'ATTENDING', attendeeCount: 1, email: '', phone: '', plusOneName: '', mealPreference: '', dietaryRestrictions: '', message: '', songRequest: '' })
        .expect(200);
      expect(res.body).toMatchObject({ email: null, phone: null, plusOneName: null, mealPreference: null, message: null });
      await request(app.getHttpServer()).patch(`/admin/rsvps/${rsvpId}`).set('Authorization', token).send({ email: 'nope' }).expect(400);
      const ok = await request(app.getHttpServer()).patch(`/admin/rsvps/${rsvpId}`).set('Authorization', token).send({ email: ' juan@example.com ' }).expect(200);
      expect(ok.body.email).toBe('juan@example.com');
    });

    it('returns 404 for unknown id', () => {
      return request(app.getHttpServer())
        .patch('/admin/rsvps/nonexistent-id')
        .set('Authorization', token)
        .send({ status: 'ATTENDING' })
        .expect(404);
    });
  });

  // ── DELETE /admin/rsvps/:id ──────────────────────────────────────────────

  describe('DELETE /admin/rsvps/:id', () => {
    it('deletes the RSVP and returns 204', () => {
      return request(app.getHttpServer())
        .delete(`/admin/rsvps/${rsvpId}`)
        .set('Authorization', token)
        .expect(204);
    });

    it('returns 404 after deletion', () => {
      return request(app.getHttpServer())
        .get(`/admin/rsvps/${rsvpId}`)
        .set('Authorization', token)
        .expect(404);
    });
  });
});
