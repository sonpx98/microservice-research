import type { Metadata } from 'next';
import { Library } from '@/components/library';

export const metadata: Metadata = { title: 'Listening' };

export default async function ListeningPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const { level } = await searchParams;
  return <Library kind="listening" level={level} />;
}
