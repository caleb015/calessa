'use client';

import Link from 'next/link';
import RsvpForm from './RsvpForm';
import { partyGreeting } from '@/lib/partyGreeting';
import WeddingAtAGlance from './WeddingAtAGlance';
import type { WeddingDetails } from '@/lib/weddingDetails';
import type { RsvpGuest, WeddingSettings } from '@/types/api';
import { useEffect } from 'react';
import { forgetInvitationCode, rememberInvitationCode } from '@/lib/invitationCode';
import { deadlinePassed, formatDeadline } from '@/lib/details';

interface Props {
  code: string;
  guest: RsvpGuest | null;
  settings: WeddingSettings | null;
  /** When provided, "Try another code" calls this instead of linking to /rsvp */
  onReset?: () => void;
  /** When and where, shown above the form so guests have it while deciding. */
  details?: WeddingDetails | null;
}

export default function RsvpInvitationView({ code, guest, settings, onReset, details = null }: Props) {
  // Remember a working code for next time (e.g. after opening the RSVP link from the email).
  useEffect(() => {
    if (guest) rememberInvitationCode(code);
    else forgetInvitationCode(code);
  }, [code, guest]);

  if (!guest) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center">
        <h1 className="font-serif text-3xl mb-4">Invitation Not Found</h1>
        <p className="text-[var(--muted)] mb-8">
          We couldn&apos;t find an invitation for that code. Please double-check and try again.
        </p>
        {onReset ? (
          <button onClick={onReset} className="text-sm text-[var(--accent)] underline underline-offset-4 cursor-pointer">
            ← Try another code
          </button>
        ) : (
          <Link href="/rsvp" className="text-sm text-[var(--accent)] underline underline-offset-4">
            ← Try another code
          </Link>
        )}
      </div>
    );
  }

  const deadline = settings?.rsvpDeadline ?? null;
  if (deadline && deadlinePassed(deadline)) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center">
        <h1 className="font-serif text-3xl mb-4">RSVPs Are Closed</h1>
        <p className="text-[var(--muted)]">
          The deadline to reply was {formatDeadline(deadline)}. If your plans have changed,{' '}
          <Link href="/contact" className="underline underline-offset-2 hover:text-[var(--foreground)]">please contact us</Link>.
        </p>
      </div>
    );
  }

  if (settings && !settings.isRsvpEnabled) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center">
        <h1 className="font-serif text-3xl mb-4">RSVPs Are Closed</h1>
        <p className="text-[var(--muted)]">
          We&apos;re no longer accepting RSVPs at this time. Please contact us if you need assistance.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-16">
      <div className="text-center mb-10">
        <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)] mb-3">Your Invitation</p>
        <h1 className="font-serif text-4xl text-balance">Hello, {partyGreeting(guest)}!</h1>
        {deadline && (
          <p className="mt-3 text-sm text-[var(--muted)]">Please reply by {formatDeadline(deadline)}.</p>
        )}
        {guest.rsvp && (
          <p className="mt-3 text-sm text-[var(--muted)]">
            You have already submitted an RSVP. You may update it below.
          </p>
        )}
      </div>

      {details && (
        <div className="mb-10">
          <WeddingAtAGlance details={details} variant="panel" />
        </div>
      )}

      <RsvpForm
        code={code}
        guest={guest}
        settings={{
          allowMaybe: settings?.allowMaybe ?? false,
          enableMealPreference: settings?.enableMealPreference ?? true,
          enableSongRequest: settings?.enableSongRequest ?? true,
        }}
      />
    </div>
  );
}
