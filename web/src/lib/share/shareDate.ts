/** The day a share ends, in the time zone of the machine this runs on. Call it in the browser only. */
export const formatShareDate = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
