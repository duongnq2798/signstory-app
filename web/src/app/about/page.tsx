import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { HowFar, LINK_DAYS } from '@/components/HowFar';
import { TopBar } from '@/components/look/TopBar';
import { PageLine } from '@/components/PageLine';
import { ButtonLink } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { DOCUMENTS, whatHappens } from '@/lib/consentWords';
import { SAMPLE_LABEL, SAMPLE_PAGES } from '@/lib/sampleBook';
import { NIDCD } from '@/lib/sources';
import './about.css';

export const metadata: Metadata = { title: 'About' };

/** The first page that our team reworded, told in ink too. */
const CHANGED = SAMPLE_PAGES.findIndex((p) => p.task === 'changed');
const OUR_INK = 'We went to Maple Lake to look for Rocky.';

const SOURCES = [
  { title: 'A Curriculum for ASL', href: 'https://files.eric.ed.gov/fulltext/EJ1143232.pdf', by: 'Melissa Herzig, Odyssey, 2017', says: 'One published curriculum works this way: students film a story in ASL, improve it, and then write it in English.' },
  { title: 'U.S. Deaf Community Perspectives on Automatic Sign Language Translation', href: 'https://www.microsoft.com/en-us/research/publication/u-s-deaf-community-perspectives-on-automatic-sign-language-translation/', by: 'Nina Tran, Richard Ladner and Danielle Bragg, 2023', says: 'A survey of Deaf and hard of hearing people in the U.S.: where they might use automatic translation, and what they expect from it.' },
  { title: 'VL2 Storybook Apps', href: 'https://vl2storybookapps.com/', by: 'Motion Light Lab at Gallaudet University', says: 'Storybook apps in ASL and English for children, and a Storybook Creator to make your own.' },
  { title: 'World Around You', href: 'https://www.rit.edu/ntid/news/rit-ntid-multilingual-platform-world-around-you-earns-2022-zero-project-award', by: 'RIT/NTID', says: 'A library of storybooks for deaf children, with signed stories.' },
  NIDCD,
];

/** 44 px to press, and no more room between the lines. */
const LINK = '-my-2.5 inline-block py-2.5 font-semibold underline underline-offset-4';

function Question({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3"><h2>{title}</h2>{children}</section>;
}

export default function AboutPage() {
  const page = SAMPLE_PAGES[CHANGED];
  return (
    <Screen className="about">
      <TopBar />
      <h1>A book you sign and write.</h1>
      <p className="about-lead">A Deaf student signs a story in ASL. IRIS 5 drafts the English in pencil. The student writes each page in ink, and the family opens the book. The signing is the original, and every page plays it.</p>
      <p>{NIDCD.says} (<a href={NIDCD.href} className={LINK}>NIDCD</a>) A SignStory book keeps the signing and the English on one page, so the whole family can read it.</p>

      <Question title="Who made this?">
        <p>SignStory is Duong and Khanh&apos;s entry for The IRIS 5 Hackathon in December 2026. It is for students aged 13 and over. Sign-Speak IRIS 5 drafts the English, and no other AI runs in the app.</p>
      </Question>

      <Question title="Whose English is it?">
        <p>Every line says who wrote it. The two lines in pencil are page {CHANGED + 1} of the sample book. Sign-Speak&apos;s computer-made avatar signs it. Our team took the part of the teacher, and wrote the line in ink for this page.</p>
        <ol className="about-lines">
          <li><PageLine size="list" checked={false} label={SAMPLE_LABEL.draft} line={{ kind: 'pencil', by: 'iris', text: page.irisText }} /></li>
          <li><PageLine size="list" checked label={SAMPLE_LABEL.changed} line={{ kind: 'pencil', by: 'teacher', text: page.text }} /></li>
          <li><PageLine size="list" checked label={SAMPLE_LABEL.ours} line={{ kind: 'ink', text: OUR_INK }} /></li>
        </ol>
        <p>The app never scores or corrects the signing. No AI writes for the student.</p>
      </Question>

      <Question title="Who checks the draft?">
        <p>First the student says whether each page is what they signed. Then a teacher checks the English, not the signing. When the teacher changes a sentence the student has answered, the student is asked again.</p>
        <p>IRIS 5 reads a live story twice. Where the two readings differ, the student says which one they signed. In our test, 11 live runs with clips of Sign-Speak&apos;s avatar, the two readings differed on 19 of the 22 pages that needed a change.</p>
      </Question>

      <Question title="Where does my video go?">
        <ul className="list-disc space-y-2 pl-5">
          {whatHappens('self', false).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <p>You must be 13 or older. If you are under 18, your parent or guardian accepts both documents for you first.</p>
        <p className="flex flex-wrap gap-x-6 gap-y-5 pt-1">{DOCUMENTS.map(({ name, href }) => <a key={href} href={href} className={LINK}>{name}</a>)}</p>
        <HowFar />
      </Question>

      <Question title="How long does a family link work?">
        <p>{LINK_DAYS} days, or until you stop it. Everybody who has the link can open the book, without an account.</p>
      </Question>

      <Question title="What came before, and what are our sources?">
        <ul className="space-y-4">
          {SOURCES.map(({ title, href, by, says }) => (
            <li key={href}>
              <p>{says}</p>
              <p className="flex flex-wrap gap-x-3 text-soft"><a href={href} className={LINK}>{title}</a><span>{by}</span></p>
            </li>
          ))}
        </ul>
      </Question>

      <p className="about-on"><ButtonLink kind="main" href="/#sample-book">Open the sample book</ButtonLink></p>
    </Screen>
  );
}
