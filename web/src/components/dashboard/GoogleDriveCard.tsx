'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { adminApi, type GoogleDriveStatus } from '@/lib/adminApi';
import { navigation } from '@/lib/session';

const RESULTS: Record<string, { text: string; good: boolean }> = {
  connected: { text: 'Google Drive is connected. Your gallery photos are being copied now.', good: true },
  cancelled: { text: 'Connecting was cancelled. Nothing was changed.', good: false },
  error: { text: 'Google Drive couldn\'t be connected. Please try again.', good: false },
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Content → Gallery: connect Google Drive, see how many photos are copied, retry, disconnect. */
export default function GoogleDriveCard() {
  // How connecting went, when Google sends the couple back (?drive=…). Shown once: it's taken out of the
  // address straight away, so refreshing doesn't show it again, and hidden once they do something else.
  const params = useSearchParams();
  const [result, setResult] = useState<{ text: string; good: boolean } | null>(() => RESULTS[params?.get('drive') ?? ''] ?? null);
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(() => {
    adminApi.getGoogleDrive()
      .then(s => { setStatus(s); setLoadError(false); })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('drive')) return;
    url.searchParams.delete('drive');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  // While photos are waiting, keep the counts fresh.
  const waiting = status?.connected && status.waiting > 0;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [waiting, load]);

  const act = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      await action();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };

  const connect = () => act(async () => {
    const { url } = await adminApi.connectGoogleDrive();
    navigation.assign(url);
  }, 'Couldn\'t start connecting to Google Drive. Please try again.');

  const retry = () => act(async () => { await adminApi.retryGoogleDrive(); load(); }, 'Couldn\'t try again. Please refresh the page.');

  const disconnect = () => act(async () => {
    await adminApi.disconnectGoogleDrive();
    setConfirming(false);
    load();
  }, 'Couldn\'t disconnect. Please try again.');

  const btn = 'text-sm px-3 py-1.5 rounded-md border transition-colors disabled:opacity-50';

  return (
    <section aria-labelledby="google-drive-title" className="bg-white border border-gray-200 rounded-lg p-5 mb-6">
      <h2 id="google-drive-title" className="text-sm font-semibold text-gray-800">Google Drive</h2>
      <p className="text-xs text-gray-500 mt-1 max-w-2xl">
        Every gallery photo, yours and your guests&apos;, is copied to a folder in your Google Drive: <b className="font-medium">Before the Wedding</b> until
        the wedding day, then <b className="font-medium">Wedding Day &amp; After</b>. Guests&apos; photos are copied straight away, even before you approve them.
        Removing a photo here keeps its copy in Drive.
      </p>

      {/* Never say "connected" once it isn't (e.g. after disconnecting). */}
      {result && !(result.good && status && !status.connected) && (
        <p role="status" className={`mt-3 text-sm rounded px-3 py-2 ${result.good ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{result.text}</p>
      )}

      <div className="mt-4 text-sm">
        {loadError ? (
          <p className="text-red-600">Couldn&apos;t load the Google Drive status. Please refresh the page.</p>
        ) : !status ? (
          <p className="text-gray-400">Loading…</p>
        ) : !status.configured ? (
          <p className="text-gray-500">Copying to Google Drive isn&apos;t set up on the server yet. Your developer needs to add the Google Cloud settings.</p>
        ) : !status.connected ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={connect} disabled={busy} className={`${btn} bg-gray-900 text-white border-gray-900 hover:bg-gray-700`}>
              {busy ? 'Opening Google…' : 'Connect Google Drive'}
            </button>
            <span className="text-xs text-gray-500">You&apos;ll sign in with Google and allow access to the files this site creates. It can&apos;t see anything else in your Drive.</span>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-gray-700">
              Connected{status.accountEmail && <> to <b className="font-medium">{status.accountEmail}</b></>}.{' '}
              {status.folderUrl && (
                <a href={status.folderUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-gray-900">Open the folder in Google Drive ↗</a>
              )}
            </p>
            <ul aria-label="Copying progress" className="flex flex-wrap gap-2 text-xs">
              <li className="px-2 py-1 rounded bg-green-50 text-green-700">{plural(status.copied, 'photo')} copied</li>
              {status.waiting > 0 && <li className="px-2 py-1 rounded bg-gray-100 text-gray-600">{status.waiting} waiting</li>}
              {status.failed > 0 && <li className="px-2 py-1 rounded bg-red-50 text-red-700">{status.failed} couldn&apos;t be copied</li>}
            </ul>
            {status.failed > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                {status.lastError && <p className="text-xs text-red-700">Last problem: {status.lastError}</p>}
                <button type="button" onClick={retry} disabled={busy} className={`${btn} border-gray-300 text-gray-700 hover:bg-gray-50`}>Try again</button>
              </div>
            )}
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2 bg-gray-50 border border-gray-200 rounded px-3 py-2">
                <span className="text-gray-700">
                  Stop copying to Google Drive? Photos already there stay there. This only stops this site; to remove its access to your
                  Google account completely, remove &ldquo;Raissa &amp; Caleb Wedding&rdquo; at myaccount.google.com/permissions.
                </span>
                <button type="button" onClick={disconnect} disabled={busy} className={`${btn} border-red-300 text-red-700 hover:bg-red-50`}>Yes, disconnect</button>
                <button type="button" onClick={() => setConfirming(false)} className={`${btn} border-gray-300 text-gray-600 hover:bg-white`}>Cancel</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="text-xs text-gray-500 underline underline-offset-2 hover:text-red-600">Disconnect</button>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    </section>
  );
}
