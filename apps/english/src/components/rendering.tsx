'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Shown until the audio service has rendered the scene; looks again every few seconds. */
export function Rendering() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <div role="status" className="rounded-lg border border-dashed p-8">
      <p className="font-semibold">The voices for this scene are still being recorded.</p>
      <p className="mt-1 text-muted-foreground">It takes about half a minute per scene. This page updates by itself.</p>
    </div>
  );
}
