import type { Metadata } from 'next';
import { Library } from '@/components/library';

export const metadata: Metadata = { title: 'Reading' };

export default async function ReadingPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const { level } = await searchParams;
  return <Library kind="reading" level={level} />;
}
