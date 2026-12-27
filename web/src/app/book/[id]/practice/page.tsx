import { redirect } from 'next/navigation';

/** The old address of Write. */
export default async function PracticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/book/${encodeURIComponent(id)}/write`);
}
