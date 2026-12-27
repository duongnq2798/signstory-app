import { notFound } from 'next/navigation';
import { ConsentGate } from '@/components/ConsentGate';
import RealtimeDiagnostics from './RealtimeDiagnostics';

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <ConsentGate who="self"><RealtimeDiagnostics /></ConsentGate>;
}
