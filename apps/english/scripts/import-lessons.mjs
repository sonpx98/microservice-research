#!/usr/bin/env node
// Turns lesson scripts (plain text, format in ../docs/lesson-format.md) into JSON in the data folder.
//   node scripts/import-lessons.mjs file.txt [...]      validate and write
//   node scripts/import-lessons.mjs --check file.txt    validate only
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DATA = process.env.ENGLISH_DATA_DIR || join(homedir(), 'personal/english-data');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const WORDS = { A1: [80, 260], A2: [150, 340], B1: [230, 480], B2: [300, 620], C1: [380, 800], C2: [400, 1000] };

// Names the renderer knows, read from its source so the two never drift.
const scenes = readFileSync(new URL('../audio/scenes.py', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../audio/Dockerfile', import.meta.url), 'utf8');
const keysOf = (name) => {
  const body = scenes.split(`\n${name} = {`)[1].split('\n}')[0];
  return new Set([...body.matchAll(/"([a-z_]+)": ?(?:\(|lambda|[a-z])/g)].map((m) => m[1]));
};
const PLACES = keysOf('PLACES');
const SFX = keysOf('SFX');
const VIA = new Set(['phone', 'pa', 'radio', 'far']);
const ENGINES = new Set([undefined, 'kokoro', 'nano']);
const MOODS = new Set([undefined, 'lively', 'calm']);
// Sounds Nano can make. Kept out of the text that people read.
const SOUNDS = /\s*\[(laugh|chuckle|sigh|gasp|groan|sniff|cough|clear throat|shush)\]/g;
const VOICES = new Set(dockerfile.match(/\b[ab][fm]_[a-z]+\b/g));

const parts = (s) => s.split('||').map((x) => x.trim());
const options = (s) => Object.fromEntries((s ?? '').split(/[\s,]+/).filter(Boolean).map((p) => p.split('=')));

function parseQuiz(line) {
  const [question, ...rest] = parts(line);
  const explain = rest.at(-1).startsWith('>') ? rest.pop().slice(1).trim() : undefined;
  // Authors drift towards one position for the right answer, so shuffle, the same way on every import.
  const rank = (o) => createHash('sha1').update(question + o.replace(/^\*/, '')).digest('hex');
  const shuffled = rest.toSorted((a, b) => (rank(a) < rank(b) ? -1 : 1));
  return { question, options: shuffled.map((o) => o.replace(/^\*/, '').trim()), answer: shuffled.findIndex((o) => o.startsWith('*')), explain };
}

function parse(text) {
  const lessons = [];
  let reading, listening, part;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('@@')) {
      const [slug, level, topic, title, summary] = parts(line.slice(2));
      reading = { level, topic, title, summary, paragraphs: [], grammar: [], vocab: [], natural: [], quiz: [] };
      listening = undefined;
      part = reading;
      lessons.push({ slug, reading, get listening() { return this._l; }, set listening(v) { this._l = v; } });
    } else if (line.startsWith('@listen')) {
      const [title, place, where, summary, opts] = parts(line.slice(7));
      const { engine } = options(opts);
      listening = { ...(engine && { engine }), level: reading.level, topic: reading.topic, title, scene: { place, where, summary }, cast: {}, lines: [], phrases: [], quiz: [] };
      part = lessons.at(-1).listening = listening;
    } else if (line.startsWith('#g ')) {
      const [point, quote, explain] = parts(line.slice(3));
      reading.grammar.push({ point, quote, explain });
    } else if (line.startsWith('#v ')) {
      const [inText, word, meaning] = parts(line.slice(3));
      reading.vocab.push({ inText, word, meaning });
    } else if (line.startsWith('#n ')) {
      const [written, spoken, note] = parts(line.slice(3));
      reading.natural.push({ written, spoken, note });
    } else if (line.startsWith('#p ')) {
      const [phrase, meaning] = parts(line.slice(3));
      listening.phrases.push({ phrase, meaning });
    } else if (line.startsWith('#c ')) {
      const [id, name, role, voice, opts] = parts(line.slice(3));
      const { pace, via, mood } = options(opts);
      listening.cast[id] = { name, role, voice, ...(mood && { mood }), ...(pace && { pace: Number(pace) }), ...(via && { via }) };
    } else if (line.startsWith('#q ')) {
      part.quiz.push(parseQuiz(line.slice(3)));
    } else if (part === reading) {
      reading.paragraphs.push(line);
    } else if (line.startsWith('*')) {
      listening.lines.push({ sfx: line.slice(1) });
    } else {
      const m = line.match(/^(\w+)(?:\[([^\]]*)\])?: (.+)$/);
      if (!m) throw new Error(`cannot read line: ${line}`);
      const { gap, pace, via } = options(m[2]);
      const text = m[3].replace(SOUNDS, '').trim();
      listening.lines.push({ who: m[1], text, ...(text !== m[3] && { say: m[3] }), ...(gap && { gap: Number(gap) }), ...(pace && { pace: Number(pace) }), ...(via && { via }) });
    }
  }
  return lessons.map(({ slug, reading: r, listening: l }) => ({ slug, reading: r, listening: l }));
}

function check({ slug, reading: r, listening: l }) {
  const bad = [];
  const need = (ok, message) => ok || bad.push(message);
  need(/^[a-z0-9-]{3,60}$/.test(slug), 'slug must be lowercase words and dashes');
  need(LEVELS.includes(r.level), `level ${r.level}`);
  need(r.topic && r.title && r.summary, 'topic, title and summary are required');
  const text = r.paragraphs.join('\n');
  const count = text.split(/\s+/).length;
  const [min, max] = WORDS[r.level] ?? [0, 1e9];
  need(count >= min && count <= max, `${count} words, expected ${min}-${max} at ${r.level}`);
  need(r.grammar.length >= 2 && r.vocab.length >= 6 && r.natural.length >= 2, 'needs 2+ grammar, 6+ vocab, 2+ natural');
  for (const g of r.grammar) need(g.explain && text.includes(g.quote), `grammar quote not in text: ${g.quote}`);
  for (const v of r.vocab) need(v.meaning && new RegExp(`(?<![\\w])${v.inText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`).test(text), `vocab not in text: ${v.inText}`);
  for (const n of r.natural) need(n.written && n.spoken && n.note, 'natural needs three parts');
  need(l, 'no @listen part');
  if (l) {
    need(PLACES.has(l.scene.place), `unknown place ${l.scene.place}`);
    need(l.scene.where && l.scene.summary, 'scene needs where and summary');
    need(ENGINES.has(l.engine), `unknown engine ${l.engine}`);
    need(l.lines.filter((x) => x.who).length >= 12, 'script needs 12+ lines');
    need(l.phrases.length >= 4, 'needs 4+ phrases');
    const said = l.lines.map((x) => x.text ?? '').join(' ').toLowerCase();
    for (const p of l.phrases) need(p.meaning && said.includes(p.phrase.toLowerCase()), `phrase not in script: ${p.phrase}`);
    const voices = Object.values(l.cast).map((c) => c.voice);
    need(voices.length >= 2 && new Set(voices).size === voices.length, 'needs 2+ people, each with a different voice');
    for (const c of Object.values(l.cast)) need(VOICES.has(c.voice) && (!c.via || VIA.has(c.via)) && MOODS.has(c.mood) && c.role, `cast ${c.name}: voice ${c.voice} via ${c.via}`);
    for (const x of l.lines) need(x.sfx ? SFX.has(x.sfx) : l.cast[x.who] && (!x.via || VIA.has(x.via)), `bad line ${JSON.stringify(x)}`);
    for (const x of l.lines) need(!x.text?.includes('['), `unknown sound in: ${x.text}`);
    for (const id of Object.keys(l.cast)) need(l.lines.some((x) => x.who === id), `${id} never speaks`);
  }
  for (const q of [...r.quiz, ...(l?.quiz ?? [])]) need(q.options.length >= 3 && q.answer >= 0 && q.explain, `quiz: ${q.question}`);
  need(r.quiz.length >= 3 && (l?.quiz.length ?? 0) >= 3, 'needs 3+ quiz questions on each side');
  return bad;
}

const args = process.argv.slice(2);
const checkOnly = args[0] === '--check';
const lessons = (checkOnly ? args.slice(1) : args).flatMap((f) => parse(readFileSync(f, 'utf8')));
const problems = lessons.flatMap((l) => check(l).map((m) => `${l.slug}: ${m}`));
if (!lessons.length) problems.push('no lessons given');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
if (!checkOnly) {
  for (const { slug, reading, listening } of lessons) {
    const dir = join(DATA, 'lessons', slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'reading.json'), JSON.stringify(reading, null, 2));
    writeFileSync(join(dir, 'listening.json'), JSON.stringify(listening, null, 2));
  }
}
console.log(`${lessons.length} lesson(s) ${checkOnly ? 'valid' : `written to ${DATA}`}`);
