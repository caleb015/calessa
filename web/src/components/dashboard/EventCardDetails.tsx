import { eventTimeProblem, eventWhen } from '@/lib/eventSummary';

/** An event as the dashboard loads it (fields may be missing or empty). */
type EventLike = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** Only real web links become clickable. */
const webLink = (v: unknown) => {
  const url = text(v);
  return url && /^https?:\/\//i.test(url) ? url : null;
};

/** Everything worth knowing about an event at a glance, on its card in Content → Events. */
export default function EventCardDetails({ event }: { event: EventLike }) {
  const start = text(event.startTime);
  const end = text(event.endTime);
  const when = eventWhen(start, end);
  const problem = eventTimeProblem(start, end);
  const venue = text(event.venueName);
  const address = text(event.address);
  const map = webLink(event.mapUrl);
  const notes = text(event.notes);
  const missing = 'text-gray-400 italic';

  return (
    <div className="mt-2 space-y-2">
      <dl className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-gray-400">When</dt>
        <dd className="text-gray-700 min-w-0">
          {when ?? <span className={missing}>No time set yet</span>}
          {problem && (
            <span role="alert" className="block mt-0.5 text-amber-700 font-medium">⚠ {problem}</span>
          )}
        </dd>

        <dt className="text-gray-400">Where</dt>
        <dd className="text-gray-700 min-w-0">
          {venue || address ? (
            <>
              {venue && <span className="block">{venue}</span>}
              {address && <span className="block text-gray-500">{address}</span>}
            </>
          ) : (
            <span className={missing}>No venue set yet</span>
          )}
        </dd>

        <dt className="text-gray-400">Map</dt>
        <dd className="min-w-0">
          {map ? (
            <a href={map} target="_blank" rel="noopener noreferrer" className="text-gray-700 underline underline-offset-2 hover:text-gray-900">
              Open map
            </a>
          ) : text(event.mapUrl) ? (
            <span className="text-amber-700">Not a web link: {text(event.mapUrl)}</span>
          ) : (
            <span className={missing}>No map link</span>
          )}
        </dd>

        {notes && (
          <>
            <dt className="text-gray-400">Notes</dt>
            <dd className="text-gray-700 min-w-0 whitespace-pre-line line-clamp-3">{notes}</dd>
          </>
        )}
      </dl>

      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className={`px-2 py-0.5 rounded ${event.showOnHomepage ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
          {event.showOnHomepage ? 'Shown on homepage' : 'Not on homepage'}
        </span>
        <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-500">Display order {Number(event.displayOrder) || 0}</span>
      </div>
    </div>
  );
}
