import { notFound } from 'next/navigation';
import SeekProbe from './SeekProbe';

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SeekProbe />;
}
