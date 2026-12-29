import { matchesSeatFilter, seatText, tableLabel } from '@/lib/seating';

const table = (tableNumber: number | null, name: string | null) => ({ tableNumber, name });

describe('tableLabel', () => {
  it('names a table by its number and name, whichever it has', () => {
    expect(tableLabel(table(3, 'Family'))).toBe('Table 3 — Family');
    expect(tableLabel(table(3, null))).toBe('Table 3');
    expect(tableLabel(table(null, 'Sweetheart'))).toBe('Sweetheart');
    expect(tableLabel(table(null, null))).toBe('Unnamed Table');
  });
});

describe('seatText', () => {
  it('shows the table, and the seat when there is one', () => {
    expect(seatText({ seatLabel: null, table: table(3, 'Family') })).toBe('Table 3 — Family');
    expect(seatText({ seatLabel: 'Seat 2', table: table(3, null) })).toBe('Table 3 · Seat 2');
    expect(seatText({ seatLabel: '  ', table: table(null, 'Sweetheart') })).toBe('Sweetheart');
    expect(seatText({ seatLabel: null, table: table(null, null) })).toBe('Unnamed Table');
  });

  it('is empty when the guest has no seat', () => {
    expect(seatText(null)).toBeNull();
    expect(seatText(undefined)).toBeNull();
  });
});

describe('matchesSeatFilter', () => {
  const seated = { seatLabel: null, table: table(1, null) };
  it('shows everyone with no filter, or only seated or unseated guests', () => {
    expect(matchesSeatFilter(seated, '')).toBe(true);
    expect(matchesSeatFilter(null, '')).toBe(true);
    expect(matchesSeatFilter(seated, 'assigned')).toBe(true);
    expect(matchesSeatFilter(null, 'assigned')).toBe(false);
    expect(matchesSeatFilter(undefined, 'assigned')).toBe(false);
    expect(matchesSeatFilter(seated, 'unassigned')).toBe(false);
    expect(matchesSeatFilter(null, 'unassigned')).toBe(true);
  });
});
