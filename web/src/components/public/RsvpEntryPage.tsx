'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { RxArrowUp } from 'react-icons/rx';
import { publicApi } from '@/lib/api';
import RsvpInvitationView from './RsvpInvitationView';
import WeddingAtAGlance from './WeddingAtAGlance';
import type { WeddingDetails } from '@/lib/weddingDetails';
import { getRememberedInvitationCode, rememberInvitationCode } from '@/lib/invitationCode';
import type { RsvpGuest, WeddingSettings } from '@/types/api';

type Phase = 'closed' | 'happy' | 'opening' | 'open';

const ANIMATION_MS = 600;

interface Props {
  initialCode?: string;
  coupleNames?: string;
  /** The small heading above "RSVP" (editable in Settings). */
  heading?: string;
  tagline?: string;
  subtext?: string;
  /** When and where, shown under the names and again above the RSVP form. */
  details?: WeddingDetails | null;
  /** The page's background photo (set in Settings; the built-in one otherwise). */
  backgroundUrl?: string;
}

export const DEFAULT_RSVP_BACKGROUND = '/images/rsvp-bg.jpg';

export default function RsvpEntryPage({
  initialCode = '',
  coupleNames = 'Caleb & Raissa',
  heading = "You're Invited",
  tagline = "We can't wait to celebrate with you.",
  subtext = 'My Hoomans are tying the knot!!',
  details = null,
  backgroundUrl = DEFAULT_RSVP_BACKGROUND,
}: Props) {
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState('');
  // Enter doesn't open the invitation (booping Odie's nose does); pressing it lights up the hint instead.
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    if (!nudge) return;
    const id = window.setTimeout(() => setNudge(false), 1500);
    return () => window.clearTimeout(id);
  }, [nudge]);
  const [phase, setPhase] = useState<Phase>('closed');
  const [revealCode, setRevealCode] = useState('');
  const [guest, setGuest] = useState<RsvpGuest | null>(null);
  const [settings, setSettings] = useState<WeddingSettings | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);

  // Fill in the code this guest used before (a code in the link takes priority).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!initialCode) setCode(c => c || getRememberedInvitationCode());
  }, [initialCode]);

  const handleSubmit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (phase !== 'closed') return;
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) { setError('Please enter your invitation code.'); return; }
    setError('');
    setRevealCode(trimmed);
    setPhase('happy');

    window.setTimeout(() => {
      setPhase('opening');

      Promise.all([
        publicApi.getRsvpByCode(trimmed).catch(() => null),
        publicApi.getSettings().catch(() => null),
      ]).then(([g, s]) => {
        if (g) rememberInvitationCode(trimmed);
        setGuest(g);
        setSettings(s);
        setDataLoaded(true);
      });

      window.setTimeout(() => setPhase('open'), ANIMATION_MS);
    }, 1000);
  };

  const reset = () => {
    setPhase('closed');
    setCode('');
    setError('');
    setGuest(null);
    setSettings(null);
    setDataLoaded(false);
  };

  return (
    <div className="relative max-w-md mx-auto px-4 py-16 md:py-24 min-h-[80vh]">

      {/* Full-page background image — behind everything */}
      <div className="fixed inset-0 -z-10 object-[center_20%]">
        <Image src={backgroundUrl} alt="" fill sizes="100vw" className="object-cover" />
      </div>


      {/* Invitation content — slides up from bottom after flowers part */}
      {phase === 'opening' || phase === 'open' ? (
        <div className={`transition-transform duration-700 ease-out ${phase === 'open' ? 'translate-y-0 delay-[700ms]' : 'translate-y-[100vh]'}`}>
          {dataLoaded ? (
            <RsvpInvitationView code={revealCode} guest={guest} settings={settings} details={details} onReset={reset} />
          ) : (
            <p className="text-center text-xs uppercase tracking-[0.3em] text-[var(--muted)] py-32">
              Opening your invitation…
            </p>
          )}
        </div>
      ) : null}

      {/* Odie entry form — z-20, above the flower curtains */}
      {phase !== 'open' && (
        // Fills exactly the visible screen (dvh allows for phone browser bars): Odie takes whatever height is
        // left between the heading and the code card, so the card and its "Boop" line are never cut off.
        <div className={`absolute inset-x-0 top-0 h-screen h-[100dvh] flex flex-col text-center z-20 pt-8 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${phase !== 'closed' ? 'pointer-events-none' : ''}`}>

          {/* Couple names + tagline at top */}
          <div className={`mb-4 transition-opacity duration-300 ${phase === 'opening' ? 'opacity-0' : ''}`}>
            <p className="font-serif text-3xl mt-0.5">{coupleNames}</p>
            <p className="text-xs text-[var(--muted)] mt-0.5">{tagline}</p>
          </div>

          <p className={`text-xs uppercase tracking-[0.3em] text-[var(--muted)] mb-2 transition-opacity duration-300 ${phase === 'opening' ? 'opacity-0' : ''}`}>
            {heading}
          </p>
          <h1 className={`text-3xl md:text-4xl font-serif mb-0 transition-opacity duration-300 ${phase === 'opening' ? 'opacity-0' : ''}`}>
            RSVP
          </h1>
          {details && (
            <div className={`mt-2 transition-opacity duration-300 ${phase === 'opening' ? 'opacity-0' : ''}`}>
              <WeddingAtAGlance details={details} variant="line" />
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
            {/* Bob wrapper — hover-triggered when closed, always on when happy. It takes the leftover
                height, and Odie is the largest square that fits in it (100cqmin). */}
            <div className={`relative group flex-1 min-h-36 [container-type:size] flex items-center justify-center ${
              phase === 'happy'
                ? 'animate-[mascotBob_1.2s_ease-in-out_infinite]'
                : phase === 'closed'
                ? 'has-[button:hover]:animate-[mascotBob_1.2s_ease-in-out_infinite]'
                : ''
            }`}>

              <div
                className={`relative w-[100cqmin] aspect-square transition-all duration-500 drop-shadow-xl ${
                  phase === 'opening' ? 'scale-110 -translate-y-6 opacity-0' : ''
                }`}
              >
                <Image src="/images/odie.png" alt="Odie" fill className={`object-contain transition-opacity duration-150 ${
                  phase !== 'closed' ? 'opacity-0' : 'group-has-[button:hover]:opacity-0'
                }`} priority />
                <Image src="/images/odie-happy.png" alt="Odie happy" fill className={`object-contain transition-opacity duration-150 ${
                  phase === 'closed' ? 'opacity-0 group-has-[button:hover]:opacity-100' : ''
                }`} priority />

                {/* Invisible nose hotspot — only active when closed */}
                {phase === 'closed' && (
                  <button
                    type="submit"
                    aria-label="Boop Odie's nose to open your invitation"
                    className="absolute left-[52%] top-[59%] -translate-x-1/2 -translate-y-1/2 w-[19%] h-[15%] hover:w-[23%] hover:h-[33%] rounded-full cursor-pointer transition-all duration-150"
                  />
                )}
              </div>
            </div>

            {/* Input + instruction — solid background so flowers don't bleed through */}
            <div className={`shrink-0 mt-4 transition-opacity duration-300 ${phase === 'opening' ? 'opacity-0' : ''} bg-[var(--background)] rounded-xl px-4 py-4 shadow-md`}>
              <p className="text-xl text-[var(--muted)] [font-family:var(--font-accent)] mb-3">{subtext}</p>
              <input
                type="text"
                value={code}
                onChange={e => { setCode(e.target.value); setError(''); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setNudge(true);
                  }
                }}
                enterKeyHint="done"
                placeholder="Your invitation code"
                aria-label="Invitation code"
                className="w-full bg-transparent border-b border-[var(--border)] text-center uppercase tracking-[0.3em] text-sm py-2 focus:outline-none focus:border-[var(--accent)] placeholder:normal-case placeholder:tracking-normal placeholder:text-[var(--muted)] transition-colors"
              />
              {error && <p className="text-red-500 text-xs mt-3">{error}</p>}
              {/* The one way in, so it stands out: a pill with an arrow pointing up at Odie. If someone presses
                  Enter instead, it gets an outline and a quick wiggle. */}
              <p
                key={nudge ? 'nudged' : 'calm'}
                data-nudge={nudge || undefined}
                className={`mt-3 mx-auto w-fit max-w-full text-balance rounded-2xl px-3.5 py-1.5 text-[13px] min-[400px]:text-sm leading-snug font-semibold text-[var(--accent)] bg-[var(--accent)]/10 transition-shadow duration-300 ${
                  nudge ? 'ring-2 ring-[var(--accent)] motion-safe:animate-[nudgeWiggle_0.4s_ease-in-out_2]' : ''
                }`}
              >
                <RxArrowUp aria-hidden size={15} strokeWidth={0.6} className="inline-block mr-1.5 align-[-2px] motion-safe:animate-[pointUp_1.4s_ease-in-out_infinite]" />
                Boop Odie&apos;s nose to open your invitation
              </p>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
