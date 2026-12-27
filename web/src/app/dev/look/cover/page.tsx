import { notFound } from 'next/navigation';
import CoverProbe from './CoverProbe';

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <CoverProbe />;
}
