# microservice-research

Personal blog + backend, one pnpm workspace.

```
apps/web   Next.js 16 portfolio: blog, knowledge graph + runtime visualizer, security playground  (port 5006)
apps/english  English learning: reading, listening, shadowing with recording  (port 5007, Docker)
apps/api   NestJS: news crawler, english-learning (readings + conversations), Piper TTS   (port 3000)
apps/mcp   stdio MCP server exposing the API as tools for Claude Desktop / Claude Code
packages/theme     design tokens: one contract, themes blueprint (light/dark) and terminal
```

## Run

```bash
pnpm install
pnpm db                 # MongoDB via docker compose
cp apps/api/.env.example apps/api/.env   # set API_KEY
cp apps/web/.env.example apps/web/.env.local
pnpm dev                # every app in parallel
pnpm dev:web            # :5006
pnpm dev:api            # :3000
```

Node 24 (`.nvmrc`).

TTS (optional, needed for conversation audio): `pnpm --filter api setup:tts` installs Piper into `apps/api/tools/`.
Needs `python3` and `lame` (`brew install lame`).

## English app

```bash
pnpm english            # builds and starts it in Docker -> http://localhost:5007
```

Three containers: the site, an audio service that turns lesson scripts into multi-voice scenes with
[Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) (Apache-2.0), and a second voice,
[Chatterbox Nano](https://huggingface.co/ResembleAI/chatterbox-nano) (MIT), for scenes that need feeling and laughter. The first
Nano lesson downloads 2.2 GB of models into the data folder; after that everything is offline. Lessons,
audio, scores and voice recordings are plain files in `~/personal/english-data`; set `ENGLISH_DATA_DIR` to move them.
Writing new lessons: [apps/english/docs/lesson-format.md](apps/english/docs/lesson-format.md).

## API (prefix `/api`)

| Route | Auth | Notes |
|---|---|---|
| `GET /news`, `/news/tags`, `/news/:id` | – | paginated, `?q=&tag=&page=&limit=` |
| `POST /news/crawl` | `x-api-key` | also runs on `CRAWLER_CRON` (default 01:00 UTC) |
| `GET /readings`, `/readings/:id` | – | `?level=&topic=&q=&page=&limit=` |
| `POST /readings` | `x-api-key` | body `{ title, content, level, topic, quizzes? }` |
| `GET /conversation`, `/:id`, `/:id/audio/:line`, `/:id/audio-status` | – | |
| `POST /conversation` | `x-api-key` | body `{ topic, difficulty?, dialogue: [{ speaker, text }] }`; Piper audio per line |
| `POST /conversation/:id/regenerate-audio`, `/regenerate-all-audio` | `x-api-key` | |
| `POST /tts/generate` (wav stream), `/tts/generate-buffer?format=mp3` | – | body `{ text, model? }` |
| `GET /health` | – | |

## Content generation via MCP

No AI provider is wired in. The model runs in your MCP client (Claude Desktop, Claude Code, ...) and
pushes content through `apps/mcp`, a stdio server wrapping the API.

```bash
pnpm --filter mcp build
```

Claude Desktop `claude_desktop_config.json` / Claude Code `.mcp.json`:

```json
{
  "mcpServers": {
    "pika": {
      "command": "node",
      "args": ["/absolute/path/microservice-research/apps/mcp/dist/index.js"],
      "env": { "API_URL": "http://127.0.0.1:3000/api", "API_KEY": "<same as apps/api .env>" }
    }
  }
}
```

Tools: `list_readings`, `get_reading`, `create_reading`, `list_conversations`, `get_conversation`,
`create_conversation`, `list_news`, `get_news`, `text_to_speech` (writes mp3 to `TTS_OUTPUT_DIR`, default
`~/Downloads`). Write tools send `x-api-key`; `create_conversation` is slow because Piper renders every line.

## Deploy

- `apps/web` → Vercel (`apps/web/vercel.json`).
- `apps/api` → any Docker host: `docker compose up -d` (image bundles Piper + two voice models).
