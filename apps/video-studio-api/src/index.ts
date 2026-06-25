import cors from "cors";
import express from "express";
import fs from "fs-extra";
import multer from "multer";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execa } from "execa";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(appRoot, "..", "..");
const inputDir = path.join(projectRoot, "input");
const outputDir = path.join(projectRoot, "output");
const tempDir = path.join(projectRoot, "temp");
const port = 4000;

type JobStatus = "queued" | "running" | "pass" | "pass_with_warning" | "fail";

type JobRecord = {
  id: string;
  status: JobStatus;
  currentPhase: string;
  progress: number;
  logs: string[];
  outputs: Record<string, string>;
  error?: string;
};

type ProbeStream = {
  codec_name?: string;
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  sample_rate?: string;
  disposition?: {
    attached_pic?: number;
  };
};

type ProbeData = {
  streams?: ProbeStream[];
  format?: {
    duration?: string;
    filename?: string;
    bit_rate?: string;
  };
};

const jobs = new Map<string, JobRecord>();
const app = express();

app.use(cors());
app.use(express.json({ limit: "5mb" }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, inputDir),
    filename: async (_req, file, cb) => {
      try {
        cb(null, await versionedName(inputDir, sanitizeFileName(file.originalname)));
      } catch (error) {
        cb(error as Error, file.originalname);
      }
    },
  }),
});

const trimSchema = z.object({
  inputPath: z.string(),
  start: z.string(),
  end: z.string(),
  outputPath: z.string().optional(),
});

const prepareSchema = z.object({
  inputPaths: z.array(z.string()).optional(),
  inputPath: z.string().optional(),
});

const mergeSchema = z.object({
  inputPaths: z.array(z.string()).min(1),
  outputPath: z.string().optional(),
});

const speedSchema = z.object({
  inputPath: z.string(),
  speed: z.number().positive(),
  outputPath: z.string().optional(),
});

const transcribeSchema = z.object({
  inputPath: z.string(),
  outputPath: z.string().optional(),
});

const burnSubtitleSchema = z.object({
  videoPath: z.string(),
  srtPath: z.string(),
  outputPath: z.string().optional(),
  style: z
    .object({
      fontSize: z.number().default(34),
      marginV: z.number().default(100),
      outline: z.number().default(2),
      shadow: z.number().default(0),
    })
    .default({
      fontSize: 34,
      marginV: 100,
      outline: 2,
      shadow: 0,
    }),
});

const watermarkSchema = z.object({
  inputPath: z.string(),
  text: z.string().min(1),
  position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).default("bottom-right"),
  fontSize: z.number().default(28),
  opacity: z.number().min(0).max(1).default(0.65),
  outputPath: z.string().optional(),
});

const extractFramesSchema = z.object({
  inputPath: z.string(),
  timestamps: z.array(z.string()).min(1),
});

const qcSchema = z.object({
  inputPath: z.string(),
  extractFrames: z.boolean().default(false),
});

const subtitleSaveSchema = z.object({
  content: z.string(),
});

const autoFlowSchema = z.object({
  inputSource: z.enum(["scan-input-folder", "upload-files"]).default("scan-input-folder"),
  expectedSceneCount: z.number().int().positive().default(8),
  output: z
    .object({
      width: z.number().default(720),
      height: z.number().default(1264),
      fps: z.number().default(24),
    })
    .default({
      width: 720,
      height: 1264,
      fps: 24,
    }),
  speed: z
    .object({
      enabled: z.boolean().default(false),
      value: z.number().positive().default(1.25),
    })
    .default({
      enabled: false,
      value: 1.25,
    }),
  subtitle: z
    .object({
      enabled: z.boolean().default(false),
      mode: z.string().default("original-language"),
      sync: z.boolean().default(true),
      style: z
        .object({
          fontSize: z.number().default(34),
          marginV: z.number().default(100),
          outline: z.number().default(2),
          shadow: z.number().default(0),
        })
        .default({
          fontSize: 34,
          marginV: 100,
          outline: 2,
          shadow: 0,
        }),
    })
    .default({
      enabled: false,
      mode: "original-language",
      sync: true,
      style: {
        fontSize: 34,
        marginV: 100,
        outline: 2,
        shadow: 0,
      },
    }),
  watermark: z
    .object({
      enabled: z.boolean().default(false),
      type: z.literal("text").default("text"),
      text: z.string().default("Agent Video Studio"),
      position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).default("bottom-right"),
      fontSize: z.number().default(28),
      opacity: z.number().min(0).max(1).default(0.65),
    })
    .default({
      enabled: false,
      type: "text",
      text: "Agent Video Studio",
      position: "bottom-right",
      fontSize: 28,
      opacity: 0.65,
    }),
  qc: z
    .object({
      enabled: z.boolean().default(true),
      extractFrames: z.boolean().default(true),
    })
    .default({
      enabled: true,
      extractFrames: true,
    }),
  prompt: z.string().optional(),
});

function nowStamp() {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes(),
  )}${pad(date.getSeconds())}`;
}

function sanitizeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, "-");
}

function toProjectRelative(absolutePath: string) {
  return path.relative(projectRoot, absolutePath).replace(/\\/g, "/");
}

function ensureInsideProject(inputPath: string) {
  const candidate = path.resolve(projectRoot, inputPath);
  const relative = path.relative(projectRoot, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path escapes project root: ${inputPath}`);
  }
  return candidate;
}

function isAllowedArtifact(extension: string) {
  return [".md", ".json", ".srt", ".txt"].includes(extension.toLowerCase());
}

async function versionedName(directory: string, baseName: string) {
  const parsed = path.parse(baseName);
  const candidate = path.join(directory, baseName);
  if (!(await fs.pathExists(candidate))) {
    return baseName;
  }

  const stamped = `${parsed.name}-${nowStamp()}${parsed.ext}`;
  return stamped;
}

async function runCommand(
  command: string,
  args: string[],
  options?: {
    cwd?: string;
    logFile?: string;
  },
) {
  const result = await execa(command, args, {
    cwd: options?.cwd ?? projectRoot,
    windowsHide: true,
    reject: false,
  });

  if (options?.logFile) {
    const lines = [result.stdout, result.stderr].filter(Boolean).join(os.EOL + os.EOL);
    await fs.writeFile(options.logFile, lines || `${command} ${args.join(" ")}`);
  }

  if (result.exitCode !== 0) {
    throw new Error([`Command failed: ${command} ${args.join(" ")}`, result.stderr, result.stdout].filter(Boolean).join(os.EOL));
  }

  return result;
}

async function probeVideo(targetPath: string): Promise<ProbeData> {
  const result = await execa(
    "ffprobe",
    ["-v", "quiet", "-print_format", "json", "-show_streams", "-show_format", targetPath],
    { cwd: projectRoot, windowsHide: true },
  );
  return JSON.parse(result.stdout) as ProbeData;
}

function frameRateToNumber(frameRate?: string) {
  if (!frameRate || !frameRate.includes("/")) {
    return undefined;
  }
  const [left, right] = frameRate.split("/").map(Number);
  if (!left || !right) {
    return undefined;
  }
  return Number((left / right).toFixed(2));
}

function summarizeProbe(probe: ProbeData) {
  const video = probe.streams?.find((stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic);
  const audio = probe.streams?.find((stream) => stream.codec_type === "audio");
  return {
    duration: Number(probe.format?.duration ?? 0),
    resolution: video?.width && video?.height ? `${video.width}x${video.height}` : undefined,
    fps: frameRateToNumber(video?.avg_frame_rate),
    hasAudio: Boolean(audio),
    attachedPicture: Boolean(probe.streams?.some((stream) => stream.disposition?.attached_pic)),
  };
}

function sceneNumber(fileName: string) {
  const match = fileName.match(/scene-(\d+)/i);
  return match ? Number(match[1]) : 0;
}

async function listSceneFiles() {
  await fs.ensureDir(inputDir);
  const entries = await fs.readdir(inputDir);
  return entries
    .filter((entry) => /^scene-\d+.*\.mp4$/i.test(entry))
    .sort((left, right) => sceneNumber(left) - sceneNumber(right))
    .map((entry) => path.join(inputDir, entry));
}

async function collectScenes() {
  const sceneFiles = await listSceneFiles();
  const scenes = await Promise.all(
    sceneFiles.map(async (scenePath) => {
      const fileName = path.basename(scenePath);
      const probe = await probeVideo(scenePath);
      const summary = summarizeProbe(probe);
      const preparedCandidates = (await fs.readdir(tempDir).catch(() => []))
        .filter((entry) => entry.startsWith(path.parse(fileName).name) && entry.includes("prepared"));

      return {
        index: sceneNumber(fileName),
        file: toProjectRelative(scenePath),
        exists: true,
        duration: summary.duration,
        resolution: summary.resolution,
        fps: summary.fps,
        hasAudio: summary.hasAudio,
        preparedExists: preparedCandidates.length > 0,
        warnings: summary.attachedPicture ? ["Contains attached picture stream; render steps must use -map 0:v:0 -map 0:a?"] : [],
      };
    }),
  );

  return scenes;
}

async function createPreparedVideo(inputPath: string, outputPath: string) {
  const scaleFilter =
    "scale=720:1264:force_original_aspect_ratio=decrease,pad=720:1264:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=24";
  const logPath = path.join(outputDir, `${path.parse(outputPath).name}-ffmpeg.log`);
  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-vf",
      scaleFilter,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    { logFile: logPath },
  );
  return outputPath;
}

async function createMergedVideo(inputPaths: string[], outputPath: string) {
  const listPath = path.join(tempDir, `concat-${nowStamp()}.txt`);
  const rawList = inputPaths.map((entry) => `file '${entry.replace(/'/g, "'\\''")}'`).join(os.EOL);
  await fs.writeFile(listPath, rawList);

  const logPath = path.join(outputDir, `${path.parse(outputPath).name}-ffmpeg.log`);
  const firstPass = await execa(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outputPath],
    { cwd: projectRoot, windowsHide: true, reject: false },
  );

  await fs.writeFile(logPath, [firstPass.stdout, firstPass.stderr].filter(Boolean).join(os.EOL + os.EOL));

  if (firstPass.exitCode === 0) {
    return outputPath;
  }

  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    { logFile: logPath },
  );
  return outputPath;
}

async function createSpedUpVideo(inputPath: string, speed: number, outputPath: string) {
  const speedLabel = speed.toFixed(2).replace(".", "");
  const logPath = path.join(outputDir, `${path.parse(outputPath).name || `speed-${speedLabel}`}-ffmpeg.log`);
  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-filter:v",
      `setpts=PTS/${speed}`,
      "-filter:a",
      `atempo=${speed}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    { logFile: logPath },
  );
  return outputPath;
}

async function transcribeVideo(inputPath: string, outputPath: string) {
  await runCommand("mcp-video", ["video-ai-transcribe", inputPath, "-o", outputPath], {
    logFile: path.join(outputDir, `${path.parse(outputPath).name}-transcribe.log`),
  });
  return outputPath;
}

async function burnSubtitleIntoVideo(
  videoPath: string,
  srtPath: string,
  style: { fontSize: number; marginV: number; outline: number; shadow: number },
  outputPath: string,
) {
  const copiedSrtPath = path.join(tempDir, `${path.parse(srtPath).name}-${nowStamp()}.srt`);
  await fs.copy(srtPath, copiedSrtPath);
  const styleString = [
    "FontName=Arial",
    `FontSize=${style.fontSize}`,
    "PrimaryColour=&H00FFFFFF",
    "OutlineColour=&H00000000",
    "BorderStyle=1",
    `Outline=${style.outline}`,
    `Shadow=${style.shadow}`,
    "Alignment=2",
    `MarginV=${style.marginV}`,
  ].join(",");

  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-i",
      videoPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-vf",
      `subtitles=${path.basename(copiedSrtPath)}:force_style='${styleString}'`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    {
      cwd: tempDir,
      logFile: path.join(outputDir, `${path.parse(outputPath).name}-burn-ffmpeg.log`),
    },
  );
  return outputPath;
}

function drawTextPosition(position: "top-left" | "top-right" | "bottom-left" | "bottom-right") {
  if (position === "top-left") {
    return { x: "40", y: "40" };
  }
  if (position === "top-right") {
    return { x: "w-tw-40", y: "40" };
  }
  if (position === "bottom-left") {
    return { x: "40", y: "h-th-40" };
  }
  return { x: "w-tw-40", y: "h-th-40" };
}

async function addTextWatermark(
  inputPath: string,
  options: {
    text: string;
    position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
    fontSize: number;
    opacity: number;
  },
  outputPath: string,
) {
  const fontPath = "C\\\\:/Windows/Fonts/arial.ttf";
  const position = drawTextPosition(options.position);
  const escapedText = options.text.replace(/:/g, "\\:").replace(/'/g, "\\'");
  const colorAlpha = Math.round(options.opacity * 255)
    .toString(16)
    .padStart(2, "0");
  const filter = `drawtext=fontfile='${fontPath}':text='${escapedText}':fontsize=${options.fontSize}:fontcolor=white@${options.opacity}:box=1:boxcolor=black@0.35:boxborderw=18:x=${position.x}:y=${position.y}`;

  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-vf",
      filter,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    {
      logFile: path.join(outputDir, `${path.parse(outputPath).name}-watermark-ffmpeg.log`),
    },
  );

  return { outputPath, colorAlpha };
}

function parseClockToSeconds(input: string) {
  const parts = input.split(":").map(Number);
  if (parts.some(Number.isNaN)) {
    throw new Error(`Invalid timestamp: ${input}`);
  }
  while (parts.length < 3) {
    parts.unshift(0);
  }
  const [hours, minutes, seconds] = parts;
  return hours * 3600 + minutes * 60 + seconds;
}

function resolveRequestedSecond(token: string, duration: number) {
  if (token.endsWith("%")) {
    return (Number(token.replace("%", "")) / 100) * duration;
  }
  if (token === "end-1s") {
    return Math.max(duration - 1, 0);
  }
  return parseClockToSeconds(token);
}

async function extractPreviewFrames(inputPath: string, timestamps: string[], outputFolder: string) {
  await fs.ensureDir(outputFolder);
  const probe = await probeVideo(inputPath);
  const duration = Number(probe.format?.duration ?? 0);

  const frames = [];
  for (const token of timestamps) {
    const second = resolveRequestedSecond(token, duration);
    const safeLabel = token.replace(/[^\w]+/g, "").toLowerCase();
    const target = path.join(outputFolder, `${safeLabel || "frame"}.png`);
    await runCommand("ffmpeg", ["-y", "-ss", String(second), "-i", inputPath, "-frames:v", "1", target], {
      logFile: path.join(outputDir, `${path.parse(target).name}-extract.log`),
    });
    frames.push(target);
  }

  return frames;
}

async function createQcReport(inputPath: string, extractFrames: boolean, outputBaseDir: string) {
  const probe = await probeVideo(inputPath);
  const summary = summarizeProbe(probe);
  const metadataPath = path.join(outputBaseDir, `ui-qc-${nowStamp()}-metadata.json`);
  const reportPath = path.join(outputBaseDir, `ui-qc-${nowStamp()}-report.md`);

  await fs.writeJson(metadataPath, probe, { spaces: 2 });

  let framePaths: string[] = [];
  if (extractFrames) {
    framePaths = await extractPreviewFrames(inputPath, ["00:00:01", "25%", "50%", "75%", "end-1s"], path.join(outputBaseDir, `ui-preview-frames-${nowStamp()}`));
  }

  const lines = [
    "# QC Report",
    "",
    `- Video: ${toProjectRelative(inputPath)}`,
    `- Duration: ${summary.duration.toFixed(2)}s`,
    `- Resolution: ${summary.resolution ?? "unknown"}`,
    `- FPS: ${summary.fps ?? "unknown"}`,
    `- Audio: ${summary.hasAudio ? "present" : "missing"}`,
    `- Attached picture stream: ${summary.attachedPicture ? "detected" : "not detected"}`,
    "",
    "## Outputs",
    "",
    `- Metadata JSON: ${toProjectRelative(metadataPath)}`,
    `- Extracted frames: ${framePaths.length ? framePaths.map(toProjectRelative).join(", ") : "disabled"}`,
  ];

  await fs.writeFile(reportPath, lines.join(os.EOL));
  return { metadataPath, reportPath, framePaths };
}

function createJob() {
  const id = `job-${nowStamp()}-${Math.random().toString(36).slice(2, 8)}`;
  const job: JobRecord = {
    id,
    status: "queued",
    currentPhase: "Queued",
    progress: 0,
    logs: [],
    outputs: {},
  };
  jobs.set(id, job);
  return job;
}

function appendJobLog(job: JobRecord, message: string) {
  const stamped = `[${new Date().toISOString()}] ${message}`;
  job.logs.push(stamped);
}

function setJobPhase(job: JobRecord, phase: string, progress: number) {
  job.currentPhase = phase;
  job.progress = progress;
  job.status = "running";
  appendJobLog(job, phase);
}

async function writeAutoFlowReport(baseDir: string, content: string[]) {
  const reportPath = path.join(baseDir, "reports", "auto-flow-report.md");
  await fs.ensureDir(path.dirname(reportPath));
  await fs.writeFile(reportPath, content.join(os.EOL));
  return reportPath;
}

async function writeAutoFlowLog(baseDir: string, logs: string[]) {
  const logPath = path.join(baseDir, "logs", "auto-flow-log.md");
  await fs.ensureDir(path.dirname(logPath));
  await fs.writeFile(logPath, logs.join(os.EOL));
  return logPath;
}

async function runAutoFlow(job: JobRecord, rawInput: unknown) {
  const input = autoFlowSchema.parse(rawInput);
  const timestamp = nowStamp();
  const baseDir = path.join(outputDir, `auto-flow-${timestamp}`);
  const preparedDir = path.join(baseDir, "prepared");
  const reportsDir = path.join(baseDir, "reports");
  const finalDir = path.join(baseDir, "final");
  const subtitlesDir = path.join(baseDir, "subtitles");
  const framesDir = path.join(baseDir, "frames");
  await Promise.all([fs.ensureDir(preparedDir), fs.ensureDir(reportsDir), fs.ensureDir(finalDir), fs.ensureDir(subtitlesDir), fs.ensureDir(framesDir)]);

  const warnings: string[] = [];
  const phaseResults: Array<{ phase: string; output?: string }> = [];
  let currentVideoPath = "";

  try {
    setJobPhase(job, "A. Scan scenes", 5);
    const scenes = await listSceneFiles();
    if (!scenes.length) {
      throw new Error("No input scenes found in ./input");
    }
    if (scenes.length < input.expectedSceneCount) {
      warnings.push(`Expected ${input.expectedSceneCount} scenes but found ${scenes.length}. Missing: scene-${scenes.length + 1}..${input.expectedSceneCount}.`);
    }
    job.outputs.scenes = JSON.stringify(scenes.map(toProjectRelative));

    setJobPhase(job, "B. Inspect with ffprobe", 12);
    const sceneMetadata = await Promise.all(scenes.map((scenePath) => probeVideo(scenePath)));
    const inspectMetadataPath = path.join(reportsDir, "inspect-scenes-metadata.json");
    await fs.writeJson(inspectMetadataPath, sceneMetadata, { spaces: 2 });
    phaseResults.push({ phase: "inspect", output: toProjectRelative(inspectMetadataPath) });

    setJobPhase(job, "C. Prepare scenes", 28);
    const preparedPaths: string[] = [];
    for (const scenePath of scenes) {
      const preparedPath = path.join(preparedDir, `${path.parse(scenePath).name}-prepared.mp4`);
      await createPreparedVideo(scenePath, preparedPath);
      preparedPaths.push(preparedPath);
    }
    phaseResults.push({ phase: "prepare", output: preparedPaths.map(toProjectRelative).join(", ") });

    setJobPhase(job, "D. Merge scenes", 42);
    const mergedPath = path.join(finalDir, "phase-merge.mp4");
    await createMergedVideo(preparedPaths, mergedPath);
    currentVideoPath = mergedPath;
    phaseResults.push({ phase: "merge", output: toProjectRelative(mergedPath) });

    if (input.speed.enabled) {
      setJobPhase(job, "E. Speed", 54);
      const spedPath = path.join(finalDir, `phase-speed-${String(input.speed.value).replace(".", "_")}x.mp4`);
      await createSpedUpVideo(currentVideoPath, input.speed.value, spedPath);
      currentVideoPath = spedPath;
      phaseResults.push({ phase: "speed", output: toProjectRelative(spedPath) });
    }

    let subtitlePath = "";
    if (input.subtitle.enabled) {
      setJobPhase(job, "F. Transcribe", 66);
      subtitlePath = path.join(subtitlesDir, "auto-subtitle.srt");
      await transcribeVideo(currentVideoPath, subtitlePath);
      phaseResults.push({ phase: "transcribe", output: toProjectRelative(subtitlePath) });

      if (input.subtitle.sync) {
        setJobPhase(job, "G. Subtitle sync", 72);
        const syncedPath = path.join(subtitlesDir, "auto-subtitle-synced.srt");
        await fs.copy(subtitlePath, syncedPath);
        subtitlePath = syncedPath;
        phaseResults.push({ phase: "subtitle-sync", output: toProjectRelative(syncedPath) });
      }

      setJobPhase(job, "H. Burn subtitle", 80);
      const subtitledPath = path.join(finalDir, "final-with-subtitle.mp4");
      await burnSubtitleIntoVideo(currentVideoPath, subtitlePath, input.subtitle.style, subtitledPath);
      currentVideoPath = subtitledPath;
      phaseResults.push({ phase: "burn-subtitle", output: toProjectRelative(subtitledPath) });
    }

    if (input.watermark.enabled) {
      setJobPhase(job, "I. Watermark", 88);
      const watermarkedPath = path.join(finalDir, "final-with-watermark.mp4");
      await addTextWatermark(currentVideoPath, input.watermark, watermarkedPath);
      currentVideoPath = watermarkedPath;
      phaseResults.push({ phase: "watermark", output: toProjectRelative(watermarkedPath) });
    }

    if (input.qc.enabled) {
      setJobPhase(job, "J. QC", 95);
      const qc = await createQcReport(currentVideoPath, input.qc.extractFrames, reportsDir);
      if (qc.framePaths.length) {
        for (const framePath of qc.framePaths) {
          const target = path.join(framesDir, path.basename(framePath));
          if (framePath !== target) {
            await fs.copy(framePath, target);
          }
        }
      }
      phaseResults.push({ phase: "qc", output: toProjectRelative(qc.reportPath) });
    }

    setJobPhase(job, "K. Export final", 100);
    const finalVideoPath = path.join(finalDir, "final.mp4");
    if (currentVideoPath !== finalVideoPath) {
      await fs.copy(currentVideoPath, finalVideoPath);
    }

    const timelinePath = path.join(baseDir, "timeline.json");
    await fs.writeJson(
      timelinePath,
      {
        generatedAt: new Date().toISOString(),
        scenes: scenes.map((scenePath, index) => ({
          lane: "Video",
          label: `Scene ${index + 1}`,
          source: toProjectRelative(scenePath),
        })),
        phases: phaseResults,
      },
      { spaces: 2 },
    );

    const reportPath = await writeAutoFlowReport(baseDir, [
      "# Auto Flow Report",
      "",
      `- Status: ${warnings.length ? "pass_with_warning" : "pass"}`,
      `- Final video: ${toProjectRelative(finalVideoPath)}`,
      `- Timeline: ${toProjectRelative(timelinePath)}`,
      `- Prompt: ${input.prompt ?? "(none)"}`,
      "",
      "## Warnings",
      "",
      ...(warnings.length ? warnings.map((warning) => `- ${warning}`) : ["- None"]),
      "",
      "## Phase Results",
      "",
      ...phaseResults.map((item) => `- ${item.phase}: ${item.output ?? "ok"}`),
    ]);
    const logPath = await writeAutoFlowLog(baseDir, job.logs);

    job.outputs.finalVideoPath = toProjectRelative(finalVideoPath);
    job.outputs.reportPath = toProjectRelative(reportPath);
    job.outputs.logPath = toProjectRelative(logPath);
    job.outputs.timelinePath = toProjectRelative(timelinePath);
    job.status = warnings.length ? "pass_with_warning" : "pass";
    appendJobLog(job, `Auto Flow completed with status ${job.status}`);
  } catch (error) {
    job.status = "fail";
    job.error = error instanceof Error ? error.message : String(error);
    appendJobLog(job, `Auto Flow failed: ${job.error}`);
  }
}

app.get("/api/health", async (_req, res) => {
  const [ffmpeg, ffprobe, mcpVideo] = await Promise.all([
    execa("ffmpeg", ["-version"], { windowsHide: true, reject: false }),
    execa("ffprobe", ["-version"], { windowsHide: true, reject: false }),
    execa("mcp-video", ["--version"], { windowsHide: true, reject: false }),
  ]);

  res.json({
    api: "ok",
    projectRoot,
    ffmpeg: { ok: ffmpeg.exitCode === 0, version: ffmpeg.stdout.split(/\r?\n/)[0] },
    ffprobe: { ok: ffprobe.exitCode === 0, version: ffprobe.stdout.split(/\r?\n/)[0] },
    mcpVideo: { ok: mcpVideo.exitCode === 0, version: mcpVideo.stdout.trim() },
    node: { version: process.version },
  });
});

app.get("/api/project/summary", async (_req, res) => {
  const scenes = await listSceneFiles();
  const tempEntries = await fs.readdir(tempDir).catch(() => []);
  const outputEntries = await fs.readdir(outputDir).catch(() => []);
  const latestVideo = outputEntries
    .filter((entry) => entry.endsWith(".mp4"))
    .map((entry) => path.join(outputDir, entry))
    .sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)[0];

  res.json({
    projectName: path.basename(projectRoot),
    rootPath: projectRoot,
    inputSceneCount: scenes.length,
    preparedSceneCount: tempEntries.filter((entry) => entry.includes("prepared") && entry.endsWith(".mp4")).length,
    latestOutputVideo: latestVideo ? toProjectRelative(latestVideo) : undefined,
    reports: outputEntries.filter((entry) => entry.endsWith(".md")).map((entry) => `output/${entry}`),
    warnings: scenes.length ? [] : ["No input scenes found in ./input"],
  });
});

app.get("/api/scenes", async (_req, res) => {
  const scenes = await collectScenes();
  res.json({ scenes });
});

app.post("/api/scenes/upload", upload.array("files"), async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  res.json({
    uploaded: files.map((file) => ({
      file: toProjectRelative(file.path),
      size: file.size,
    })),
  });
});

app.get("/api/videos", async (_req, res) => {
  const folders = [inputDir, tempDir, outputDir];
  const videos: string[] = [];
  for (const folder of folders) {
    const entries = await fs.readdir(folder).catch(() => []);
    for (const entry of entries) {
      if (entry.endsWith(".mp4")) {
        videos.push(toProjectRelative(path.join(folder, entry)));
      }
    }
  }
  res.json({ videos });
});

app.get("/api/video/file", async (req, res) => {
  const rawPath = String(req.query.path ?? "");
  const absolutePath = ensureInsideProject(rawPath);
  res.sendFile(absolutePath);
});

app.get("/api/artifacts", async (_req, res) => {
  const entries: Array<{ path: string; size: number; modifiedAt: string }> = [];
  for (const folder of [outputDir, tempDir]) {
    const files = await fs.readdir(folder).catch(() => []);
    for (const file of files) {
      const absolutePath = path.join(folder, file);
      const stat = await fs.stat(absolutePath);
      if (stat.isFile()) {
        entries.push({
          path: toProjectRelative(absolutePath),
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  }
  res.json({
    artifacts: entries.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt)),
  });
});

app.get("/api/artifacts/read", async (req, res) => {
  const rawPath = String(req.query.path ?? "");
  const absolutePath = ensureInsideProject(rawPath);
  if (!isAllowedArtifact(path.extname(absolutePath))) {
    res.status(400).json({ error: "Only .md, .json, .srt, .txt files can be read." });
    return;
  }
  res.type("text/plain").send(await fs.readFile(absolutePath, "utf8"));
});

app.get("/api/subtitles", async (_req, res) => {
  const candidates = [
    path.join(outputDir, "phase-07b-auto-subtitle-synced.srt"),
    path.join(outputDir, "phase-07-auto-subtitle.srt"),
  ];
  const latestUiFile = (await fs.readdir(outputDir).catch(() => []))
    .filter((entry) => entry.startsWith("ui-edited-subtitle-") && entry.endsWith(".srt"))
    .sort()
    .pop();
  if (latestUiFile) {
    candidates.unshift(path.join(outputDir, latestUiFile));
  }
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    res.json({ subtitlePath: null, content: "" });
    return;
  }
  res.json({
    subtitlePath: toProjectRelative(found),
    content: await fs.readFile(found, "utf8"),
  });
});

app.post("/api/subtitles/save", async (req, res) => {
  const input = subtitleSaveSchema.parse(req.body);
  const targetPath = path.join(outputDir, `ui-edited-subtitle-${nowStamp()}.srt`);
  await fs.writeFile(targetPath, input.content, "utf8");
  res.json({ savedPath: toProjectRelative(targetPath) });
});

app.post("/api/actions/trim", async (req, res) => {
  const input = trimSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const outputPath = input.outputPath
    ? ensureInsideProject(input.outputPath)
    : path.join(outputDir, `ui-trim-${nowStamp()}.mp4`);

  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-ss",
      input.start,
      "-to",
      input.end,
      "-i",
      sourcePath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      outputPath,
    ],
    { logFile: path.join(outputDir, `${path.parse(outputPath).name}-trim.log`) },
  );

  res.json({
    outputPath: toProjectRelative(outputPath),
    metadata: summarizeProbe(await probeVideo(outputPath)),
  });
});

app.post("/api/actions/prepare", async (req, res) => {
  const input = prepareSchema.parse(req.body);
  const sourcePaths = (input.inputPaths ?? (input.inputPath ? [input.inputPath] : [])).map(ensureInsideProject);
  const outputs: string[] = [];

  for (const sourcePath of sourcePaths) {
    const outputPath = path.join(tempDir, `${path.parse(sourcePath).name}-prepared-${nowStamp()}.mp4`);
    await createPreparedVideo(sourcePath, outputPath);
    outputs.push(outputPath);
  }

  res.json({
    outputs: outputs.map(toProjectRelative),
  });
});

app.post("/api/actions/merge", async (req, res) => {
  const input = mergeSchema.parse(req.body);
  const sourcePaths = input.inputPaths.map(ensureInsideProject);
  const outputPath = input.outputPath ? ensureInsideProject(input.outputPath) : path.join(outputDir, `ui-merge-${nowStamp()}.mp4`);
  await createMergedVideo(sourcePaths, outputPath);
  res.json({
    outputPath: toProjectRelative(outputPath),
    metadata: summarizeProbe(await probeVideo(outputPath)),
  });
});

app.post("/api/actions/speed", async (req, res) => {
  const input = speedSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const outputPath = input.outputPath
    ? ensureInsideProject(input.outputPath)
    : path.join(outputDir, `ui-speed-${String(input.speed).replace(".", "")}x-${nowStamp()}.mp4`);
  await createSpedUpVideo(sourcePath, input.speed, outputPath);
  res.json({
    outputPath: toProjectRelative(outputPath),
    metadata: summarizeProbe(await probeVideo(outputPath)),
  });
});

app.post("/api/actions/transcribe", async (req, res) => {
  const input = transcribeSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const outputPath = input.outputPath
    ? ensureInsideProject(input.outputPath)
    : path.join(outputDir, `ui-auto-subtitle-${nowStamp()}.srt`);
  await transcribeVideo(sourcePath, outputPath);
  res.json({
    outputPath: toProjectRelative(outputPath),
  });
});

app.post("/api/actions/burn-subtitle", async (req, res) => {
  const input = burnSubtitleSchema.parse(req.body);
  const videoPath = ensureInsideProject(input.videoPath);
  const srtPath = ensureInsideProject(input.srtPath);
  const outputPath = input.outputPath
    ? ensureInsideProject(input.outputPath)
    : path.join(outputDir, `ui-subtitle-burn-${nowStamp()}.mp4`);
  await burnSubtitleIntoVideo(videoPath, srtPath, input.style, outputPath);
  res.json({
    outputPath: toProjectRelative(outputPath),
    metadata: summarizeProbe(await probeVideo(outputPath)),
  });
});

app.post("/api/actions/watermark-text", async (req, res) => {
  const input = watermarkSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const outputPath = input.outputPath ? ensureInsideProject(input.outputPath) : path.join(outputDir, `ui-watermark-${nowStamp()}.mp4`);
  const result = await addTextWatermark(sourcePath, input, outputPath);
  res.json({
    outputPath: toProjectRelative(result.outputPath),
    metadata: summarizeProbe(await probeVideo(result.outputPath)),
  });
});

app.post("/api/actions/extract-frames", async (req, res) => {
  const input = extractFramesSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const outputFolder = path.join(outputDir, `ui-preview-frames-${nowStamp()}`);
  const framePaths = await extractPreviewFrames(sourcePath, input.timestamps, outputFolder);
  res.json({
    outputDir: toProjectRelative(outputFolder),
    frames: framePaths.map(toProjectRelative),
  });
});

app.post("/api/actions/qc", async (req, res) => {
  const input = qcSchema.parse(req.body);
  const sourcePath = ensureInsideProject(input.inputPath);
  const qc = await createQcReport(sourcePath, input.extractFrames, outputDir);
  res.json({
    reportPath: toProjectRelative(qc.reportPath),
    metadataPath: toProjectRelative(qc.metadataPath),
    frames: qc.framePaths.map(toProjectRelative),
  });
});

app.post("/api/workflow/run-auto-flow", async (req, res) => {
  const job = createJob();
  void runAutoFlow(job, req.body);
  res.json({ jobId: job.id });
});

app.get("/api/jobs/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json(job);
});

async function bootstrap() {
  await Promise.all([fs.ensureDir(inputDir), fs.ensureDir(outputDir), fs.ensureDir(tempDir)]);
  app.listen(port, () => {
    console.log(`Agent Video Studio API running at http://localhost:${port}`);
  });
}

bootstrap().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
