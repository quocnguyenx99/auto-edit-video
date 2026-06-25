# Phase 6 Speed Test Log

## Input

- `./output/phase-05-final-no-subtitle.mp4`

## Input Validation

- Exists: `yes`
- Duration: `30.145996s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`

## 1.25x Speed

- Output: `./output/phase-06-speed-125x.mp4`
- FFmpeg command:

```bash
ffmpeg -y -i ./output/phase-05-final-no-subtitle.mp4 -vf setpts=PTS/1.25,fps=24 -af atempo=1.25 -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac ./output/phase-06-speed-125x.mp4
```

- Execution time: `2.249s`
- Validation: `PASS`
- Duration: `24.125s`
- Expected duration: `~24.12s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream remaining: `no`

## 1.5x Speed

- Output: `./output/phase-06-speed-150x.mp4`
- FFmpeg command:

```bash
ffmpeg -y -i ./output/phase-05-final-no-subtitle.mp4 -vf setpts=PTS/1.5,fps=24 -af atempo=1.5 -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac ./output/phase-06-speed-150x.mp4
```

- Execution time: `2.020s`
- Validation: `PASS`
- Duration: `20.083333s`
- Expected duration: `~20.10s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream remaining: `no`

