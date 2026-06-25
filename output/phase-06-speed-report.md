# Phase 6 Speed Test Report

Status: `PASS`

Project: `video-agent-poc`  
Phase: `phase-06-speed-test`

## Input Metadata

- Duration: `30.145996s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`

## Output Metadata

### 1.25x

- Duration: `24.125s`
- Expected duration: `~24.12s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream: `no`
- Execution time: `2.249s`
- Validation: `PASS`

### 1.5x

- Duration: `20.083333s`
- Expected duration: `~20.10s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream: `no`
- Execution time: `2.020s`
- Validation: `PASS`

## Comparison

- 1.25x is closer to natural speech pacing and is usually easier to follow.
- 1.5x is shorter, but it is more aggressive and less comfortable for dialogue-heavy content.
- If subtitles are generated later for a sped-up cut, they should be retranscribed for the sped-up timeline rather than reusing old timestamps.

## Verdict

`PASS`

