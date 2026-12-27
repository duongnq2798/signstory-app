import { Button } from './ui/Button';
import { Notice } from './ui/Notice';

/** Read aloud only when a save fails: a status here would speak after every pause in the typing. */
export function SaveStatus({ saving, saveError, onRetry }: { saving: boolean; saveError: string | null; onRetry: () => void }) {
  if (saveError) {
    return (
      <Notice tone="problem" role="alert" className="w-full">
        <p>{saveError}</p>
        <Button onClick={onRetry}>Try saving again</Button>
      </Notice>
    );
  }
  return <p className="text-soft">{saving ? 'Saving…' : 'Saved on this device.'}</p>;
}
