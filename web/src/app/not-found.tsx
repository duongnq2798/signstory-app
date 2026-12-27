import type { Metadata } from 'next';
import { TopBar } from '@/components/look/TopBar';
import { ButtonLink } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <Screen>
      <TopBar />
      <h1>This page is not here.</h1>
      <p className="text-lg">The address may have a mistake in it.</p>
      <p><ButtonLink kind="main" href="/">Go to the first page</ButtonLink></p>
    </Screen>
  );
}
