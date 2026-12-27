import { MODELS, SHARE_TTL_MS } from '@/lib/config';

export const LINK_DAYS = SHARE_TTL_MS / 86_400_000;

/** Without `how` nothing goes there. */
type Place = { how?: 'stays' | 'passes'; words: string };
const NO: Place = { words: 'No' };
/** The video of a book went there already, when it was read. */
const NOTHING_MORE: Place = { words: 'Nothing more' };
const HERE: Place = { how: 'stays', words: 'Stays in this browser' };
const SIGN_SPEAK: Place = { how: 'stays', words: 'May be kept and used to train its AI' };
const passes = (words: string): Place => ({ how: 'passes', words });

const PLACES = ['This device', 'Sign-Speak', 'Online'];
export const JOURNEYS: { what: string; places: [Place, Place, Place] }[] = [
  { what: 'Live signing', places: [HERE, SIGN_SPEAK, NO] },
  { what: 'Second reading', places: [HERE, SIGN_SPEAK, passes('A copy, deleted after the reading, within about a day at the latest')] },
  { what: 'Uploaded video', places: [HERE, SIGN_SPEAK, passes('A copy, deleted after the translation, within about a day at the latest')] },
  { what: 'Your book', places: [HERE, NOTHING_MORE, NO] },
  { what: 'A shared book', places: [HERE, NOTHING_MORE, passes(`A copy, for ${LINK_DAYS} days or until you stop it`)] },
];

function Dot({ how }: { how: 'stays' | 'passes' }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="how-far-dot">
      <circle cx="8" cy="8" r="7" fill={how === 'stays' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" />
      {how === 'passes' && <path d="M2 9.5 9.5 2M4 13 13 4M7 14.5 14.5 7" stroke="currentColor" strokeWidth="1.5" />}
    </svg>
  );
}

/** A table. On a phone every row is a short list, so the roles are written out: a cell that is no longer a table cell in CSS loses its own. */
export function HowFar() {
  return (
    <div>
      <table role="table" className="how-far">
        <caption>How far a story travels</caption>
        <thead role="rowgroup">
          <tr role="row">
            <td role="cell" />
            {PLACES.map((place) => <th key={place} role="columnheader" scope="col">{place}</th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {JOURNEYS.map(({ what, places }) => (
            <tr key={what} role="row">
              <th role="rowheader" scope="row">{what}</th>
              {places.map((place, i) => (
                <td key={PLACES[i]} role="cell">
                  <span className="how-far-place">{PLACES[i]}</span>
                  <span className="how-far-cell">{place.how && <Dot how={place.how} />}{place.words}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4">
        SignStory uses three models of IRIS 5: <code>{MODELS.final}</code> reads live, <code>{MODELS.interim}</code> writes the first words, and <code>{MODELS.batch}</code> reads the whole video.
      </p>
    </div>
  );
}
