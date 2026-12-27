import { SAMPLE } from '@/lib/sample';

/** The visitor plays the student, so they have to know what was signed, also without ASL. */
export const SampleStory = () => <>The avatar signed: “{SAMPLE.story.join(' ')}”</>;

/** On a phone the story stands under the pages. */
export const STORY_ID = 'signed-story';

/** `live`: the avatar signed the story of our team. On a phone a link leads to it, so the picture and the answers stay in the window. */
export function SampleLead({ live }: { live: boolean }) {
  return (
    <>
      You play the student. {live && <span className="max-sm:hidden"><SampleStory /> </span>}
      <span className={live ? 'max-sm:hidden' : undefined}>Did the AI get it right?</span>
      <span className="max-sm:hidden"> You decide.</span>
      {live && <a href={`#${STORY_ID}`} className="py-1.5 font-semibold underline underline-offset-4 sm:hidden">See what was signed</a>}
    </>
  );
}
