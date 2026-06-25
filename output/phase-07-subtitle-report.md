# Phase 7 Auto Subtitle Report

Status: `PASS`

Project: `video-agent-poc`  
Phase: `phase-07-auto-subtitle`

## Input Video

- Selected input: `./output/phase-06-speed-125x.mp4`
- Duration: `24.125s`
- Resolution: `720x1264`
- FPS: `24`
- Audio present: `yes`

## Transcription

- Tool used: `mcp-video.video_ai_transcribe`
- Detected language: `en`
- Subtitle file: `./output/phase-07-auto-subtitle.srt`
- Subtitle blocks: `2`
- Empty subtitle: `no`
- Subtitle too short: `no`
- Transcript time: `56.747s`

The subtitle text matches the detected audio language and was not translated.

## Burned Output

- Output video: `./output/phase-07-with-subtitle.mp4`
- Burn execution time: `2.122s`
- Duration: `24.125s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream: `no`

## Notes

- The SRT is sparse, but it is valid and burns cleanly.
- The subtitle timing is based on the sped-up `1.25x` input, which is the correct source for this phase.
- Old subtitles from the non-speed version should not be reused on sped-up video because timestamps would drift.

## Verdict

`PASS`

