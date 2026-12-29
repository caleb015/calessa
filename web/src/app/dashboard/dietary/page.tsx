'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminApi } from '@/lib/adminApi';

type Status = 'ATTENDING' | 'DECLINED' | 'MAYBE' | 'PENDING';

type Rsvp = {
  id: string;
  status: Status;
  mealPreference: string | null;
  dietaryRestrictions: string | null;
  guest: { id: string; primaryName: string; partyName?: string | null; plusOneOf?: { primaryName: string } | null };
};

const STATUS_COLORS: Record<Status, string> = {
  ATTENDING: 'bg-green-100 text-green-700',
  DECLINED: 'bg-red-100 text-red-700',
  MAYBE: 'bg-yellow-100 text-yellow-700',
  PENDING: 'bg-gray-100 text-gray-500',
};

const STATUS_LABELS: Record<Status, string> = {
  ATTENDING: 'Attending',
  DECLINED: 'Declined',
  MAYBE: 'Maybe',
  PENDING: 'Pending',
};

const isComing = (r: Rsvp) => r.status === 'ATTENDING' || r.status === 'MAYBE';
const byName = (a: Rsvp, b: Rsvp) => a.guest.primaryName.localeCompare(b.guest.primaryName);

/** Everyone's dietary restrictions in one list, for planning with the caterer. */
export default function DietaryPage() {
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    adminApi.getRsvps()
      .then(data => setRsvps(data as Rsvp[]))
      .catch(() => setError('Could not load dietary restrictions. Please refresh the page.'))
      .finally(() => setLoading(false));
  }, []);

  const withNotes = rsvps.filter(r => r.dietaryRestrictions?.trim());
  const coming = withNotes.filter(isComing).sort(byName);
  const others = withNotes.filter(r => !isComing(r)).sort(byName);

  return (
    <div className="p-4 md:p-8 max-w-2xl">
      <h1 className="text-2xl font-semibold text-gray-900 mb-2">Dietary Restrictions</h1>
      <p className="text-sm text-gray-500 mb-6">
        Allergies and dietary needs guests told you on their RSVP. To change one, open the guest and edit their RSVP.
      </p>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : error ? (
        <p className="text-sm text-red-500">{error}</p>
      ) : withNotes.length === 0 ? (
        <p className="text-center py-12 text-sm text-gray-400">No dietary restrictions yet.</p>
      ) : (
        <div className="space-y-8">
          <Section title="Coming" count={coming.length} rows={coming} empty="Nobody who's coming has a dietary restriction." />
          {others.length > 0 && (
            <Section
              title="Not coming"
              hint="Guests who declined or haven't confirmed, in case their plans change."
              count={others.length}
              rows={others}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, count, rows, empty }: { title: string; hint?: string; count: number; rows: Rsvp[]; empty?: string }) {
  return (
    <section aria-label={title}>
      <h2 className="text-sm font-semibold text-gray-700 mb-1">
        {title} <span className="ml-1 text-xs font-normal text-gray-400">{count}</span>
      </h2>
      {hint && <p className="text-xs text-gray-400 mb-3">{hint}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-gray-400 mt-2">{empty}</p>
      ) : (
        <ul className="space-y-3 mt-3">
          {rows.map(r => (
            <li key={r.id} className="bg-white border border-gray-200 rounded-lg p-4">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                <div>
                  <Link href={`/dashboard/guests/${r.guest.id}`} className="text-sm font-medium text-gray-900 hover:underline underline-offset-2">
                    {r.guest.primaryName}
                  </Link>
                  {r.guest.plusOneOf && <span className="block text-xs text-gray-400 mt-0.5">Plus one of {r.guest.plusOneOf.primaryName}</span>}
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[r.status] ?? STATUS_COLORS.PENDING}`}>
                  {STATUS_LABELS[r.status] ?? r.status}
                </span>
              </div>
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{r.dietaryRestrictions}</p>
              {r.mealPreference && <p className="text-xs text-gray-500 mt-2">Meal: {r.mealPreference}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
