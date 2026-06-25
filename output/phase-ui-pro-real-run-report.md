# Agent Video Studio Pro Implementation Report

## Scope Completed

Implemented a real local web app foundation for `D:\Workspace\Video_Agent\video-agent-poc` with:

- Express + TypeScript backend in `apps/video-studio-api`
- React + Vite + TypeScript + Tailwind UI in `apps/video-studio-ui`
- Real FFmpeg-based prepare, merge, speed, subtitle burn, watermark, frame extract, and QC endpoints
- Real `mcp-video video-ai-transcribe` subtitle generation
- In-memory job runner for Auto Flow with polling-friendly job state

## Files Created

### API

- `apps/video-studio-api/package.json`
- `apps/video-studio-api/tsconfig.json`
- `apps/video-studio-api/src/index.ts`

### UI

- `apps/video-studio-ui/package.json`
- `apps/video-studio-ui/tsconfig.json`
- `apps/video-studio-ui/vite.config.ts`
- `apps/video-studio-ui/postcss.config.js`
- `apps/video-studio-ui/tailwind.config.js`
- `apps/video-studio-ui/index.html`
- `apps/video-studio-ui/src/main.tsx`
- `apps/video-studio-ui/src/App.tsx`
- `apps/video-studio-ui/src/styles.css`
- `apps/video-studio-ui/src/vite-env.d.ts`

### Docs

- `apps/README-video-studio-pro.md`

## Real API Endpoints

- Health: `GET /api/health`
- Summary: `GET /api/project/summary`
- Scenes: `GET /api/scenes`
- Upload: `POST /api/scenes/upload`
- Videos: `GET /api/videos`
- Safe video serve: `GET /api/video/file?path=`
- Artifacts list/read: `GET /api/artifacts`, `GET /api/artifacts/read?path=`
- Subtitles load/save: `GET /api/subtitles`, `POST /api/subtitles/save`
- Actions:
  - `POST /api/actions/trim`
  - `POST /api/actions/prepare`
  - `POST /api/actions/merge`
  - `POST /api/actions/speed`
  - `POST /api/actions/transcribe`
  - `POST /api/actions/burn-subtitle`
  - `POST /api/actions/watermark-text`
  - `POST /api/actions/extract-frames`
  - `POST /api/actions/qc`
- Workflow:
  - `POST /api/workflow/run-auto-flow`
  - `GET /api/jobs/:jobId`

## Auto Flow Behavior

Implemented real execution order:

```txt
Scan -> Inspect -> Prepare -> Merge -> Speed -> Transcribe -> Subtitle Sync -> Burn Subtitle -> Watermark -> QC -> Export
```

Important implementation details:

- FFmpeg render path is used for actual edit/render work.
- `mcp-video video-ai-transcribe` is used only for transcription.
- Render commands map streams with `-map 0:v:0 -map 0:a?`.
- Subtitle burn copies SRT into `./temp` and burns using a relative subtitle path from that working directory.
- Output is versioned under:

```txt
./output/auto-flow-{timestamp}/
```

## UI Status

Working Studio features:

- Storyboard scene panel
- Video preview
- Workflow lanes/timeline summary
- Auto Flow inspector form
- Realtime job polling and log console
- Artifact browser with report preview
- Subtitle editor and save action

Current navigation status:

- `Studio` is the real working page.
- `Workflow`, `Artifacts`, `Subtitles`, and `Settings` routes are present as extension placeholders and not yet full dedicated pages.

## Real Test Results

### 1. Health

Checked via:

```txt
GET http://localhost:4000/api/health
```

Result:

- API OK
- FFmpeg OK
- FFprobe OK
- mcp-video OK
- Node OK

### 2. Scenes

Checked via:

```txt
GET http://localhost:4000/api/scenes
```

Result:

- Detected 3 scenes from `./input`
- Scene 1: `720x1264`, audio present, attached picture warning
- Scene 2: `720x1264`, audio present, attached picture warning
- Scene 3: `400x736`, audio present, attached picture warning

### 3. Auto Flow Real Run

Triggered with:

```json
{
  "inputSource": "scan-input-folder",
  "expectedSceneCount": 8,
  "speed": { "enabled": true, "value": 1.25 },
  "subtitle": {
    "enabled": true,
    "mode": "original-language",
    "sync": true,
    "style": { "fontSize": 34, "marginV": 100, "outline": 2, "shadow": 0 }
  },
  "watermark": { "enabled": false, "type": "text", "text": "Agent Video Studio", "position": "bottom-right", "fontSize": 28, "opacity": 0.65 },
  "qc": { "enabled": true, "extractFrames": true }
}
```

Job result:

- Status: `pass_with_warning`
- Warning reason: expected 8 scenes but only found 3
- Final video:
  - `output/auto-flow-20260625-063529/final/final.mp4`
  - `720x1264`
  - `24 fps`
  - `h264`
  - `aac`
  - audio present
  - no attached picture stream
- Report:
  - `output/auto-flow-20260625-063529/reports/auto-flow-report.md`
- Log:
  - `output/auto-flow-20260625-063529/logs/auto-flow-log.md`
- Timeline:
  - `output/auto-flow-20260625-063529/timeline.json`

Observed executed phases:

- Scan
- Inspect
- Prepare
- Merge
- Speed
- Transcribe
- Subtitle Sync
- Burn Subtitle
- QC
- Export

### 4. UI Startup

Checked:

- API dev server started successfully
- UI dev server responded with HTTP `200`

## Produced Output From This Run

- `output/auto-flow-20260625-063529/final/final.mp4`
- `output/auto-flow-20260625-063529/final/final-with-subtitle.mp4`
- `output/auto-flow-20260625-063529/subtitles/auto-subtitle.srt`
- `output/auto-flow-20260625-063529/subtitles/auto-subtitle-synced.srt`
- `output/auto-flow-20260625-063529/reports/inspect-scenes-metadata.json`
- `output/auto-flow-20260625-063529/reports/auto-flow-report.md`
- `output/auto-flow-20260625-063529/logs/auto-flow-log.md`
- `output/auto-flow-20260625-063529/timeline.json`

## Known Limitations

- Multi-page UI structure is only partially implemented; the Studio page is the main operational surface.
- UI upload flow is not yet wired even though the backend upload endpoint exists.
- Subtitle sync currently copies the transcript as-is because transcription is already performed after speed in the current flow.
- Watermark endpoint is implemented but was not exercised in the main acceptance run.
- No persistent job store yet; jobs are in memory only.

## How To Run

### API

```bash
cd apps/video-studio-api
npm install
npm run dev
```

### UI

```bash
cd apps/video-studio-ui
npm install
npm run dev
```
