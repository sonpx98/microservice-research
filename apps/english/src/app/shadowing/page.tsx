import type { Metadata } from 'next';
import { Library } from '@/components/library';

export const metadata: Metadata = { title: 'Shadowing' };

export default async function ShadowingPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const { level } = await searchParams;
  return <Library kind="shadowing" level={level} />;
}
