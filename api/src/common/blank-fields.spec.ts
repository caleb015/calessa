import { ValidationPipe } from '@nestjs/common';
import { UpdateGuestDto } from '../guests/dto/update-guest.dto';
import { AdminUpdateRsvpDto } from '../rsvp/dto/admin-update-rsvp.dto';
import { SubmitRsvpDto } from '../rsvp/dto/submit-rsvp.dto';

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
