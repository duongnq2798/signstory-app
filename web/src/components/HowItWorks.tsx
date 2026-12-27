/* eslint-disable @next/next/no-img-element -- a picture of 9 kB that is served as it is */
import { EXAMPLE_SENTENCE, SAMPLE_LABEL, SAMPLE_PAGES, SIGNER } from '@/lib/sampleBook';
import { markOther } from '@/lib/book/readings';
import { NIDCD } from '@/lib/sources';
import { Marked } from './TwoReadings';
import { Icon } from './ui/Icon';

const [page] = SAMPLE_PAGES;
const two = SAMPLE_PAGES.find((p) => p.task === 'choose');
const marked = two && markOther(two.irisText, two.irisAgain ?? '');
const Draft = () => <span className="how-pencil"><span className="pencil"><span>{page.text}</span></span></span>;
const Done = ({ children }: { children: string }) => <span className="mt-2.5 flex items-center gap-1.5 text-soft"><Icon name="check" className="size-4" />{children}</span>;

/** One strip of four leaves: the clip, the two readings of page 3, and the first sentence with a check mark and in ink. */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="wide how">
      <h2 id="how-title" className="text-[1.75rem]">How it works</h2>
      <p className="how-why">More than 90% of deaf children are born to hearing parents (<a href={NIDCD.href} className="underline underline-offset-4">NIDCD</a>). A SignStory book keeps the signing and the English on one page, so the whole family can read it.</p>
      <ol>
        <li>
          <div>
            <img src={page.still} alt="" width={664} height={498} loading="lazy" />
            <span className="mt-2 block text-sm/snug text-balance">{SIGNER}</span>
          </div>
          <p>1 You sign. IRIS 5 writes the English in pencil.</p>
        </li>
        <li>
          <div aria-hidden><span className="how-label">{SAMPLE_LABEL.draft}</span>{marked ? [marked.first, marked.second].map((parts, i) => <span key={i} className="how-pencil"><span className="pencil"><span><Marked parts={parts} /></span></span></span>) : <Draft />}</div>
          <p>2 IRIS 5 reads your story twice. Where the readings differ, you decide.</p>
        </li>
        <li>
          <div aria-hidden className="how-sheet"><Draft /><Done>Approved</Done></div>
          <p>3 A teacher checks the English, not the signing.</p>
        </li>
        <li>
          <div aria-hidden><span className="how-label">{SAMPLE_LABEL.ours}</span><span className="ink">{EXAMPLE_SENTENCE}</span></div>
          <p>4 You write each page in your own words, in ink. Then your family opens the book.</p>
        </li>
      </ol>
      <p className="how-why">In our test, 11 live runs with clips of Sign-Speak&apos;s avatar, the two readings differed on 19 of the 22 pages that needed a change.</p>
    </section>
  );
}
