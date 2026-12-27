import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { ClipPlayer } from '@/components/useClipPlayer';
import type { Segment } from '@/lib/book/types';
import { pieceClip } from '@/lib/clip';
import { CLIP_PAD_MS } from '@/lib/config';

/** A sentence of the second reading that is on no page. The first one only: the next one takes its place. */
export function ExtraSentence({ sentence, durationMs, player, onAdd }: {
  sentence: Segment; durationMs: number; player: ClipPlayer; onAdd: (piece: { startMs: number; endMs: number }) => void;
}) {
  const startMs = Math.max(0, sentence.startMs - CLIP_PAD_MS);
  const endMs = Math.min(durationMs, sentence.endMs + CLIP_PAD_MS);
  return (
    <div className="space-y-2">
      <p>IRIS 5 also read a sentence that is not in your book.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => player.play(pieceClip(startMs, endMs, 'the sentence'))}><Icon name="play" className="size-[18px]" />Play it</Button>
        <Button onClick={() => onAdd({ startMs, endMs })}><Icon name="plus" className="size-[18px]" />Add it as a page</Button>
      </div>
    </div>
  );
}
