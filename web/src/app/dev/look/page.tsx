import { notFound } from 'next/navigation';
import type { Desk } from '@/components/ui/Screen';
import { LookParts } from './LookParts';

const DESKS: Desk[] = ['student', 'teacher', 'family'];

/** Every shared part in every state. /dev/look?desk=student|teacher|family, and ?clip=<address of a video> for a picture of your own. */
export default async function Page({ searchParams }: PageProps<'/dev/look'>) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { desk, clip } = await searchParams;
  return <LookParts desk={DESKS.find((d) => d === desk) ?? 'student'} clip={typeof clip === 'string' ? clip : undefined} />;
}
