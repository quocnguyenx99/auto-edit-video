# Phase 8 Final QC Report

Status: `PASS`

Project: `video-agent-poc`  
Phase: `phase-08-final-qc`

## Input Video

- Selected input: `./output/phase-07b-with-subtitle-synced-small.mp4`
- Fallback used: `no`

## Metadata

- Duration: `24.125s`
- Resolution: `720x1264`
- FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Audio sample rate: `48000`
- Has audio: `yes`
- Stream count: `2`
- Attached picture stream: `no`
- Bitrate: `2367204`

## Preview Frames

Preview frames exported to: `./output/phase-08-preview-frames/`

- `t001.png` at `00:00:01`
- `t025.png` at `25% duration`
- `t050.png` at `50% duration`
- `t075.png` at `75% duration`
- `tend1.png` at `duration - 1s`
- `sub205.png` at `00:00:20.500` for subtitle visual check

## Subtitle Visual Check

- Subtitle is visible and readable in the sampled subtitle frame.
- Subtitle is not clipped by the frame edge.
- Subtitle placement is centered near the bottom with safe margin.
- Subtitle size is small, matching the requested smaller style.

## Audio / Video Sync Check

- No audio loss detected.
- Video duration and audio duration are close enough for normal playback.
- ffprobe reported `24.125s` overall duration, while audio stream duration is `24.071s`, which is a small muxing difference and not a sync failure.

## Warnings / Risks

- Subtitle size is intentionally small; if readability becomes a concern on smaller displays, `MarginV` or `FontSize` can be increased later.
- The `sub205.png` preview shows the subtitle cleanly, so no immediate corrective action is required.

## Recommended Next Action

- No further render required for QC.
- If this is the final deliverable, proceed to publish/archive.

## Verdict

`PASS`

