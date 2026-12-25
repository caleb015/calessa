import { ValidationPipe } from '@nestjs/common';
import { UpdateGuestDto } from '../guests/dto/update-guest.dto';
import { AdminUpdateRsvpDto } from '../rsvp/dto/admin-update-rsvp.dto';
import { SubmitRsvpDto, someoneComing } from '../rsvp/dto/submit-rsvp.dto';

// The same pipe settings as main.ts: how the API reads what the forms send.
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const check = (metatype: new () => object, body: object) => pipe.transform(body, { type: 'body', metatype });

describe('Blank and email fields match across the RSVP page and the dashboard', () => {
  it('saves a guest profile with an empty email (and other empty boxes), clearing them', async () => {
    const form = { primaryName: ' Ana ', email: '', phone: '', group: '', notes: '', partyName: '', plusOneOfId: '', invitationCode: 'ABC', allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false };
    expect(await check(UpdateGuestDto, form)).toMatchObject({ primaryName: 'Ana', email: null, phone: null, group: null, notes: null, partyName: null, plusOneOfId: null });
  });

  it('checks a typed email, after trimming it, and refuses a blank name or code', async () => {
    expect(await check(UpdateGuestDto, { email: ' ana@example.com ' })).toMatchObject({ email: 'ana@example.com' });
    await expect(check(UpdateGuestDto, { email: 'not-an-email' })).rejects.toMatchObject({ response: { message: ['Email must be a valid email address'] } });
    await expect(check(UpdateGuestDto, { primaryName: '  ' })).rejects.toBeDefined();
    await expect(check(UpdateGuestDto, { invitationCode: '' })).rejects.toBeDefined();
  });

  it('saves the dashboard RSVP editor with empty boxes, clearing them, and checks a typed email', async () => {
    const form = { status: 'ATTENDING', attendeeCount: 1, email: '', phone: '', plusOneName: '', mealPreference: '', dietaryRestrictions: '', message: '', songRequest: '' };
    expect(await check(AdminUpdateRsvpDto, form)).toMatchObject({ email: null, phone: null, plusOneName: null, mealPreference: null, dietaryRestrictions: null, message: null, songRequest: null });
    await expect(check(AdminUpdateRsvpDto, { email: 'nope' })).rejects.toBeDefined();
  });

  it('on the RSVP page, trims the email but still needs one, and treats empty optional answers as empty', async () => {
    const out = await check(SubmitRsvpDto, { status: 'ATTENDING', attendeeCount: 1, email: ' juan@example.com ', phone: '', message: ' ', household: [{ guestId: '5f0c6b2e-8f5e-4b1e-9a51-1d2c3b4a5e6f', status: 'DECLINED', dietaryRestrictions: '' }] });
    expect(out).toMatchObject({ email: 'juan@example.com', phone: null, message: null, household: [{ dietaryRestrictions: null }] });
    await expect(check(SubmitRsvpDto, { status: 'ATTENDING', attendeeCount: 1, email: '' })).rejects.toBeDefined();
    await expect(check(SubmitRsvpDto, { status: 'ATTENDING', attendeeCount: 1 })).rejects.toBeDefined();
  });
});

describe('RSVP page: the email is only needed when someone is coming', () => {
  const PLUS_ONE = '5f0c6b2e-8f5e-4b1e-9a51-1d2c3b4a5e6f';
  const EMAIL_ERROR = { response: { message: ['Please enter a valid email address'] } };
  const declined = { status: 'DECLINED', attendeeCount: 0 };

  it('lets a guest decline without an email, whether it is blank, spaces or left out', async () => {
    for (const email of ['', '   ', undefined]) {
      const out = await check(SubmitRsvpDto, { ...declined, email });
      expect(out).toMatchObject({ status: 'DECLINED' });
      // Undefined (not null), so a blank box never wipes an email already saved on the RSVP.
      expect((out as SubmitRsvpDto).email).toBeUndefined();
    }
  });

  it('lets a guest decline for everyone in their party without an email', async () => {
    const out = await check(SubmitRsvpDto, { ...declined, email: '', household: [{ guestId: PLUS_ONE, status: 'DECLINED' }] });
    expect(out).toMatchObject({ status: 'DECLINED', household: [{ guestId: PLUS_ONE, status: 'DECLINED' }] });
  });

  it('still needs an email when the guest is coming, or says maybe', async () => {
    for (const status of ['ATTENDING', 'MAYBE']) {
      await expect(check(SubmitRsvpDto, { status, attendeeCount: 1, email: '' })).rejects.toMatchObject(EMAIL_ERROR);
      await expect(check(SubmitRsvpDto, { status, attendeeCount: 1 })).rejects.toMatchObject(EMAIL_ERROR);
    }
  });

  it('still needs an email when the guest declines but a plus one they answered for is coming', async () => {
    for (const status of ['ATTENDING', 'MAYBE']) {
      await expect(check(SubmitRsvpDto, { ...declined, email: '', household: [{ guestId: PLUS_ONE, status }] })).rejects.toMatchObject(EMAIL_ERROR);
    }
  });

  it('checks an email that is typed, even when declining, and keeps it trimmed', async () => {
    await expect(check(SubmitRsvpDto, { ...declined, email: 'not-an-email' })).rejects.toMatchObject(EMAIL_ERROR);
    expect(await check(SubmitRsvpDto, { ...declined, email: ' ana@example.com ' })).toMatchObject({ email: 'ana@example.com' });
  });

  it('refuses an email that is not text', async () => {
    await expect(check(SubmitRsvpDto, { ...declined, email: 123 })).rejects.toBeDefined();
    await expect(check(SubmitRsvpDto, { ...declined, email: null })).rejects.toBeDefined();
  });

  it('works out whether anyone is coming', () => {
    expect(someoneComing({ status: 'DECLINED' as never })).toBe(false);
    expect(someoneComing({ status: 'DECLINED' as never, household: [] })).toBe(false);
    expect(someoneComing({ status: 'DECLINED' as never, household: [{ guestId: PLUS_ONE, status: 'DECLINED' as never }] })).toBe(false);
    expect(someoneComing({ status: 'ATTENDING' as never })).toBe(true);
    expect(someoneComing({ status: 'MAYBE' as never })).toBe(true);
    expect(someoneComing({ status: 'DECLINED' as never, household: [{ guestId: PLUS_ONE, status: 'DECLINED' as never }, { guestId: PLUS_ONE, status: 'MAYBE' as never }] })).toBe(true);
    // A malformed party list doesn't crash the check (validation refuses it separately).
    expect(someoneComing({ status: 'DECLINED' as never, household: 'nope' as never })).toBe(false);
    expect(someoneComing({ status: 'DECLINED' as never, household: [null] as never })).toBe(false);
  });
});
