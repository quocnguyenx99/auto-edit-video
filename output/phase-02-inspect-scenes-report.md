# Phase 2 Inspect Scenes Report

Status: `PASS_WITH_WARNING`

Project: `video-agent-poc`  
Phase: `phase-02-inspect-scenes`  
Input pattern: `./input/scene-*.mp4`

## Overview

- Total expected scenes: `8`
- Total existing scenes: `3`
- Missing scenes: `scene-4.mp4`, `scene-5.mp4`, `scene-6.mp4`, `scene-7.mp4`, `scene-8.mp4`
- Total duration if concatenating existing scenes: `30.125001s` (`~30.13s`)

## Per-scene Table

| Scene | File | Exists | Duration (s) | Resolution | Display Resolution | Main FPS | MCP Detailed FPS | Video Codec | Audio Codec | Audio Sample Rate | Has Audio | Rotation | Aspect Ratio | Bitrate | Stream Layout | Warnings | Needs Resize/Canvas |
| --- | --- | --- | ---: | --- | --- | ---: | ---: | --- | --- | ---: | --- | ---: | --- | ---: | --- | --- | --- |
| 1 | `./input/scene-1.mp4` | Yes | 10.041667 | 720x1264 | 720x1264 | 24 | 90000 | h264 | aac | 48000 | Yes | 0 | 45:79 | 9285658 | video(h264) + audio(aac) + attached_pic(mjpeg) | MCP detailed FPS is abnormal due to attached picture stream; real main video FPS is 24 via ffprobe | No |
| 2 | `./input/scene-2.mp4` | Yes | 10.041667 | 720x1264 | 720x1264 | 24 | 90000 | h264 | aac | 48000 | Yes | 0 | 45:79 | 7610857 | video(h264) + audio(aac) + attached_pic(mjpeg) | MCP detailed FPS is abnormal due to attached picture stream; real main video FPS is 24 via ffprobe | No |
| 3 | `./input/scene-3.mp4` | Yes | 10.041667 | 400x736 | 400x736 | 24 | 90000 | h264 | aac | 48000 | Yes | 0 | 25:46 | 2552839 | video(h264) + audio(aac) + attached_pic(mjpeg) | MCP detailed FPS is abnormal due to attached picture stream; real main video FPS is 24 via ffprobe | Yes |
| 4 | `./input/scene-4.mp4` | No | - | - | - | - | - | - | - | - | - | - | - | - | - | Missing file | - |
| 5 | `./input/scene-5.mp4` | No | - | - | - | - | - | - | - | - | - | - | - | - | - | Missing file | - |
| 6 | `./input/scene-6.mp4` | No | - | - | - | - | - | - | - | - | - | - | - | - | - | Missing file | - |
| 7 | `./input/scene-7.mp4` | No | - | - | - | - | - | - | - | - | - | - | - | - | - | Missing file | - |
| 8 | `./input/scene-8.mp4` | No | - | - | - | - | - | - | - | - | - | - | - | - | - | Missing file | - |

## Stream Inspection

### scene-1

- Main video stream: stream `0`, `h264`, `720x1264`, `24/1 fps`, `9081700 bps`
- Audio stream: stream `1`, `aac`, `48000 Hz`, stereo, `128289 bps`
- Attached picture stream: stream `2`, `mjpeg`, `720x1264`, `r_frame_rate=90000/1`, `attached_pic=1`
- Strange streams: none beyond attached picture

### scene-2

- Main video stream: stream `0`, `h264`, `720x1264`, `24/1 fps`, `7410701 bps`
- Audio stream: stream `1`, `aac`, `48000 Hz`, stereo, `128307 bps`
- Attached picture stream: stream `2`, `mjpeg`, `720x1264`, `r_frame_rate=90000/1`, `attached_pic=1`
- Strange streams: none beyond attached picture

### scene-3

- Main video stream: stream `0`, `h264`, `400x736`, `24/1 fps`, `2399254 bps`
- Audio stream: stream `1`, `aac`, `48000 Hz`, stereo, `128099 bps`
- Attached picture stream: stream `2`, `mjpeg`, `400x736`, `r_frame_rate=90000/1`, `attached_pic=1`
- Strange streams: none beyond attached picture

## Cross-scene Comparison

- Different resolution: `scene-3.mp4` differs from `scene-1.mp4` and `scene-2.mp4`
- Different FPS on main video stream: none; all existing scenes are `24 fps`
- Missing audio: none in existing scenes
- Attached picture stream present: `scene-1.mp4`, `scene-2.mp4`, `scene-3.mp4`
- Needs resize/canvas before merge: `scene-3.mp4`

## Warnings / Risks

- Expected sequence `scene-1` to `scene-8` is incomplete; only `scene-1` to `scene-3` exist.
- `video_info_detailed` reports `90000 fps` for all existing scenes, but this is not the real playback FPS.
- The abnormal `90000 fps` comes from the `attached picture` `mjpeg` stream.
- Real FPS for merge decisions should use the main video stream from `ffprobe`, which is `24 fps` for all existing scenes.
- `scene-3.mp4` has different resolution and aspect ratio, so it will require scale plus canvas or an explicit crop policy before merge.

## Scenes Needing Processing Before Merge

- `scene-3.mp4`: upscale/fit to final canvas before merge
- `scene-1.mp4`, `scene-2.mp4`, `scene-3.mp4`: optional remux/transcode path should ignore or strip attached picture stream to avoid FPS mis-detection in later tooling
- `scene-4.mp4` to `scene-8.mp4`: missing inputs must be generated or supplied if the target sequence really requires eight scenes

## Recommended Output

- Final resolution: `720x1264`
- Final FPS: `24`
- Video codec: `h264`
- Audio codec: `aac`
- Audio normalize: `Yes, recommended`
- Subtitle: `No by default`; only create subtitles if there is a product requirement for captions or distribution targets that need them

## Proposed Next Phases

1. Phase 3 trim speed test
2. Phase 4 prepare/normalize scenes
3. Phase 5 merge no subtitle

## Tools Used

- `mcp__mcp_video.video_info`
- `mcp__mcp_video.video_info_detailed`
- `ffprobe -show_streams -show_format -of json`
- PowerShell `Test-Path`
- `rg --files`

