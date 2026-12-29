'use client';

import { useState } from 'react';
import Link from 'next/link';
import { publicApi, ApiError } from '@/lib/api';
import type { HouseholdMember, RsvpGuest } from '@/types/api';

interface Props {
  code: string;
  guest: RsvpGuest;
  settings: { allowMaybe: boolean; enableMealPreference: boolean; enableSongRequest: boolean };
}

type Status = 'ATTENDING' | 'DECLINED' | 'MAYBE';

/** An answer for someone in the guest's party; no status means "let them answer themselves". */
interface PartyAnswer { status: Status | null; dietaryRestrictions: string }

/** Names match ignoring case and extra spaces, as the API does. */
const sameName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** A saved answer the form can offer again: not Pending, and not Maybe once Maybe is switched off. */
const offered = (s: string | undefined, allowMaybe: boolean): Status | null =>
  s === 'ATTENDING' || s === 'DECLINED' || (s === 'MAYBE' && allowMaybe) ? s : null;

const partyAnswer = (m: HouseholdMember, allowMaybe: boolean): PartyAnswer => ({
  status: offered(m.rsvp?.status, allowMaybe),
  dietaryRestrictions: m.rsvp?.dietaryRestrictions ?? '',
});

export default function RsvpForm({ code, guest, settings }: Props) {
  const existing = guest.rsvp;

  // Their saved answer, unless it's one they can't give now (Maybe after it was switched off): then they choose again.
  const [status, setStatus] = useState<Status | null>(existing ? offered(existing.status, settings.allowMaybe) : 'ATTENDING');
  const hadMaybe = (s: string | undefined) => s === 'MAYBE' && !settings.allowMaybe;
  const [attendeeCount, setAttendeeCount] = useState(existing?.attendeeCount ?? 1);
  const [email, setEmail] = useState(existing?.email ?? guest.email ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? guest.phone ?? '');
  const [mealPreference, setMealPreference] = useState(existing?.mealPreference ?? '');
  const [dietaryRestrictions, setDietaryRestrictions] = useState(existing?.dietaryRestrictions ?? '');
  const [message, setMessage] = useState(existing?.message ?? '');
  const [songRequest, setSongRequest] = useState(existing?.songRequest ?? '');
  const household = guest.household ?? [];
  // A plus-one name they gave before is now a guest on their invitation (listed below), so don't offer it again.
  const [plusOneName, setPlusOneName] = useState(() => {
    const name = existing?.plusOneName ?? '';
    return household.some(m => sameName(m.primaryName) === sameName(name)) ? '' : name;
  });
  // People this guest added on their RSVP follow their answer: declined while the guest declines.
  const followers = household.filter(m => m.addedByYou);
  const [party, setParty] = useState<Record<string, PartyAnswer>>(() => Object.fromEntries(household.map(m => {
    const answer = partyAnswer(m, settings.allowMaybe);
    return [m.id, m.addedByYou && existing?.status === 'DECLINED' ? { ...answer, status: 'DECLINED' as Status } : answer];
  })));
  const setPartyAnswer = (id: string, change: Partial<PartyAnswer>) => setParty(p => ({ ...p, [id]: { ...p[id], ...change } }));

  /** Choosing their own answer: people they added are declined with them, and come back with them. */
  const chooseStatus = (next: Status) => {
    if (followers.length && (next === 'DECLINED' || status === 'DECLINED')) {
      setParty(p => ({ ...p, ...Object.fromEntries(followers.map(m => [m.id, { ...p[m.id], status: next }])) }));
    }
    setStatus(next);
  };

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const isAttending = status === 'ATTENDING' || status === 'MAYBE';
  const comes = (s: Status | null) => s === 'ATTENDING' || s === 'MAYBE';
  // Contact details are asked for when anyone on the invitation is coming.
  const anyoneAttending = isAttending || household.some(m => comes(party[m.id]?.status));
  const choices = ['ATTENDING', 'DECLINED', ...(settings.allowMaybe ? ['MAYBE'] : [])] as Status[];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status) {
      setError('Please choose whether you will attend.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      await publicApi.submitRsvp(code, {
        status,
        attendeeCount: isAttending ? attendeeCount : 0,
        // Optional when nobody is coming (the box is hidden then); blank means "not given".
        email: email.trim() || undefined,
        phone: phone || undefined,
        plusOneName: (isAttending && guest.plusOneAllowed && plusOneName) ? plusOneName : undefined,
        mealPreference: (isAttending && guest.requiresMealSelection && settings.enableMealPreference && mealPreference) ? mealPreference : undefined,
        dietaryRestrictions: dietaryRestrictions || undefined,
        message: message || undefined,
        songRequest: (isAttending && settings.enableSongRequest && songRequest) ? songRequest : undefined,
        ...(household.length > 0 && {
          household: household.flatMap(m => {
            const a = party[m.id];
            if (!a?.status) return [];
            return [{ guestId: m.id, status: a.status, dietaryRestrictions: comes(a.status) && a.dietaryRestrictions ? a.dietaryRestrictions : undefined }];
          }),
        }),
      });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="text-center py-12">
        <div className="text-4xl mb-4">{status === 'DECLINED' ? '💌' : '🎉'}</div>
        <h2 className="font-serif text-2xl mb-3">
          {status === 'DECLINED' ? 'We\'ll miss you!' : 'See you there!'}
        </h2>
        <p className="text-[var(--muted)]">
          {status === 'DECLINED'
            ? 'Your response has been recorded. Thank you for letting us know.'
            : 'Your RSVP has been submitted. We can\'t wait to celebrate with you!'}
        </p>

        {/* Invite guests on to the rest of the site (details, schedule, FAQ…). */}
        <div className="mt-10">
          <p className="text-sm text-[var(--muted)] mb-4">
            {status === 'DECLINED'
              ? 'You\'re still welcome to look around our wedding website.'
              : 'Find the details, schedule and more on our wedding website.'}
          </p>
          <Link
            href="/"
            className="inline-block border border-[var(--foreground)] text-[10px] tracking-[0.35em] uppercase px-10 py-4 hover:bg-[var(--foreground)] hover:text-[var(--background)] transition-colors duration-300"
          >
            Go to the homepage
          </Link>
        </div>
      </div>
    );
  }

  const inputClass = 'w-full border border-[var(--border)] px-4 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)] bg-white';
  const labelClass = 'block text-xs uppercase tracking-widest text-[var(--muted)] mb-1.5';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Attendance */}
      <div>
        <label className={labelClass}>Will you attend?</label>
        <div className="flex gap-3 flex-wrap">
          {choices.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => chooseStatus(s)}
              className={`px-5 py-2 text-sm border transition-colors ${
                status === s
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]'
              }`}
            >
              {s === 'ATTENDING' ? 'Joyfully Accept' : s === 'DECLINED' ? 'Regretfully Decline' : 'Maybe'}
            </button>
          ))}
        </div>
        {!status && hadMaybe(existing?.status) && (
          <p className="text-sm text-[var(--muted)] mt-2">You answered Maybe before, which is no longer an option. Please choose Joyfully Accept or Regretfully Decline.</p>
        )}
      </div>

      {/* The rest of the party: the guest can answer for their plus ones here */}
      {household.length > 0 && (
        <fieldset className="space-y-4">
          <legend className={labelClass}>Also on your invitation</legend>
          <p className="text-sm text-[var(--muted)] -mt-1">
            You can answer for them too. Leave someone blank and they can answer with their own link.
          </p>
          <ul aria-label="Your party" className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {household.map(m => {
              const a = party[m.id];
              const locked = Boolean(m.addedByYou) && status === 'DECLINED';
              return (
                <li key={m.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-serif text-lg">{m.primaryName}</span>
                    <div role="group" aria-label={`${m.primaryName}'s answer`} className="flex flex-wrap gap-2">
                      {choices.map(s => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={a?.status === s}
                          disabled={locked}
                          onClick={() => setPartyAnswer(m.id, { status: a?.status === s ? null : s })}
                          className={`px-3 py-1.5 text-xs border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                            a?.status === s
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {s === 'ATTENDING' ? 'Attending' : s === 'DECLINED' ? 'Not attending' : 'Maybe'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!a?.status && hadMaybe(m.rsvp?.status) && (
                    <p className="text-xs text-[var(--muted)]">{m.primaryName} answered Maybe before, which is no longer an option. Choose an answer for them, or leave it and they can answer with their own link.</p>
                  )}
                  {locked && (
                    <p className="text-xs text-[var(--muted)]">{m.primaryName} was added by you, so they follow your answer.</p>
                  )}
                  {comes(a?.status ?? null) && (
                    <input
                      type="text"
                      aria-label={`${m.primaryName}'s dietary restrictions`}
                      value={a.dietaryRestrictions}
                      onChange={e => setPartyAnswer(m.id, { dietaryRestrictions: e.target.value })}
                      className={inputClass}
                      placeholder="Dietary restrictions / allergies (optional)"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {/* Attendee count */}
      {isAttending && guest.allowedPartySize > 1 && (
        <div>
          <label className={labelClass}>Number of guests (max {guest.allowedPartySize})</label>
          <select
            value={attendeeCount}
            onChange={e => setAttendeeCount(Number(e.target.value))}
            className={inputClass}
          >
            {Array.from({ length: guest.allowedPartySize }, (_, i) => i + 1).map(n => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
      )}

      {/* Plus one */}
      {isAttending && guest.plusOneAllowed && followers.length > 0 && (
        // One plus one per guest from this form; they're listed above, under "Also on your invitation".
        <p className="text-sm text-[var(--muted)]">
          {followers.map(m => m.primaryName).join(' & ')} {followers.length === 1 ? 'is' : 'are'} on your invitation. To change who you&apos;re bringing,{' '}
          <Link href="/contact" className="underline underline-offset-2 hover:text-[var(--foreground)]">contact us</Link>.
        </p>
      )}
      {isAttending && guest.plusOneAllowed && followers.length === 0 && (
        <div>
          <label className={labelClass}>Plus-one name (optional)</label>
          <input type="text" aria-label="Plus-one name" value={plusOneName} onChange={e => setPlusOneName(e.target.value)} className={inputClass} placeholder="Guest name" />
          <p className="text-xs text-[var(--muted)] mt-1.5">We&apos;ll add them to your invitation, so you can answer for them here next time.</p>
        </div>
      )}

      {/* Email */}
      {anyoneAttending && (
        <div>
          <label className={labelClass}>Email address <span className="text-red-400">*</span></label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} required className={inputClass} placeholder="your@email.com" />
        </div>
      )}

      {/* Phone */}
      {anyoneAttending && (
        <div>
          <label className={labelClass}>Phone number (optional)</label>
          <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} className={inputClass} placeholder="+63 912 345 6789" />
        </div>
      )}

      {/* Meal preference */}
      {isAttending && guest.requiresMealSelection && settings.enableMealPreference && (
        <div>
          <label className={labelClass}>Meal preference <span className="text-red-400">*</span></label>
          <input type="text" aria-label="Meal preference" value={mealPreference} onChange={e => setMealPreference(e.target.value)} required className={inputClass} placeholder="e.g. Chicken, Fish, Vegetarian" />
        </div>
      )}

      {/* Dietary restrictions */}
      {isAttending && (
        <div>
          <label className={labelClass}>Dietary restrictions / allergies (optional)</label>
          <input type="text" value={dietaryRestrictions} onChange={e => setDietaryRestrictions(e.target.value)} className={inputClass} placeholder="e.g. Gluten-free, Nut allergy" />
        </div>
      )}

      {/* Message */}
      <div>
        <label className={labelClass}>Message to the couple</label>
        <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} className={`${inputClass} resize-none`} placeholder="Leave us a heartfelt note or your favorite memory with us..." />
      </div>

      {/* Song request */}
      {isAttending && settings.enableSongRequest && (
        <div>
          <label className={labelClass}>Song request (optional)</label>
          <input type="text" value={songRequest} onChange={e => setSongRequest(e.target.value)} className={inputClass} placeholder="Song title and artist" />
        </div>
      )}

      {error && <p className="text-red-500 text-sm">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-[var(--accent)] text-white py-3 text-sm uppercase tracking-widest hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {loading ? 'Submitting…' : existing ? 'Update RSVP' : 'Submit RSVP'}
      </button>
    </form>
  );
}
