import { fillEmptyContactDetails } from './contact-details';

describe('fillEmptyContactDetails', () => {
  const db = { guest: { updateMany: jest.fn((args: unknown) => args) } };
  const guest = (email: string | null, phone: string | null) => ({ id: 'ana', email, phone });
  beforeEach(() => db.guest.updateMany.mockClear());

  it("fills an empty email and phone on the guest's profile, trimmed", () => {
    const writes = fillEmptyContactDetails(db as never, guest(null, null), ' ana@example.com ', ' 0917 123 4567 ');
    expect(writes).toHaveLength(2);
    expect(db.guest.updateMany).toHaveBeenCalledWith({
      where: { id: 'ana', OR: [{ email: null }, { email: '' }] }, data: { email: 'ana@example.com' },
    });
    expect(db.guest.updateMany).toHaveBeenCalledWith({
      where: { id: 'ana', OR: [{ phone: null }, { phone: '' }] }, data: { phone: '0917 123 4567' },
    });
  });

  it('treats a profile box with only spaces as empty', () => {
    expect(fillEmptyContactDetails(db as never, guest('  ', ''), 'ana@example.com', '0917')).toHaveLength(2);
  });

  it('never overwrites what is already on the profile', () => {
    expect(fillEmptyContactDetails(db as never, guest('mine@example.com', '0918'), 'other@example.com', '0917')).toEqual([]);
    expect(db.guest.updateMany).not.toHaveBeenCalled();
  });

  it('fills only the box that is empty', () => {
    fillEmptyContactDetails(db as never, guest('mine@example.com', null), 'other@example.com', '0917');
    expect(db.guest.updateMany).toHaveBeenCalledTimes(1);
    expect(db.guest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { phone: '0917' } }));
  });

  it('does nothing when the RSVP has no email or phone', () => {
    expect(fillEmptyContactDetails(db as never, guest(null, null), undefined, null)).toEqual([]);
    expect(fillEmptyContactDetails(db as never, guest(null, null), '   ', '')).toEqual([]);
  });
});
