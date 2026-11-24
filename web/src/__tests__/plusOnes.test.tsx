import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuestsPage from '@/app/dashboard/guests/page';
import GuestDetailPage from '@/app/dashboard/guests/[id]/page';
import { adminApi } from '@/lib/adminApi';
import { plusOneChoices, plusOneOfChoices, withPlusOnesNested } from '@/lib/plusOnes';

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'host' }), useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    adminApi: new Proxy(fns, {
      get: (t, k: string) => (k === 'exportGuestsCsv' ? () => '/admin/export/guests.csv' : (t[k] ??= jest.fn().mockResolvedValue({}))),
    }),
  };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

const g = (id: string, primaryName: string, plusOneOfId: string | null = null, more: object = {}) => ({
  id, primaryName, plusOneOfId, group: null, email: null, allowedPartySize: 1, plusOneAllowed: false,
  requiresMealSelection: false, invitationCode: id.toUpperCase(), rsvp: null, ...more,
});

describe('Choosing plus ones', () => {
  // Ana's plus ones are Ben and Cara; Cara's plus one is Dan. Eve is on her own.
  const list = [g('ana', 'Ana'), g('ben', 'Ben', 'ana'), g('cara', 'Cara', 'ana'), g('dan', 'Dan', 'cara'), g('eve', 'Eve')];
  const names = (gs: { primaryName: string }[]) => gs.map(x => x.primaryName);

  it('lets a guest be the plus one of anyone except themselves or their own plus ones (no loops)', () => {
    expect(names(plusOneOfChoices(list, 'ana'))).toEqual(['Eve']);
    expect(names(plusOneOfChoices(list, 'cara'))).toEqual(['Ana', 'Ben', 'Eve']);
    expect(names(plusOneOfChoices(list, 'eve'))).toEqual(['Ana', 'Ben', 'Cara', 'Dan']);
    expect(names(plusOneOfChoices(list, ''))).toEqual(['Ana', 'Ben', 'Cara', 'Dan', 'Eve']); // a new guest
  });

  it('offers as new plus ones everyone except the guest, their current plus ones, and whoever they are a plus one of', () => {
    expect(names(plusOneChoices(list, 'ana'))).toEqual(['Dan', 'Eve']);
    expect(names(plusOneChoices(list, 'dan'))).toEqual(['Ben', 'Eve']); // not Cara or Ana, above Dan
  });

  it('lists each guest\'s plus ones right after them', () => {
    const rows = withPlusOnesNested([g('dan', 'Dan', 'cara'), g('eve', 'Eve'), g('cara', 'Cara', 'ana'), g('ana', 'Ana'), g('ben', 'Ben', 'ana')]);
    expect(rows.map(r => `${r.nested ? '  ' : ''}${r.guest.primaryName}`)).toEqual(['Eve', 'Ana', '  Ben', '  Cara', '  Dan']);
  });

  it('keeps a plus one in place when their guest is filtered out, and never drops anyone', () => {
    expect(withPlusOnesNested([g('ben', 'Ben', 'ana'), g('eve', 'Eve')]).map(r => [r.guest.primaryName, r.nested]))
      .toEqual([['Ben', false], ['Eve', false]]);
    const loop = [g('x', 'X', 'y'), g('y', 'Y', 'x')]; // bad data: still shown
    expect(withPlusOnesNested(loop)).toHaveLength(2);
  });
});

describe('Guest list', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    admin.getSettings.mockResolvedValue({ allowMaybe: false });
    admin.getGuests.mockResolvedValue([
      g('ben', 'Ben', 'ana', { plusOneOf: { id: 'ana', primaryName: 'Ana' } }),
      g('eve', 'Eve'),
      g('ana', 'Ana', null, { plusOnes: [{ id: 'ben', primaryName: 'Ben' }, { id: 'cara', primaryName: 'Cara' }] }),
      g('cara', 'Cara', 'ana', { plusOneOf: { id: 'ana', primaryName: 'Ana' } }),
    ]);
  });

  it('shows plus ones under their guest, as one block', async () => {
    render(<GuestsPage />);
    await screen.findByText('Eve');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map(r => within(r).getAllByRole('link')[0].textContent)).toEqual(['Eve', 'Ana', 'Ben', 'Cara']);
    expect(rows[2]).toHaveAttribute('data-plus-one');
    expect(within(rows[1]).getByText('+2 plus ones')).toBeInTheDocument();
    expect(rows[0]).not.toHaveAttribute('data-plus-one');
    // No dividing line inside the block (Ana, Ben, Cara), and no repeated "Plus one of Ana" under her.
    expect(rows.map(r => r.className.includes('border-b'))).toEqual([true, false, false, true]);
    expect(within(rows[2]).queryByText('Plus one of Ana')).not.toBeInTheDocument();
  });

  it('says whose plus one a guest is when that guest is filtered out', async () => {
    render(<GuestsPage />);
    await screen.findByText('Eve');
    await userEvent.type(screen.getByPlaceholderText('Search name, party or code…'), 'Ben');
    expect(await screen.findByText('Plus one of Ana')).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).not.toHaveAttribute('data-plus-one');
  });

  it('says the plus ones stay when their guest is deleted', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<GuestsPage />);
    await screen.findByText('Eve');
    const ana = screen.getAllByRole('row').find(r => within(r).queryByText('+2 plus ones'))!;
    fireEvent.click(within(ana).getAllByRole('button').at(-1)!);
    expect(confirm).toHaveBeenCalledWith('Delete guest "Ana"? Their 2 plus ones stay on the guest list.');
    confirm.mockRestore();
  });

  it('can add a new guest as someone\'s plus one', async () => {
    admin.createGuest.mockResolvedValue({});
    render(<GuestsPage />);
    await screen.findByText('Eve');
    await userEvent.click(screen.getByRole('button', { name: /Add Guest/ }));
    await userEvent.type(screen.getByPlaceholderText('Full name *'), 'Finn');
    await userEvent.click(screen.getByRole('button', { name: 'Plus one of: nobody' }));
    await userEvent.click(screen.getByText('Eve', { selector: 'li span' }));
    fireEvent.submit(screen.getByPlaceholderText('Full name *').closest('form')!);
    await waitFor(() => expect(admin.createGuest).toHaveBeenCalledWith(expect.objectContaining({ primaryName: 'Finn', plusOneOfId: 'eve' })));
  });
});

describe('Guest page', () => {
  const everyone = [g('host', 'Ana'), g('ben', 'Ben', 'host'), g('eve', 'Eve'), g('gus', 'Gus')];
  const anaPage = (over: object = {}) => ({
    ...g('host', 'Ana', null, { group: 'Family' }), notes: null, phone: null, seatingAssignment: null, plusOneOf: null,
    plusOnes: [{ id: 'ben', primaryName: 'Ben', rsvp: { status: 'ATTENDING' } }], ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    admin.getGuest.mockResolvedValue(anaPage());
    admin.getSeatingTables.mockResolvedValue([]);
    admin.getSettings.mockResolvedValue({ allowMaybe: false });
    admin.getGuests.mockResolvedValue(everyone);
    admin.updateGuest.mockResolvedValue({});
    admin.createGuest.mockResolvedValue({});
  });
  const card = async () => {
    render(<GuestDetailPage />);
    return (await screen.findByRole('heading', { name: 'Plus ones' })).parentElement!;
  };

  it('lists the guest\'s plus ones, with their RSVP and a link to each', async () => {
    const plusOnes = within(await card()).getByRole('list', { name: 'Plus ones' });
    expect(within(plusOnes).getByRole('link', { name: 'Ben' })).toHaveAttribute('href', '/dashboard/guests/ben');
    expect(within(plusOnes).getByText('ATTENDING')).toBeInTheDocument();
  });

  it('unlinks a plus one', async () => {
    await userEvent.click(within(await card()).getByRole('button', { name: 'Unlink' }));
    expect(admin.updateGuest).toHaveBeenCalledWith('ben', { plusOneOfId: null });
  });

  it('links someone already on the guest list, offering only guests who can be', async () => {
    const c = await card();
    await userEvent.click(within(c).getByRole('button', { name: /Choose a guest/ }));
    const offered = within(c).getAllByRole('listitem').map(li => li.querySelector('span')!.textContent);
    expect(offered).toEqual(expect.arrayContaining(['Eve', 'Gus']));
    expect(offered).not.toContain('Ana'); // not themselves
    await userEvent.click(within(c).getByText('Gus', { selector: 'li span' }));
    expect(admin.updateGuest).toHaveBeenCalledWith('gus', { plusOneOfId: 'host' });
  });

  it('adds someone new as a plus one, in the same group', async () => {
    const c = await card();
    await userEvent.type(within(c).getByLabelText('Or add someone new'), 'Hana');
    await userEvent.click(within(c).getByRole('button', { name: 'Add' }));
    expect(admin.createGuest).toHaveBeenCalledWith({ primaryName: 'Hana', plusOneOfId: 'host', group: 'Family' });
  });

  it('shows who a guest is a plus one of, and can change it from the profile', async () => {
    admin.getGuest.mockResolvedValue(anaPage({ plusOneOfId: 'eve', plusOneOf: { id: 'eve', primaryName: 'Eve' }, plusOnes: [] }));
    render(<GuestDetailPage />);
    const link = await screen.findByRole('link', { name: 'Eve' });
    expect(link).toHaveAttribute('href', '/dashboard/guests/eve');
    expect(link.parentElement).toHaveTextContent('Plus one of Eve');

    await userEvent.click(screen.getByRole('button', { name: 'Eve' })); // the "Plus one of" picker
    await userEvent.click(screen.getByText('Nobody (not a plus one)', { selector: 'li span' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    expect(admin.updateGuest).toHaveBeenCalledWith('host', expect.objectContaining({ plusOneOfId: '' }));
  });

  it('shows why a change was refused', async () => {
    admin.updateGuest.mockRejectedValue(new Error('That guest is already this guest\'s plus one, so this would make a loop'));
    await userEvent.click(within(await card()).getByRole('button', { name: 'Unlink' }));
    expect(await screen.findByText(/would make a loop/)).toBeInTheDocument();
  });
});
