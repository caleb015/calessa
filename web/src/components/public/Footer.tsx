import Link from 'next/link';

/** A quiet line at the bottom of public pages, with the Privacy link (not on the RSVP page, which fits one screen). */
export default function Footer() {
  return (
    <footer className="py-8 text-center text-xs">
      <Link href="/privacy" className="text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]">
        Privacy
      </Link>
    </footer>
  );
}
