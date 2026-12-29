import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const ADMIN_EMAIL = 'e2e+admin@example.com';
const ADMIN_PASSWORD = 'e2e-password-123';
const BAD_TOKEN = 'Bearer this.is.not.a.valid.jwt';

describe('Admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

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
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+admin' } } });

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });

    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(201);

    token = `Bearer ${res.body.access_token}`;

    // A guest with a comma in their name so CSV export is verified against
    // real, structurally-tricky data — not just headers from an empty table.
    const guest = await prisma.guest.create({
      data: { primaryName: 'Smith, Jane', invitationCode: 'ADMINE2E1', allowedPartySize: 1 },
    });
    await prisma.rsvp.create({
      data: { guestId: guest.id, status: 'ATTENDING', attendeeCount: 1, email: 'jane@example.com' },
    });
  });

  afterAll(async () => {
    await prisma.rsvp.deleteMany({ where: { guest: { invitationCode: 'ADMINE2E1' } } });
    await prisma.guest.deleteMany({ where: { invitationCode: 'ADMINE2E1' } });
    await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e+admin' } } });
    await app.close();
  });

  // ── GET /admin/summary ───────────────────────────────────────────────────

  describe('GET /admin/summary', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer()).get('/admin/summary').expect(401);
    });

    it('returns 401 with a bad token', () => {
      return request(app.getHttpServer())
        .get('/admin/summary')
        .set('Authorization', BAD_TOKEN)
        .expect(401);
    });

    it('returns summary data with valid token', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/summary')
        .set('Authorization', token)
        .expect(200);

      expect(res.body).toHaveProperty('totalGuests');
      expect(res.body).toHaveProperty('confirmed');
      expect(res.body).toHaveProperty('declined');
      expect(res.body).toHaveProperty('pending');
      expect(res.body).toHaveProperty('totalHeadcount');
      expect(res.body).toHaveProperty('mealCounts');
      expect(res.body).toHaveProperty('recentRsvps');
      expect(Array.isArray(res.body.recentRsvps)).toBe(true);
    });
  });

  // ── GET /admin/export/guests.csv ─────────────────────────────────────────

  describe('GET /admin/export/guests.csv', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer()).get('/admin/export/guests.csv').expect(401);
    });

    it('returns CSV with correct headers', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/export/guests.csv')
        .set('Authorization', token)
        .expect(200);

      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toContain('guests.csv');
      expect(res.text).toContain('Name');
      expect(res.text).toContain('Invitation Code');
      expect(res.text).toContain('RSVP Status');
      expect(res.text.split('\n')[0]).toMatch(/"Plus One Of","Party Name"$/);
    });

    it('includes real guest data, with the comma in the name kept inside a single quoted column', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/export/guests.csv')
        .set('Authorization', token)
        .expect(200);

      expect(res.text).toContain('"Smith, Jane"');
      expect(res.text).toContain('ADMINE2E1');
      expect(res.text).toContain('ATTENDING');
    });

    it("gives each guest's plus-one link and party name", async () => {
      const host = await prisma.guest.create({ data: { primaryName: 'CSV Host', invitationCode: 'ADMINE2E2', partyName: 'The Host Family' } });
      await prisma.guest.create({ data: { primaryName: 'CSV Plus', invitationCode: 'ADMINE2E3', plusOneOfId: host.id } });
      try {
        const res = await request(app.getHttpServer()).get('/admin/export/guests.csv').set('Authorization', token).expect(200);
        const line = (code: string) => res.text.split('\n').find(l => l.includes(code))!;
        expect(line('ADMINE2E2')).toMatch(/,"","The Host Family"$/);
        expect(line('ADMINE2E3')).toMatch(/,"CSV Host",""$/);
      } finally {
        await prisma.guest.deleteMany({ where: { invitationCode: { in: ['ADMINE2E2', 'ADMINE2E3'] } } });
      }
    });
  });

  // ── GET /admin/export/rsvps.csv ──────────────────────────────────────────

  describe('GET /admin/export/rsvps.csv', () => {
    it('returns 401 without a token', () => {
      return request(app.getHttpServer()).get('/admin/export/rsvps.csv').expect(401);
    });

    it('returns CSV with correct headers', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/export/rsvps.csv')
        .set('Authorization', token)
        .expect(200);

      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toContain('rsvps.csv');
      expect(res.text).toContain('Guest Name');
      expect(res.text).toContain('Status');
      expect(res.text).toContain('Meal Preference');
    });

    it("shows a guest's message that looks like a formula as plain text", async () => {
      const guest = await prisma.guest.create({ data: { primaryName: 'E2E Formula', invitationCode: 'ADMINE2EF' } });
      try {
        // Sent through the public RSVP form, as a guest would.
        await request(app.getHttpServer()).post('/public/rsvp/ADMINE2EF')
          .send({ status: 'DECLINED', attendeeCount: 0, message: '=HYPERLINK("https://evil.example","Click for photos")' }).expect(201);
        const res = await request(app.getHttpServer()).get('/admin/export/rsvps.csv').set('Authorization', token).expect(200);
        expect(res.text).toContain(`"'=HYPERLINK(""https://evil.example"",""Click for photos"")"`);
        expect(res.text).not.toMatch(/(^|,)"=/m);
      } finally {
        await prisma.guest.delete({ where: { id: guest.id } });
      }
    });

    it('includes the real RSVP linked to its guest', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/export/rsvps.csv')
        .set('Authorization', token)
        .expect(200);

      expect(res.text).toContain('"Smith, Jane"');
      expect(res.text).toContain('jane@example.com');
      expect(res.text).toContain('ATTENDING');
    });

    it("gives each RSVP's party: whose plus one they are, and their party name", async () => {
      const host = await prisma.guest.create({ data: { primaryName: 'CSV RSVP Host', invitationCode: 'ADMINE2E4', partyName: 'The Host Family' } });
      const plus = await prisma.guest.create({ data: { primaryName: 'CSV RSVP Plus', invitationCode: 'ADMINE2E5', plusOneOfId: host.id } });
      await prisma.rsvp.createMany({ data: [
        { guestId: host.id, status: 'ATTENDING', attendeeCount: 1 },
        { guestId: plus.id, status: 'DECLINED', attendeeCount: 0 },
      ] });
      try {
        const res = await request(app.getHttpServer()).get('/admin/export/rsvps.csv').set('Authorization', token).expect(200);
        expect(res.text.split('\n')[0]).toMatch(/"Plus One Of","Party Name"$/);
        const line = (name: string) => res.text.split('\n').find(l => l.startsWith(`"${name}"`))!;
        expect(line('CSV RSVP Host')).toMatch(/,"","The Host Family"$/);
        expect(line('CSV RSVP Plus')).toMatch(/,"CSV RSVP Host",""$/);
      } finally {
        await prisma.guest.deleteMany({ where: { invitationCode: { in: ['ADMINE2E4', 'ADMINE2E5'] } } });
      }
    });
  });
});
