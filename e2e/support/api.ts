import { API_URL } from '../config.mjs';

export const ADMIN = { email: 'couple@example.com', password: 'browser-test-password' };

/** Sets up example data the way the couple would, through the API, as a logged-in admin. */
export class AdminApi {
  private constructor(readonly token: string) {}

  /** Creates the couple's account (the database was just emptied) and logs in. */
  static async create(): Promise<AdminApi> {
    await fetch(`${API_URL}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ADMIN) });
    const res = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ADMIN) });
    const { access_token } = (await res.json()) as { access_token: string };
    if (!access_token) throw new Error('Could not log in the test admin');
    return new AdminApi(access_token);
  }

  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} failed (${res.status}): ${text}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  settings(changes: Record<string, unknown>) {
    return this.call('PATCH', '/admin/settings', changes);
  }

  guest(data: { primaryName: string } & Record<string, unknown>) {
    return this.call<{ id: string; invitationCode: string; primaryName: string }>('POST', '/admin/guests', data);
  }

  table(data: Record<string, unknown>) {
    return this.call<{ id: string }>('POST', '/admin/seating/tables', data);
  }

  seat(guestId: string, tableId: string) {
    return this.call('POST', '/admin/seating/assignments', { guestId, tableId });
  }

  event(data: { title: string } & Record<string, unknown>) {
    return this.call<{ id: string }>('POST', '/admin/events', data);
  }

  /** Replies as a guest would, through the public RSVP endpoint. */
  async rsvp(code: string, body: Record<string, unknown>) {
    const res = await fetch(`${API_URL}/public/rsvp/${code}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`RSVP for ${code} failed (${res.status}): ${await res.text()}`);
  }
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** The starting point for every test: a public site taking RSVPs, with a deadline a month away. */
export const BASE_SETTINGS = {
  coupleNameA: 'Caleb',
  coupleNameB: 'Raissa',
  weddingDate: '2027-02-12T07:00:00.000Z',
  isPublic: true,
  isRsvpEnabled: true,
  allowMaybe: false,
  enableMealPreference: true,
  enableSongRequest: true,
  rsvpDeadline: inDays(30),
};

export { inDays };
