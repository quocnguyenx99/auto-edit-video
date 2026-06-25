# Agent Video Studio Pro

Real local video workflow app for `D:\Workspace\Video_Agent\video-agent-poc`.

## Apps

- API: `D:\Workspace\Video_Agent\video-agent-poc\apps\video-studio-api`
- UI: `D:\Workspace\Video_Agent\video-agent-poc\apps\video-studio-ui`

## Install

### API

```bash
cd apps/video-studio-api
npm install
npm run dev
```

Runs at:

```txt
http://localhost:4000
```

### UI

```bash
cd apps/video-studio-ui
npm install
npm run dev
```

Default Vite URL:

```txt
http://localhost:5173
```

Optional API base override:

```txt
VITE_API_BASE=http://localhost:4000
```

## Demo Flow

```txt
1. Put scene videos into ./input
2. Start the API
3. Start the UI
4. Open the Studio page
5. Click Scan Input
6. Configure Auto Flow options
7. Click Run Auto Flow
8. Watch progress in Job Console
9. Preview final video and inspect reports/artifacts
```

## Implemented Backend

- `GET /api/health`
- `GET /api/project/summary`
- `GET /api/scenes`
- `POST /api/scenes/upload`
- `GET /api/videos`
- `GET /api/video/file?path=`
- `GET /api/artifacts`
- `GET /api/artifacts/read?path=`
- `GET /api/subtitles`
- `POST /api/subtitles/save`
- `POST /api/actions/trim`
- `POST /api/actions/prepare`
- `POST /api/actions/merge`
- `POST /api/actions/speed`
- `POST /api/actions/transcribe`
- `POST /api/actions/burn-subtitle`
- `POST /api/actions/watermark-text`
- `POST /api/actions/extract-frames`
- `POST /api/actions/qc`
- `POST /api/workflow/run-auto-flow`
- `GET /api/jobs/:jobId`

## Notes

- FFmpeg render/edit is the primary execution path.
- `mcp-video video-ai-transcribe` is used for subtitle transcription.
- All render steps use `-map 0:v:0 -map 0:a?` to avoid attached-picture MJPEG streams from source media.
- Auto Flow creates versioned outputs under `./output/auto-flow-{timestamp}/`.

## Current Gaps

- The Studio route is the main working surface.
- Extra nav routes exist, but they currently act as extension placeholders rather than fully separate feature pages.
- Upload flow exists in the API, but the current UI uses scan-first workflow.
