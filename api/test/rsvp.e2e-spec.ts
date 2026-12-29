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
        { id: ids.ella, primaryName: 'E2E Ella', rsvp: null, addedByYou: false },
        { id: ids.theo, primaryName: 'E2E Theo', rsvp: { status: 'DECLINED', dietaryRestrictions: null }, addedByYou: false },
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

  describe('Plus-one names become guests', () => {
    const PREFIX = 'PLUSNAME';
    const ids = { host: '', other: '', ella: '' };
    const clean = async () => {
      await prisma.guest.deleteMany({ where: { plusOneOf: { invitationCode: { startsWith: PREFIX } } } });
      await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: PREFIX } } });
    };
    const submit = (code: string, body: object) => request(app.getHttpServer()).post(`/public/rsvp/${code}`).send(body);
    const plusOnesOf = (id: string) =>
      prisma.guest.findMany({ where: { plusOneOfId: id }, include: { rsvp: true }, orderBy: { primaryName: 'asc' } });

    beforeEach(async () => {
      await clean();
      ids.host = (await prisma.guest.create({ data: { primaryName: 'E2E Nico', invitationCode: `${PREFIX}1`, plusOneAllowed: true, group: 'Friends' } })).id;
      ids.other = (await prisma.guest.create({ data: { primaryName: 'E2E Olive', invitationCode: `${PREFIX}2`, plusOneAllowed: false } })).id;
      ids.ella = (await prisma.guest.create({ data: { primaryName: 'E2E Ella Plus', invitationCode: `${PREFIX}3`, plusOneOfId: ids.other } })).id;
    });
    afterAll(clean);

    it('adds the plus one to the guest list, linked to the guest, in their group, with their own code and an Attending answer', async () => {
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: ' Ben   Lim ' }).expect(201);
      const [ben, ...rest] = await plusOnesOf(ids.host);
      expect(rest).toHaveLength(0);
      expect(ben).toMatchObject({ primaryName: 'Ben Lim', group: 'Friends', rsvp: { status: 'ATTENDING', attendeeCount: 1 } });
      expect(ben.invitationCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      // The name stays on the guest's own RSVP too (RSVPs page, CSV).
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ plusOneName: 'Ben   Lim' });

      // They show up everywhere guests do: the guest list, and the guest's RSVP page.
      const list = await request(app.getHttpServer()).get('/admin/guests').set('Authorization', token).expect(200);
      expect((list.body as { id: string; plusOneOf: { id: string } | null }[]).find(g => g.id === ben.id)?.plusOneOf?.id).toBe(ids.host);
      const page = await request(app.getHttpServer()).get(`/public/rsvp/${PREFIX}1`).expect(200);
      expect((page.body as { household: { primaryName: string }[] }).household.map(m => m.primaryName)).toEqual(['Ben Lim']);
      // And their own link works.
      await request(app.getHttpServer()).get(`/public/rsvp/${ben.invitationCode}`).expect(200);
    });

    it('allows one plus one from the form: a different name later is refused, and nothing is saved', async () => {
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lin' }).expect(201);
      const res = await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim', message: 'Changed' }).expect(400);
      expect((res.body as { message: string }).message).toBe("You've already added a plus one. To change who you're bringing, please contact us.");
      expect((await plusOnesOf(ids.host)).map(g => g.primaryName)).toEqual(['Ben Lin']);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toMatchObject({ plusOneName: 'Ben Lin', message: null });
      // Without a new name, their answer saves as usual.
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', message: 'Changed' }).expect(201);
    });

    it('still lets the couple add more plus ones from the dashboard', async () => {
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim' }).expect(201);
      await request(app.getHttpServer()).post('/admin/guests').set('Authorization', token).send({ primaryName: 'Cy Go', plusOneOfId: ids.host }).expect(201);
      expect((await plusOnesOf(ids.host)).map(g => g.primaryName)).toEqual(['Ben Lim', 'Cy Go']);
    });

    it('never adds them twice when the guest submits again, whatever the case or spacing', async () => {
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim' }).expect(201);
      await submit(`${PREFIX}1`, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'ben  lim' }).expect(201);
      expect(await plusOnesOf(ids.host)).toHaveLength(1);
    });

    it("gives them a Maybe when the guest says Maybe", async () => {
      await prisma.weddingSettings.update({ where: { id: 'singleton' }, data: { allowMaybe: true } });
      try {
        await submit(`${PREFIX}1`, { status: 'MAYBE', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim' }).expect(201);
        expect((await plusOnesOf(ids.host))[0].rsvp).toMatchObject({ status: 'MAYBE' });
      } finally {
        await prisma.weddingSettings.update({ where: { id: 'singleton' }, data: { allowMaybe: false } });
      }
    });

    it('adds nobody when the guest declines', async () => {
      await submit(`${PREFIX}1`, { status: 'DECLINED', attendeeCount: 0, plusOneName: 'Ben Lim' }).expect(201);
      expect(await plusOnesOf(ids.host)).toHaveLength(0);
    });

    it('refuses a plus-one name when plus ones are not allowed, and adds nobody', async () => {
      await submit(`${PREFIX}2`, { status: 'ATTENDING', attendeeCount: 1, email: 'olive@example.com', plusOneName: 'Someone' }).expect(400);
      expect((await plusOnesOf(ids.other)).map(g => g.primaryName)).toEqual(['E2E Ella Plus']);
    });

    it('reuses someone already on the invitation with that name, leaving their answer alone', async () => {
      await prisma.guest.update({ where: { id: ids.other }, data: { plusOneAllowed: true } });
      await prisma.rsvp.create({ data: { guestId: ids.ella, status: 'DECLINED', attendeeCount: 0 } });
      await submit(`${PREFIX}2`, { status: 'ATTENDING', attendeeCount: 1, email: 'olive@example.com', plusOneName: 'e2e ella plus' }).expect(201);
      const plusOnes = await plusOnesOf(ids.other);
      expect(plusOnes).toHaveLength(1);
      expect(plusOnes[0].rsvp).toMatchObject({ status: 'DECLINED' });
    });

    it('saves answers for the rest of the party in the same go', async () => {
      await prisma.guest.update({ where: { id: ids.other }, data: { plusOneAllowed: true } });
      await submit(`${PREFIX}2`, {
        status: 'ATTENDING', attendeeCount: 1, email: 'olive@example.com', plusOneName: 'Max Go',
        household: [{ guestId: ids.ella, status: 'ATTENDING', dietaryRestrictions: 'Vegan' }],
      }).expect(201);
      const plusOnes = await plusOnesOf(ids.other);
      expect(plusOnes.map(g => [g.primaryName, g.rsvp?.status])).toEqual([['E2E Ella Plus', 'ATTENDING'], ['Max Go', 'ATTENDING']]);
      expect(plusOnes[0].rsvp?.dietaryRestrictions).toBe('Vegan');
    });

    it('adds nobody, and saves nothing, when another part of the answer is refused', async () => {
      await submit(`${PREFIX}1`, {
        status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim',
        household: [{ guestId: ids.ella, status: 'ATTENDING' }], // Ella isn't on Nico's invitation
      }).expect(400);
      expect(await plusOnesOf(ids.host)).toHaveLength(0);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.host } })).toBeNull();
    });
  });

  describe('Guests added on an RSVP follow the guest who added them', () => {
    const PREFIX = 'FOLLOWE2E';
    const ids = { nico: '', ben: '', kim: '' };
    const clean = async () => {
      await prisma.guest.deleteMany({ where: { plusOneOf: { invitationCode: { startsWith: PREFIX } } } });
      await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: PREFIX } } });
    };
    const submit = (body: object) => request(app.getHttpServer()).post(`/public/rsvp/${PREFIX}1`).send(body);
    const statusOf = async (guestId: string) => (await prisma.rsvp.findUnique({ where: { guestId } }))?.status;
    const accept = { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com' };

    beforeEach(async () => {
      await clean();
      // Nico adds Ben on his RSVP. Kim is also Nico's plus one, but was added from the dashboard.
      ids.nico = (await prisma.guest.create({ data: { primaryName: 'E2E Nico', invitationCode: `${PREFIX}1`, plusOneAllowed: true } })).id;
      ids.kim = (await prisma.guest.create({ data: { primaryName: 'E2E Kim', invitationCode: `${PREFIX}2`, plusOneOfId: ids.nico } })).id;
      await prisma.rsvp.create({ data: { guestId: ids.kim, status: 'ATTENDING', attendeeCount: 1 } });
      await submit({ ...accept, plusOneName: 'E2E Ben' }).expect(201);
      ids.ben = (await prisma.guest.findFirstOrThrow({ where: { plusOneOfId: ids.nico, primaryName: 'E2E Ben' } })).id;
    });
    afterAll(clean);

    it('records who added them, shows it on their page, and tells the RSVP page', async () => {
      expect(await prisma.guest.findUnique({ where: { id: ids.ben } })).toMatchObject({ addedById: ids.nico });
      expect(await prisma.guest.findUnique({ where: { id: ids.kim } })).toMatchObject({ addedById: null });
      const detail = await request(app.getHttpServer()).get(`/admin/guests/${ids.ben}`).set('Authorization', token).expect(200);
      expect((detail.body as { addedBy: unknown }).addedBy).toEqual({ id: ids.nico, primaryName: 'E2E Nico' });
      const page = await request(app.getHttpServer()).get(`/public/rsvp/${PREFIX}1`).expect(200);
      const household = (page.body as { household: { primaryName: string; addedByYou: boolean }[] }).household;
      expect(household.map(m => [m.primaryName, m.addedByYou])).toEqual([['E2E Ben', true], ['E2E Kim', false]]);
      expect(JSON.stringify(page.body)).not.toContain('addedById');
    });

    it('declines them when the guest declines, even if the same answer says they are coming', async () => {
      await submit({ status: 'DECLINED', attendeeCount: 0, email: 'nico@example.com', household: [{ guestId: ids.ben, status: 'ATTENDING' }] }).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.ben } })).toMatchObject({ status: 'DECLINED', attendeeCount: 0 });
      // Someone added from the dashboard keeps their own answer.
      expect(await statusOf(ids.kim)).toBe('ATTENDING');
    });

    it('brings them back when the guest accepts again, unless the guest answers for them', async () => {
      await submit({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      await submit(accept).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.ben } })).toMatchObject({ status: 'ATTENDING', attendeeCount: 1 });

      await submit({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      await submit({ ...accept, household: [{ guestId: ids.ben, status: 'DECLINED' }] }).expect(201);
      expect(await statusOf(ids.ben)).toBe('DECLINED');
    });

    it('leaves their own answer alone while the guest keeps coming', async () => {
      await request(app.getHttpServer()).post(`/public/rsvp/${(await prisma.guest.findUniqueOrThrow({ where: { id: ids.ben } })).invitationCode}`)
        .send({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      await submit({ ...accept, message: 'See you!' }).expect(201);
      expect(await statusOf(ids.ben)).toBe('DECLINED');
    });

    it('follows a change made from the dashboard too, and says who changed', async () => {
      const nicoRsvp = await prisma.rsvp.findUniqueOrThrow({ where: { guestId: ids.nico } });
      const patch = (body: object) => request(app.getHttpServer()).patch(`/admin/rsvps/${nicoRsvp.id}`).set('Authorization', token).send(body).expect(200);

      const declined = await patch({ status: 'DECLINED' });
      expect((declined.body as { status: string; alsoUpdated: unknown }).alsoUpdated).toEqual([{ id: ids.ben, primaryName: 'E2E Ben', status: 'DECLINED' }]);
      expect(await statusOf(ids.ben)).toBe('DECLINED');
      expect(await statusOf(ids.kim)).toBe('ATTENDING');

      const back = await patch({ status: 'ATTENDING' });
      expect((back.body as { alsoUpdated: unknown }).alsoUpdated).toEqual([{ id: ids.ben, primaryName: 'E2E Ben', status: 'ATTENDING' }]);

      const other = await patch({ mealPreference: 'Fish' });
      expect((other.body as { alsoUpdated: unknown; mealPreference: string }).alsoUpdated).toEqual([]);
    });

    it('stops following, and frees the plus-one box, when the couple unlinks them', async () => {
      const save = (body: object) => request(app.getHttpServer()).patch(`/admin/guests/${ids.ben}`).set('Authorization', token).send(body).expect(200);
      // Saving Ben's profile as it is keeps him following.
      await save({ plusOneOfId: ids.nico, notes: 'Vegetarian' });
      expect(await prisma.guest.findUnique({ where: { id: ids.ben } })).toMatchObject({ addedById: ids.nico });

      await save({ plusOneOfId: '' }); // "Nobody" on his profile
      expect(await prisma.guest.findUnique({ where: { id: ids.ben } })).toMatchObject({ plusOneOfId: null, addedById: null });
      await submit({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      expect(await statusOf(ids.ben)).toBe('ATTENDING');
      // Nico can name a plus one again.
      await submit({ ...accept, plusOneName: 'E2E Cy' }).expect(201);
      expect(await prisma.guest.count({ where: { addedById: ids.nico } })).toBe(1);
    });

    it('keeps the added guest, no longer linked, if the guest who added them is deleted', async () => {
      await request(app.getHttpServer()).delete(`/admin/guests/${ids.nico}`).set('Authorization', token).expect(204);
      expect(await prisma.guest.findUnique({ where: { id: ids.ben } })).toMatchObject({ addedById: null, plusOneOfId: null });
      expect(await statusOf(ids.ben)).toBe('ATTENDING');
    });
  });

  describe('Invitation codes in any case', () => {
    const ids = { upper: '', lower: '' };
    const clean = () => prisma.guest.deleteMany({ where: { invitationCode: { in: ['CASEE2E1', 'casee2e2', 'CASEE2E2'] } } });
    beforeAll(async () => {
      await clean();
      ids.upper = (await prisma.guest.create({ data: { primaryName: 'E2E Upper', invitationCode: 'CASEE2E1' } })).id;
      // A custom code typed in lower case on the dashboard, next to one that differs only in case.
      ids.lower = (await prisma.guest.create({ data: { primaryName: 'E2E Lower', invitationCode: 'casee2e2' } })).id;
      await prisma.guest.create({ data: { primaryName: 'E2E Upper Twin', invitationCode: 'CASEE2E2' } });
    });
    afterAll(clean);
    const nameFor = async (code: string) =>
      ((await request(app.getHttpServer()).get(`/public/rsvp/${encodeURIComponent(code)}`).expect(200)).body as { primaryName: string }).primaryName;

    it('finds the invitation from a link typed in lower or mixed case, or with spaces around it', async () => {
      expect(await nameFor('casee2e1')).toBe('E2E Upper');
      expect(await nameFor('CaSeE2e1')).toBe('E2E Upper');
      expect(await nameFor(' CASEE2E1 ')).toBe('E2E Upper');
    });

    it('prefers an exact match when two codes differ only in case', async () => {
      expect(await nameFor('casee2e2')).toBe('E2E Lower');
      expect(await nameFor('CASEE2E2')).toBe('E2E Upper Twin');
    });

    it('saves an RSVP sent with the code in lower case, for the right guest', async () => {
      await request(app.getHttpServer()).post('/public/rsvp/casee2e1').send({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      expect(await prisma.rsvp.findUnique({ where: { guestId: ids.upper } })).toMatchObject({ status: 'DECLINED' });
    });

    it('still says not found for a code nobody has', async () => {
      await request(app.getHttpServer()).get('/public/rsvp/nosuchcode').expect(404);
      await request(app.getHttpServer()).post('/public/rsvp/nosuchcode').send({ status: 'DECLINED', attendeeCount: 0 }).expect(404);
    });
  });

  describe('Contact details given on an RSVP', () => {
    const clean = () => prisma.guest.deleteMany({ where: { invitationCode: { startsWith: 'CONTACTE2E' } } });
    beforeEach(clean);
    afterAll(clean);
    const guest = (n: number, data: object = {}) => prisma.guest.create({ data: { primaryName: `E2E Contact ${n}`, invitationCode: `CONTACTE2E${n}`, ...data } });
    const reply = (n: number, body: object) =>
      request(app.getHttpServer()).post(`/public/rsvp/CONTACTE2E${n}`).send({ status: 'ATTENDING', attendeeCount: 1, ...body }).expect(201);

    it("fill an empty email and phone on the guest's profile, so invitations can be sent", async () => {
      const g = await guest(1);
      await reply(1, { email: ' new@example.com ', phone: '0917 000 0000' });
      expect(await prisma.guest.findUnique({ where: { id: g.id } })).toMatchObject({ email: 'new@example.com', phone: '0917 000 0000' });
    });

    it('never overwrite what the couple entered', async () => {
      const g = await guest(2, { email: 'mine@example.com', phone: '0918 111 1111' });
      await reply(2, { email: 'other@example.com', phone: '0917 000 0000' });
      expect(await prisma.guest.findUnique({ where: { id: g.id } })).toMatchObject({ email: 'mine@example.com', phone: '0918 111 1111' });
      // The RSVP keeps what the guest typed.
      expect(await prisma.rsvp.findUnique({ where: { guestId: g.id } })).toMatchObject({ email: 'other@example.com', phone: '0917 000 0000' });
    });

    it('fill only the empty one, and leave the profile alone when nothing is given', async () => {
      const g = await guest(3, { email: 'mine@example.com' });
      await reply(3, { email: 'other@example.com', phone: '0917 000 0000' });
      expect(await prisma.guest.findUnique({ where: { id: g.id } })).toMatchObject({ email: 'mine@example.com', phone: '0917 000 0000' });
      const h = await guest(4);
      await request(app.getHttpServer()).post('/public/rsvp/CONTACTE2E4').send({ status: 'DECLINED', attendeeCount: 0 }).expect(201);
      expect(await prisma.guest.findUnique({ where: { id: h.id } })).toMatchObject({ email: null, phone: null });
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
