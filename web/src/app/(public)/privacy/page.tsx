import Link from 'next/link';

/**
 * Privacy: what the wedding site keeps about guests and why, in plain words. Also the privacy policy
 * link Google requires for the Google Drive connection (see docs/developer/google-drive.md).
 * Keep it true to the code: update it when what's collected or where it's kept changes.
 */
const SECTIONS: { heading: string; body: React.ReactNode }[] = [
  {
    heading: 'What we keep',
    body: (
      <>
        <p>We only keep what helps us plan the wedding:</p>
        <ul>
          <li>Your name, and the email address or phone number we have for you, to send your invitation and reach you.</li>
          <li>Your RSVP: whether you&apos;re coming, who&apos;s coming with you, your meal choice, dietary needs or allergies, a message to us, and a song request.</li>
          <li>Photos you share on the Gallery page, with your name.</li>
        </ul>
        <p>Your invitation code lets you reply without an account or password.</p>
      </>
    ),
  },
  {
    heading: 'Who can see it',
    body: (
      <>
        <p>
          Only the two of us, through a private, password-protected dashboard. We may share what&apos;s needed with the people helping us,
          such as dietary needs with the caterer or seating with the venue.
        </p>
        <p>
          Photos you share appear in the site&apos;s gallery, with &ldquo;Shared by&rdquo; and your name. Everything else you tell us stays
          private.
        </p>
      </>
    ),
  },
  {
    heading: 'Where it is kept',
    body: (
      <ul>
        <li>The site and its database run on Heroku.</li>
        <li>Photos are stored with Cloudinary, which shows them on the site.</li>
        <li>A copy of every gallery photo is saved in our own Google Drive, as a keepsake.</li>
        <li>Invitation emails are sent through Resend.</li>
      </ul>
    ),
  },
  {
    heading: 'What we don\'t do',
    body: (
      <ul>
        <li>We don&apos;t sell or share your details for advertising, and we don&apos;t use them for anything other than our wedding.</li>
        <li>There are no ads, analytics or tracking cookies on this site. Your browser may remember your invitation code so you don&apos;t have to type it again.</li>
      </ul>
    ),
  },
  {
    heading: 'Google Drive',
    body: (
      <p>
        The site connects to our own Google Drive only to save copies of the wedding gallery photos. It can only see and add the files it
        creates in its wedding folder, and nothing else in the Drive. Guests never sign in with Google.
      </p>
    ),
  },
  {
    heading: 'Changing or removing your details',
    body: (
      <p>
        You can change your RSVP with your invitation link until the RSVP deadline. If you&apos;d like us to remove your details or a photo you
        shared, <Link href="/contact" className="underline underline-offset-2 hover:text-[var(--accent)]">get in touch</Link> and we&apos;ll take care of it.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <div className="px-4 py-16">
      <div className="text-center mb-12">
        <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)] mb-3">Your Details</p>
        <h1 className="text-4xl md:text-5xl font-serif">Privacy</h1>
      </div>
      <div className="mx-auto max-w-2xl space-y-10 text-[var(--foreground)] leading-relaxed">
        <p className="text-[var(--muted)] text-center">How our wedding website looks after the details you share with us.</p>
        {SECTIONS.map(({ heading, body }, i) => (
          <section key={heading} aria-labelledby={`privacy-${i}`} className="space-y-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_p]:text-[var(--foreground)]">
            <h2 id={`privacy-${i}`} className="font-serif text-2xl">{heading}</h2>
            {body}
          </section>
        ))}
      </div>
    </div>
  );
}
