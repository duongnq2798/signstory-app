/** The sample signer: a clip that goes through the live pipeline in place of a camera. */
export const SAMPLE = {
  /** The story of the sample book, to watch while IRIS 5 reads it live. */
  clipUrl: '/sample/story.mp4',
  title: 'The Day Rocky Ran Away',
  /** The name of the way in, on every screen that has it. */
  action: 'Try it live with a sample signer',
  /** What the avatar was given to sign. Our team wrote it. */
  story: ['My dog Rocky ran away.', 'We looked for him at Maple Lake.', 'My cousin Thea found him under a bridge.', 'Now Rocky sleeps in my room.'],
  signer: 'a computer-made avatar',
  about: 'No camera needed. A short signed story plays here, and IRIS 5 reads it live. Then you play the student and the teacher.',
};

/** Wherever a sample book is shown. */
export const SAMPLE_BOOK_LABEL = `Sample book. The signer is ${SAMPLE.signer}.`;
/** Under the picture of a book. */
export const SAMPLE_SIGNER = `Sample signer: ${SAMPLE.signer}, not a person.`;
export const SIGNER_NOTE = `The signer is ${SAMPLE.signer}, not a person.`;
export const SAMPLE_NOTE = `Live translation is real. ${SIGNER_NOTE}`;
/** What a screen reader calls the video of a book. */
export const storyVideoLabel = (book: { sample?: true }) => (book.sample ? 'The sample signer' : 'Your signed story');
