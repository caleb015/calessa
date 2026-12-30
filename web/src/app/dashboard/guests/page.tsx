'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { adminApi } from '@/lib/adminApi';
import { parseGuestRows, withoutBlanks } from '@/lib/guestImport';
import { RxCopy, RxPencil1, RxTrash, RxPlus, RxMagnifyingGlass, RxEnvelopeClosed } from 'react-icons/rx';
import SearchableSelect from '@/components/dashboard/SearchableSelect';
import DownloadButton from '@/components/dashboard/DownloadButton';
import { partyNamesOf, plusOneOfChoices, withPlusOnesNested } from '@/lib/plusOnes';
import { matchesSeatFilter, seatText, type SeatFilter, type SeatSummary } from '@/lib/seating';

interface BulkResult {
  created: number;
  skipped: number;
  errors: { row: number; name: string; reason: string }[];
}

interface Guest {
  id: string;
  primaryName: string;
  email: string | null;
  group: string | null;
  allowedPartySize: number;
  plusOneAllowed: boolean;
  requiresMealSelection: boolean;
  invitationCode: string;
  rsvp: { status: string } | null;
  plusOneOfId?: string | null;
  partyName?: string | null;
  plusOneOf?: { id: string; primaryName: string } | null;
  plusOnes?: { id: string; primaryName: string }[];
  seatingAssignment?: SeatSummary | null;
}

const RSVP_STATUS_COLORS: Record<string, string> = {
  ATTENDING: 'bg-green-100 text-green-700',
  DECLINED: 'bg-red-100 text-red-700',
  MAYBE: 'bg-yellow-100 text-yellow-700',
  PENDING: 'bg-gray-100 text-gray-500',
};


export default function GuestsPage() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [allowMaybe, setAllowMaybe] = useState(true);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSeat, setFilterSeat] = useState<SeatFilter>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<Guest>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ primaryName: '', email: '', group: '', allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false, plusOneOfId: '', partyName: '' });
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkResult | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const load = useCallback(() => {
    adminApi.getGuests()
      .then(data => { setGuests(data as Guest[]); setLoading(false); })
      .catch(() => setLoading(false));
    adminApi.getSettings()
      .then(data => setAllowMaybe(Boolean((data as { allowMaybe?: boolean }).allowMaybe)))
      .catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  const groups = Array.from(new Set(guests.map(g => g.group).filter(Boolean))) as string[];

  const filtered = guests.filter(g => {
    const q = search.toLowerCase();
    const matchSearch = !search || [g.primaryName, g.invitationCode, ...partyNamesOf(guests, g.id)].some(v => v.toLowerCase().includes(q));
    const matchGroup = !filterGroup || g.group === filterGroup;
    const matchStatus = !filterStatus || (g.rsvp?.status ?? 'PENDING') === filterStatus;
    const matchSeat = matchesSeatFilter(g.seatingAssignment, filterSeat);
    return matchSearch && matchGroup && matchStatus && matchSeat;
  });

  const handleSendInvitation = async (id: string, email: string | null) => {
    if (!email) { alert('This guest has no email address.'); return; }
    if (!confirm(`Send invitation email to ${email}?`)) return;
    setSending(id);
    try {
      await adminApi.sendGuestInvitation(id);
      setSentTo(id);
      setTimeout(() => setSentTo(null), 3000);
    } catch (err: unknown) {
      alert((err as Error).message ?? 'Failed to send email.');
    } finally {
      setSending(null);
    }
  };

  const copyRsvpLink = (code: string) => {
    const link = `${window.location.origin}/rsvp/${code}`;
    navigator.clipboard.writeText(link);
    setCopied(code);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleDelete = async (id: string, name: string, plusOnes = 0) => {
    const kept = plusOnes ? ` Their ${plusOnes === 1 ? 'plus one stays' : `${plusOnes} plus ones stay`} on the guest list.` : '';
    if (!confirm(`Delete guest "${name}"?${kept}`)) return;
    await adminApi.deleteGuest(id);
    load();
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    setSaving(true);
    await adminApi.updateGuest(editingId, editForm);
    setSaving(false);
    setEditingId(null);
    load();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setAddError(null);
    try {
      await adminApi.createGuest(withoutBlanks(addForm));
      setShowAdd(false);
      setAddForm({ primaryName: '', email: '', group: '', allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false, plusOneOfId: '', partyName: '' });
      load();
    } catch (err) {
      setAddError((err as Error).message || 'Could not add the guest.');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async () => {
    setSaving(true);
    setBulkError(null);
    setBulkResult(null);
    try {
      const result = await adminApi.bulkCreateGuests({ guests: parseGuestRows(bulkText) }) as BulkResult;
      setBulkResult(result);
      // Keep only the rows that failed so they can be fixed and re-imported.
      const failed = new Set(result.errors.map(e => e.row));
      setBulkText(bulkText.split(/\r?\n/).filter(l => l.trim()).filter((_, i) => failed.has(i + 1)).join('\n'));
      load();
    } catch (err) {
      setBulkError((err as Error).message || 'Import failed.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'border border-gray-200 rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-gray-900';

  if (loading) return <div className="p-4 md:p-8 text-gray-400 text-sm">Loading...</div>;

  return (
    <div className="p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Guests</h1>
        <div className="flex gap-2">
          <button onClick={() => setShowBulk(!showBulk)} className="border border-gray-300 text-gray-700 px-4 py-2 rounded-md text-sm hover:bg-gray-100 hover:border-gray-400 active:bg-gray-200 active:scale-95 transition-all cursor-pointer select-none">
            Bulk Import
          </button>
          <button onClick={() => setShowAdd(!showAdd)} className="bg-gray-900 text-white px-4 py-2 rounded-md text-sm hover:bg-gray-700 active:bg-gray-600 active:scale-95 transition-all cursor-pointer select-none flex items-center gap-2">
            <RxPlus size={14} /> Add Guest
          </button>
        </div>
      </div>

      {/* Bulk import */}
      {showBulk && (
        <div className="bg-white border border-gray-200 rounded-lg p-5 mb-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-2">Bulk Import</h2>
          <p className="text-xs text-gray-500 mb-3">
            One guest per line: <code className="bg-gray-100 px-1 rounded">Name, Email, Group, Phone, Plus one of, Party name</code>. Only the name is required.
            Paste straight from a spreadsheet (columns in that order), or type the values separated by commas.
          </p>
          <p className="text-xs text-gray-500 mb-3">
            <strong className="font-medium text-gray-600">Plus one of</strong> is the name of the guest they&apos;re coming with, someone already
            on the list or elsewhere in this import, in any order. <strong className="font-medium text-gray-600">Party name</strong> is how
            their RSVP page says hello (e.g. The Reyes Family); leave it blank to list everyone&apos;s names. Leave a column empty to skip it.
          </p>
          <textarea
            aria-label="Guest rows"
            className={`${inputClass} w-full resize-none mb-3`}
            rows={5}
            placeholder={"Marco Reyes, marco@example.com, Family, , , The Reyes Family\nElla Reyes, , Family, , Marco Reyes\nMaria Santos, maria@example.com, Friends, 0917 123 4567\nLola Nena"}
            value={bulkText}
            onChange={e => setBulkText(e.target.value)}
          />
          {bulkResult && (
            <div className="text-sm mb-2">
              <p className={bulkResult.created ? 'text-green-600' : 'text-gray-600'}>
                ✓ {bulkResult.created} added{bulkResult.skipped > 0 && `, ${bulkResult.skipped} skipped`}
              </p>
              {bulkResult.errors.length > 0 && (
                <>
                  <ul className="mt-1 text-xs text-red-600 list-disc pl-5">
                    {bulkResult.errors.map(e => (
                      <li key={e.row}>Line {e.row}{e.name ? ` (${e.name})` : ''}: {e.reason}</li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-gray-500">The skipped lines are left in the box so you can fix them and import again.</p>
                </>
              )}
            </div>
          )}
          {bulkError && <p className="text-sm text-red-600 mb-2">{bulkError}</p>}
          <button onClick={handleBulkImport} disabled={saving || !bulkText.trim()} className="bg-gray-900 text-white px-4 py-2 rounded-md text-sm hover:bg-gray-700 active:bg-gray-600 active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100">
            {saving ? 'Importing…' : 'Import'}
          </button>
        </div>
      )}

      {/* Add guest form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="bg-white border border-gray-200 rounded-lg p-5 mb-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">New Guest</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 mb-3">
            <input required className={inputClass} placeholder="Full name *" value={addForm.primaryName} onChange={e => setAddForm(f => ({ ...f, primaryName: e.target.value }))} />
            <input className={inputClass} placeholder="Email" type="email" value={addForm.email} onChange={e => setAddForm(f => ({ ...f, email: e.target.value }))} />
            <input className={inputClass} placeholder="Group (Family, Friends…)" value={addForm.group} onChange={e => setAddForm(f => ({ ...f, group: e.target.value }))} />
            <input className={inputClass} placeholder="Party size" type="number" min={1} value={addForm.allowedPartySize} onChange={e => setAddForm(f => ({ ...f, allowedPartySize: +e.target.value }))} />
            <input className={inputClass} placeholder="Party name (e.g. The Reyes Family)" aria-label="Party name" value={addForm.partyName} onChange={e => setAddForm(f => ({ ...f, partyName: e.target.value }))} />
            <SearchableSelect
              value={addForm.plusOneOfId}
              onChange={v => setAddForm(f => ({ ...f, plusOneOfId: v }))}
              placeholder="Plus one of: nobody"
              options={[
                { value: '', label: 'Plus one of: nobody' },
                ...plusOneOfChoices(guests, '').map(g => ({ value: g.id, label: g.primaryName, meta: g.group ?? undefined })),
              ]}
            />
          </div>
          <div className="flex gap-4 mb-4 text-sm text-gray-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={addForm.plusOneAllowed} onChange={e => setAddForm(f => ({ ...f, plusOneAllowed: e.target.checked }))} />
              Plus-one allowed
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={addForm.requiresMealSelection} onChange={e => setAddForm(f => ({ ...f, requiresMealSelection: e.target.checked }))} />
              Requires meal selection
            </label>
          </div>
          {addError && <p className="text-sm text-red-600 mb-3">{addError}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="bg-gray-900 text-white px-4 py-2 rounded-md text-sm disabled:opacity-50">
              {saving ? 'Saving…' : 'Add Guest'}
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="border border-gray-200 px-4 py-2 rounded-md text-sm text-gray-600 hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative w-full sm:w-auto">
          <RxMagnifyingGlass className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={13} />
          <input className={`${inputClass} pl-7 w-full`} placeholder="Search name, party or code…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={inputClass} value={filterGroup} onChange={e => setFilterGroup(e.target.value)}>
          <option value="">All groups</option>
          {groups.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <select className={inputClass} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">All statuses</option>
          {(allowMaybe || guests.some(g => g.rsvp?.status === 'MAYBE') ? ['ATTENDING', 'DECLINED', 'MAYBE', 'PENDING'] : ['ATTENDING', 'DECLINED', 'PENDING']).map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Filter by seat" className={inputClass} value={filterSeat} onChange={e => setFilterSeat(e.target.value as SeatFilter)}>
          <option value="">All seats</option>
          <option value="assigned">Assigned a seat</option>
          <option value="unassigned">Not assigned yet</option>
        </select>
        <span className="text-xs text-gray-400 self-center">{filtered.length} of {guests.length}</span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Name</th>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs text-gray-500 font-medium">Group</th>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs text-gray-500 font-medium">Code</th>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs text-gray-500 font-medium">Party</th>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs text-gray-500 font-medium">RSVP</th>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs text-gray-500 font-medium">Seat</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400 text-sm">No guests found.</td></tr>
            )}
            {withPlusOnesNested(filtered).map(({ guest, nested }, i, rows) => (
              editingId === guest.id ? (
                <tr key={guest.id} className="border-b border-gray-100 bg-blue-50">
                  <td className="px-4 py-2">
                    <input className={inputClass} value={(editForm.primaryName as string) ?? guest.primaryName} onChange={e => setEditForm(f => ({ ...f, primaryName: e.target.value }))} />
                  </td>
                  <td className="hidden md:table-cell px-4 py-2">
                    <input className={inputClass} value={(editForm.group as string) ?? guest.group ?? ''} onChange={e => setEditForm(f => ({ ...f, group: e.target.value }))} />
                  </td>
                  <td className="hidden md:table-cell px-4 py-2 font-mono text-xs text-gray-500">{guest.invitationCode}</td>
                  <td className="hidden md:table-cell px-4 py-2">
                    <input type="number" min={1} className={`${inputClass} w-16`} value={(editForm.allowedPartySize as number) ?? guest.allowedPartySize} onChange={e => setEditForm(f => ({ ...f, allowedPartySize: +e.target.value }))} />
                  </td>
                  <td className="hidden md:table-cell px-4 py-2" />
                  <td className="hidden md:table-cell px-4 py-2" />
                  <td className="px-4 py-2">
                    <div className="flex gap-2">
                      <button onClick={handleSaveEdit} disabled={saving} className="text-xs bg-gray-900 text-white px-3 py-1 rounded disabled:opacity-50">Save</button>
                      <button onClick={() => setEditingId(null)} className="text-xs border border-gray-200 px-3 py-1 rounded text-gray-600">Cancel</button>
                    </div>
                  </td>
                </tr>
              ) : (
                // A guest and their plus ones read as one block: no line between them, plus ones tinted and set in.
                <tr
                  key={guest.id}
                  data-plus-one={nested || undefined}
                  className={`hover:bg-gray-50 ${rows[i + 1]?.nested ? '' : 'border-b border-gray-100'} ${nested ? 'bg-gray-50/60' : ''}`}
                >
                  <td className={`text-gray-900 font-medium ${nested ? 'pl-8 pr-4 py-0' : 'px-4 py-3'}`}>
                    <div className={nested ? 'border-l-2 border-gray-200 pl-3 py-3' : ''}>
                      <div>
                        <Link
                          href={`/dashboard/guests/${guest.id}`}
                          className="inline-block -mx-1.5 -my-0.5 px-1.5 py-0.5 rounded transition-colors hover:bg-gray-200 hover:underline underline-offset-2"
                        >
                          {guest.primaryName}
                        </Link>
                        {guest.partyName && (
                          <span className="block text-xs font-normal text-gray-500 mt-0.5">{guest.partyName}</span>
                        )}
                        {guest.plusOneOf && !nested && (
                          <span className="block text-xs font-normal text-gray-400 mt-0.5">Plus one of {guest.plusOneOf.primaryName}</span>
                        )}
                        {!!guest.plusOnes?.length && (
                          <span className="block text-xs font-normal text-gray-400 mt-0.5">
                            +{guest.plusOnes.length} plus one{guest.plusOnes.length === 1 ? '' : 's'}
                          </span>
                        )}
                        {/* On phones the other columns are hidden, so their details show here. */}
                        <span className="md:hidden flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs font-normal text-gray-500">
                          <span className={`px-2 py-0.5 rounded font-medium ${RSVP_STATUS_COLORS[guest.rsvp?.status ?? 'PENDING']}`}>
                            {guest.rsvp?.status ?? 'PENDING'}
                          </span>
                          {guest.group && <span>{guest.group}</span>}
                          <span className="font-mono">{guest.invitationCode}</span>
                          {guest.allowedPartySize > 1 && <span>Party of {guest.allowedPartySize}</span>}
                          <span data-testid="seat-mobile" className={guest.seatingAssignment ? '' : 'text-gray-400'}>
                            {seatText(guest.seatingAssignment) ?? 'No seat yet'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="hidden md:table-cell px-4 py-3 text-gray-500">{guest.group ?? '—'}</td>
                  <td className="hidden md:table-cell px-4 py-3 font-mono text-xs text-gray-500">{guest.invitationCode}</td>
                  <td className="hidden md:table-cell px-4 py-3 text-gray-600">{guest.allowedPartySize}</td>
                  <td className="hidden md:table-cell px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${RSVP_STATUS_COLORS[guest.rsvp?.status ?? 'PENDING']}`}>
                      {guest.rsvp?.status ?? 'PENDING'}
                    </span>
                  </td>
                  <td data-testid="seat" className="hidden md:table-cell px-4 py-3 text-xs">
                    {seatText(guest.seatingAssignment) ?? <span className="text-gray-400">Not assigned yet</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 md:gap-2 justify-end">
                      <button onClick={() => handleSendInvitation(guest.id, guest.email)} title="Send invitation email" disabled={sending === guest.id} className="text-gray-400 hover:text-blue-500 transition-colors disabled:opacity-40">
                        {sentTo === guest.id ? <span className="text-xs text-blue-500">Sent!</span> : sending === guest.id ? <span className="text-xs text-gray-400">…</span> : <RxEnvelopeClosed size={14} />}
                      </button>
                      <button onClick={() => copyRsvpLink(guest.invitationCode)} title="Copy RSVP link" className="text-gray-400 hover:text-gray-700 transition-colors">
                        {copied === guest.invitationCode ? <span className="text-xs text-green-500">Copied!</span> : <RxCopy size={14} />}
                      </button>
                      <button onClick={() => { setEditingId(guest.id); setEditForm({ primaryName: guest.primaryName, group: guest.group ?? '', allowedPartySize: guest.allowedPartySize }); }} className="text-gray-400 hover:text-gray-700 transition-colors">
                        <RxPencil1 size={14} />
                      </button>
                      <button onClick={() => handleDelete(guest.id, guest.primaryName, guest.plusOnes?.length ?? 0)} className="text-gray-400 hover:text-red-500 transition-colors">
                        <RxTrash size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            ))}
          </tbody>
        </table>
      </div>

      {/* CSV export */}
      <div className="mt-4">
        <DownloadButton
          url={adminApi.exportGuestsCsv()}
          filename="guests.csv"
          className="text-xs text-gray-500 underline underline-offset-2 hover:text-gray-900"
        >
          Export guests.csv
        </DownloadButton>
      </div>
    </div>
  );
}
