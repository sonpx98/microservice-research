import Link from 'next/link';
import { Header } from '@/components/header';

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-5 py-20">
        <h1 className="text-3xl font-extrabold">This lesson isn&apos;t here</h1>
        <p className="mt-3 text-muted-foreground">It may have been renamed or removed from your data folder.</p>
        <Link href="/reading" className="mt-6 inline-block font-semibold text-primary underline underline-offset-4">
          See all lessons
        </Link>
      </main>
    </>
  );
}
