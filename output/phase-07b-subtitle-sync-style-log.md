# Phase 7B Subtitle Sync + Style Log

## Inputs

- Video: `./output/phase-06-speed-125x.mp4`
- Subtitle: `./output/phase-07-auto-subtitle.srt`

## Subtitle Blocks

```srt
1
00:00:00,000 --> 00:00:20,240
We move tonight.

2
00:00:20,240 --> 00:00:21,320
The rain won't last forever.
```

## Speech Start Detection

- Method: `ffmpeg silencedetect=noise=-30dB:d=0.2`
- Detected speech start: `0.000s` effectively
- Initial silence detected: `no`
- Timing adjustment applied: `no`

## Timing Sync

- Block 1: `00:00:00,000 --> 00:00:20,240` -> `00:00:00,000 --> 00:00:20,240`
- Block 2: `00:00:20,240 --> 00:00:21,320` -> `00:00:20,240 --> 00:00:21,320`

## Output Subtitle

- Synced subtitle: `./output/phase-07b-auto-subtitle-synced.srt`
- Temp copy: `./temp/phase-07b-sub.srt`
- Subtitle blocks: `2`
- Content changed: `no`

## Burn Style

- FontName: `Arial`
- FontSize: `12`
- PrimaryColour: `white`
- OutlineColour: `black`
- BorderStyle: `1`
- Outline: `2`
- Shadow: `0`
- Alignment: `2`
- MarginV: `100`

## Burn Subtitle

```bash
ffmpeg -y -i ./output/phase-06-speed-125x.mp4 -map 0:v:0 -map 0:a? -vf subtitles=temp/phase-07b-sub.srt:force_style='FontName=Arial,FontSize=12,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=100' -c:v libx264 -preset veryfast -crf 23 -r 24 -pix_fmt yuv420p -c:a copy ./output/phase-07b-with-subtitle-synced-small.mp4
```

- Burn execution time: `2.597s`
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
