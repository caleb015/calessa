/** How a seating table is named across the dashboard: "Table 3 — Family", "Table 3", "Family" or "Unnamed Table". */
export function tableLabel(t: { tableNumber: number | null; name: string | null }) {
  if (t.tableNumber && t.name) return `Table ${t.tableNumber} — ${t.name}`;
  if (t.tableNumber) return `Table ${t.tableNumber}`;
  if (t.name) return t.name;
  return 'Unnamed Table';
}

export interface SeatSummary {
  seatLabel: string | null;
  table: { tableNumber: number | null; name: string | null };
}

/** Where a guest sits, for the guest list: "Table 3 — Family · Seat 2", or null when they have no seat yet. */
export function seatText(seat: SeatSummary | null | undefined): string | null {
  if (!seat?.table) return null;
  const label = seat.seatLabel?.trim();
  return label ? `${tableLabel(seat.table)} · ${label}` : tableLabel(seat.table);
}

export type SeatFilter = '' | 'assigned' | 'unassigned';

/** Whether a guest matches the guest list's seat filter ('' shows everyone). */
export function matchesSeatFilter(seat: SeatSummary | null | undefined, filter: SeatFilter): boolean {
  if (filter === 'assigned') return Boolean(seat?.table);
  if (filter === 'unassigned') return !seat?.table;
  return true;
}

export interface SeatRsvp {
  status: string;
  attendeeCount: number;
}

/**
 * How many seats a guest takes: the number of people their reply brings, 1 if they haven't replied
 * yet (a seat is kept for them), and 0 if they declined.
 */
export function seatsTaken(rsvp: SeatRsvp | null | undefined): number {
  if (!rsvp || rsvp.status === 'PENDING') return 1;
  if (rsvp.status === 'DECLINED') return 0;
  return Math.max(rsvp.attendeeCount, 1);
}

/** Guests who declined don't need a seat; everyone else does (coming, maybe, or not replied yet). */
export const needsSeat = (rsvp: SeatRsvp | null | undefined) => rsvp?.status !== 'DECLINED';
