import 'server-only';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { Listening, Reading, Score, Take, Timeline } from './types';

// Everything is a file under one folder on the user's machine; there is no database.
const DATA = process.env.DATA_DIR || join(homedir(), 'personal/english-data');
const lessonDir = (slug: string) => join(DATA, 'lessons', slug);
const takesDir = (slug: string) => join(DATA, 'recordings', slug);

/** Slugs and ids come from URLs and become paths, so nothing but these characters gets through. */
export const isSafeName = (name: string) => /^[a-z0-9-]{1,80}$/.test(name);

async function json<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function names(dir: string) {
  try {
    return await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** Write beside the target, then swap, so a crash never leaves half a file. */
async function writeJson(path: string, data: unknown) {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, path);
}

export async function slugs() {
  return (await names(join(DATA, 'lessons'))).filter(isSafeName).sort();
}

export const getReading = (slug: string) =>
  isSafeName(slug) ? json<Reading>(join(lessonDir(slug), 'reading.json')) : Promise.resolve(null);
export const getListening = (slug: string) =>
  isSafeName(slug) ? json<Listening>(join(lessonDir(slug), 'listening.json')) : Promise.resolve(null);
export const getTimeline = (slug: string) =>
  isSafeName(slug) ? json<Timeline>(join(lessonDir(slug), 'audio', 'timeline.json')) : Promise.resolve(null);

export async function getTakes(slug: string): Promise<Take[]> {
  if (!isSafeName(slug)) return [];
  const files = (await names(takesDir(slug))).filter((f) => f.endsWith('.json'));
  const takes = await Promise.all(files.map((f) => json<Take>(join(takesDir(slug), f))));
  return takes.filter((t) => t !== null).sort((a, b) => b.at.localeCompare(a.at));
}

export async function saveTake(slug: string, audio: Buffer, extension: 'webm' | 'mp4', meta: Pick<Take, 'from' | 'rate' | 'seconds'>) {
  const at = new Date().toISOString();
  const id = `${at.slice(0, 19).replace(/[^0-9]/g, '')}-${crypto.randomUUID().slice(0, 4)}`;
  const take: Take = { id, file: `${id}.${extension}`, at, ...meta };
  await mkdir(takesDir(slug), { recursive: true });
  await writeFile(join(takesDir(slug), take.file), audio);
  await writeJson(join(takesDir(slug), `${id}.json`), take);
  return take;
}

export async function getTake(slug: string, id: string) {
  return isSafeName(slug) && isSafeName(id) ? json<Take>(join(takesDir(slug), `${id}.json`)) : null;
}

export const takePath = (slug: string, take: Take) => join(takesDir(slug), take.file);
export const mediaPath = (slug: string, file: string) => join(lessonDir(slug), 'audio', file);

export async function deleteTake(slug: string, take: Take) {
  await rm(join(takesDir(slug), `${take.id}.json`), { force: true });
  await rm(takePath(slug, take), { force: true });
}

const progressFile = join(DATA, 'progress.json');
export const getProgress = async () => (await json<Record<string, Score>>(progressFile)) ?? {};

let queue: Promise<unknown> = Promise.resolve();
/** One writer at a time: each save re-reads the file, so two quick ones cannot drop each other. */
export function saveScore(key: string, score: number, total: number) {
  const run = queue.then(async () => {
    const all = await getProgress();
    all[key] = { score, total, at: new Date().toISOString() };
    await writeJson(progressFile, all);
  });
  queue = run.catch(() => {});
  return run;
}

/** Send an audio file, honouring Range: without it browsers cannot seek. */
export async function sendAudio(request: Request, path: string, type: string) {
  const info = await stat(path).catch(() => null);
  if (!info) return new Response('Not found', { status: 404 });
  const headers = new Headers({
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-cache',
    ETag: `"${info.size}-${Math.floor(info.mtimeMs)}"`,
  });
  let start = 0;
  let end = info.size - 1;
  let status = 200;
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, info.size - Number(range[2]));
    }
    if (start > end) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
    }
    status = 206;
    headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
  return new Response(body, { status, headers });
}

/** Writes come only from our own pages; another site open in the same browser must not reach them. */
export const isOwnPage = (request: Request) => (request.headers.get('sec-fetch-site') ?? 'same-origin') === 'same-origin';
