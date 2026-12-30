import { isSafeName, mediaPath, sendAudio } from '@/lib/store';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params;
  if (!isSafeName(slug) || !['scene.mp3', 'clean.mp3'].includes(file)) return new Response('Not found', { status: 404 });
  return sendAudio(request, mediaPath(slug, file), 'audio/mpeg');
}
