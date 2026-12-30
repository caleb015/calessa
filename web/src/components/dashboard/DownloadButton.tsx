'use client';

import { useState } from 'react';
import { authFetch, SessionExpiredError } from '@/lib/session';

interface Props {
  /** The admin API address of the file, e.g. adminApi.exportRsvpsCsv(). */
  url: string;
  /** The name it's saved under, e.g. "rsvps.csv". */
  filename: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Downloads a file that needs the couple's login. A plain link can't send the login (the API reads it
 * from a header), so it would open an "Unauthorized" page; this fetches the file with the login, then saves it.
 */
export default function DownloadButton({ url, filename, children, className }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await authFetch(url);
      if (!res.ok) throw new Error();
      const href = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    } catch (err) {
      // An expired login already sends them to the login page.
      if (!(err instanceof SessionExpiredError)) setError(`Couldn't download ${filename}. Please try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={download} disabled={busy} className={`${className ?? ''} disabled:opacity-50 cursor-pointer`}>
        {busy ? 'Downloading…' : children}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  );
}
