# Phase 3 Trim Speed Test Log

## FFmpeg Command

```bash
ffmpeg -y -ss 00:00:01 -t 5 -i input/scene-1.mp4 -map 0:v:0 -map 0:a? -c:v libx264 -preset veryfast -crf 23 -r 24 -c:a aac output/phase-03-trim-speed-test.mp4
```

## Execution Time

- `0.767 seconds`

## Validation Result

- Output created successfully: `yes`
- Duration: `5.0s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream remaining: `no`
- MCP validation: `PASS`
- ffprobe validation: `PASS`

