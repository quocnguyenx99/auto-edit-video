# Phase 7 Auto Subtitle Log

## Input

- Preferred input: `./output/phase-06-speed-125x.mp4`
- Selected input: `./output/phase-06-speed-125x.mp4`

## Input Validation

- Exists: `yes`
- Duration: `24.125s`
- Resolution: `720x1264`
- FPS: `24`
- Audio present: `yes`

## Transcription

- Tool: `mcp-video.video_ai_transcribe`
- Language detection: `en`
- Transcript timing: `56.747s`
- Output SRT: `./output/phase-07-auto-subtitle.srt`
- Subtitle blocks: `2`
- Empty SRT: `no`
- SRT too short: `no`

## SRT Preview

```srt
1
00:00:00,000 --> 00:00:20,240
We move tonight.

2
00:00:20,240 --> 00:00:21,320
The rain won't last forever.
```

## Burn Subtitle

- Temp SRT copy: `./temp/phase-07-sub.srt`
- FFmpeg command:

```bash
ffmpeg -y -i ./output/phase-06-speed-125x.mp4 -map 0:v:0 -map 0:a? -vf subtitles=temp/phase-07-sub.srt -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a copy ./output/phase-07-with-subtitle.mp4
```

- Execution time: `2.122s`
- Burn result: `PASS`

## Validation

- Output exists: `yes`
- Duration: `24.125s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream remaining: `no`

