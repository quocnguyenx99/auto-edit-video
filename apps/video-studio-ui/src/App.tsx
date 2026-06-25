import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { AudioLines, ChevronDown, Clapperboard, FolderSearch, Gauge, LoaderCircle, MonitorPlay, PanelsTopLeft, Play, Save, ScrollText, Settings, SlidersHorizontal, Sparkles, Subtitles, Wand2 } from "lucide-react";
import { toast } from "sonner";

const apiBase = import.meta.env.VITE_API_BASE ?? "http://localhost:4000";

type Summary = {
  projectName: string;
  rootPath: string;
  inputSceneCount: number;
  preparedSceneCount: number;
  latestOutputVideo?: string;
  reports: string[];
  warnings: string[];
};

type Scene = {
  index: number;
  file: string;
  duration?: number;
  resolution?: string;
  fps?: number;
  hasAudio?: boolean;
  preparedExists?: boolean;
  warnings: string[];
};

type Job = {
  id: string;
  status: "queued" | "running" | "pass" | "pass_with_warning" | "fail";
  currentPhase: string;
  progress: number;
  logs: string[];
  outputs: Record<string, string>;
  error?: string;
};

type Artifact = {
  path: string;
  size: number;
  modifiedAt: string;
};

const flowSchema = z.object({
  expectedSceneCount: z.coerce.number().min(1).default(8),
  speedEnabled: z.boolean().default(true),
  speedValue: z.coerce.number().default(1.25),
  subtitleEnabled: z.boolean().default(true),
  syncSubtitle: z.boolean().default(true),
  fontSize: z.coerce.number().default(34),
  marginV: z.coerce.number().default(100),
  watermarkEnabled: z.boolean().default(false),
  watermarkText: z.string().default("Agent Video Studio"),
  qcEnabled: z.boolean().default(true),
  extractFrames: z.boolean().default(true),
  prompt: z.string().default(""),
});

type FlowValues = z.infer<typeof flowSchema>;
type FlowInput = z.input<typeof flowSchema>;

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${url}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

async function apiText(url: string) {
  const response = await fetch(`${apiBase}${url}`);
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.text();
}

function statusTone(status?: string) {
  if (status === "pass") {
    return "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30";
  }
  if (status === "pass_with_warning") {
    return "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30";
  }
  if (status === "fail") {
    return "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30";
  }
  return "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30";
}

function StudioPage() {
  const queryClient = useQueryClient();
  const summary = useQuery({
    queryKey: ["summary"],
    queryFn: () => apiJson<Summary>("/api/project/summary"),
  });
  const scenes = useQuery({
    queryKey: ["scenes"],
    queryFn: () => apiJson<{ scenes: Scene[] }>("/api/scenes"),
    refetchInterval: 10000,
  });
  const artifacts = useQuery({
    queryKey: ["artifacts"],
    queryFn: () => apiJson<{ artifacts: Artifact[] }>("/api/artifacts"),
    refetchInterval: 5000,
  });
  const subtitles = useQuery({
    queryKey: ["subtitles"],
    queryFn: () => apiJson<{ subtitlePath: string | null; content: string }>("/api/subtitles"),
  });

  const [selectedVideoPath, setSelectedVideoPath] = useState<string | undefined>();
  const [selectedArtifactPath, setSelectedArtifactPath] = useState<string | undefined>();
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [artifactContent, setArtifactContent] = useState("");
  const [subtitleDraft, setSubtitleDraft] = useState("");
  const [dockTab, setDockTab] = useState<"console" | "artifacts" | "subtitles">("console");
  const [showPhaseStack, setShowPhaseStack] = useState(false);
  const [isScanningScenes, setIsScanningScenes] = useState(false);
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);

  useEffect(() => {
    if (summary.data?.latestOutputVideo && !selectedVideoPath) {
      setSelectedVideoPath(summary.data.latestOutputVideo);
    }
  }, [selectedVideoPath, summary.data?.latestOutputVideo]);

  useEffect(() => {
    setSubtitleDraft(subtitles.data?.content ?? "");
  }, [subtitles.data?.content]);

  useEffect(() => {
    if (!jobId) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const nextJob = await apiJson<Job>(`/api/jobs/${jobId}`);
        setJob(nextJob);
        if (nextJob.outputs.finalVideoPath) {
          setSelectedVideoPath(nextJob.outputs.finalVideoPath);
        }
        if (nextJob.status === "pass" || nextJob.status === "pass_with_warning") {
          window.clearInterval(timer);
          toast.success(`Auto Flow finished: ${nextJob.status}`);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["summary"] }),
            queryClient.invalidateQueries({ queryKey: ["artifacts"] }),
            queryClient.invalidateQueries({ queryKey: ["subtitles"] }),
          ]);
        }
        if (nextJob.status === "fail") {
          window.clearInterval(timer);
          toast.error(nextJob.error ?? "Auto Flow failed");
        }
      } catch (error) {
        window.clearInterval(timer);
        toast.error(error instanceof Error ? error.message : "Job polling failed");
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [jobId, queryClient]);

  useEffect(() => {
    if (!selectedArtifactPath) {
      setArtifactContent("");
      return;
    }
    void apiText(`/api/artifacts/read?path=${encodeURIComponent(selectedArtifactPath)}`)
      .then(setArtifactContent)
      .catch((error: Error) => setArtifactContent(error.message));
  }, [selectedArtifactPath]);

  const form = useForm<FlowInput, unknown, FlowValues>({
    resolver: zodResolver(flowSchema),
    defaultValues: {
      expectedSceneCount: 8,
      speedEnabled: true,
      speedValue: 1.25,
      subtitleEnabled: true,
      syncSubtitle: true,
      fontSize: 34,
      marginV: 100,
      watermarkEnabled: false,
      watermarkText: "Agent Video Studio",
      qcEnabled: true,
      extractFrames: true,
      prompt: "",
    },
  });

  const runFlow = useMutation({
    mutationFn: (values: FlowValues) =>
      apiJson<{ jobId: string }>("/api/workflow/run-auto-flow", {
        method: "POST",
        body: JSON.stringify({
          inputSource: "scan-input-folder",
          expectedSceneCount: values.expectedSceneCount,
          speed: {
            enabled: values.speedEnabled,
            value: values.speedValue,
          },
          subtitle: {
            enabled: values.subtitleEnabled,
            mode: "original-language",
            sync: values.syncSubtitle,
            style: {
              fontSize: values.fontSize,
              marginV: values.marginV,
              outline: 2,
              shadow: 0,
            },
          },
          watermark: {
            enabled: values.watermarkEnabled,
            type: "text",
            text: values.watermarkText,
            position: "bottom-right",
            fontSize: 28,
            opacity: 0.65,
          },
          qc: {
            enabled: values.qcEnabled,
            extractFrames: values.extractFrames,
          },
          prompt: values.prompt,
        }),
      }),
    onSuccess: ({ jobId: nextJobId }) => {
      setJobId(nextJobId);
      setJob({
        id: nextJobId,
        status: "queued",
        currentPhase: "Queued",
        progress: 0,
        logs: [],
        outputs: {},
      });
      toast.info("Auto Flow started");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const saveSubtitle = useMutation({
    mutationFn: () =>
      apiJson<{ savedPath: string }>("/api/subtitles/save", {
        method: "POST",
        body: JSON.stringify({ content: subtitleDraft }),
      }),
    onSuccess: async ({ savedPath }) => {
      toast.success(`Saved subtitle: ${savedPath}`);
      await queryClient.invalidateQueries({ queryKey: ["subtitles"] });
      await queryClient.invalidateQueries({ queryKey: ["artifacts"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const phaseList = useMemo(
    () => [
      "Inspect",
      "Prepare",
      "Merge",
      "Speed",
      "Transcribe",
      "Subtitle Sync",
      "Burn Subtitle",
      "Watermark",
      "QC",
      "Export",
    ],
    [],
  );

  const selectedScene = useMemo(
    () => scenes.data?.scenes.find((scene) => scene.file === selectedVideoPath),
    [scenes.data?.scenes, selectedVideoPath],
  );

  const artifactPreviewItems = artifacts.data?.artifacts.slice(0, 14) ?? [];

  async function handleScanScenes() {
    setIsScanningScenes(true);
    try {
      const [sceneResult] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: ["scenes"],
          queryFn: () => apiJson<{ scenes: Scene[] }>("/api/scenes"),
        }),
        queryClient.invalidateQueries({ queryKey: ["summary"] }),
      ]);

      setLastScanAt(new Date().toLocaleTimeString("vi-VN"));
      toast.success(`Đã quét ${sceneResult.scenes.length} scene`);
      if (sceneResult.scenes.length > 0) {
        setSelectedVideoPath((current) => current ?? sceneResult.scenes[0]?.file);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Quét scene thất bại");
    } finally {
      setIsScanningScenes(false);
    }
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(69,224,211,0.10),_transparent_30%),linear-gradient(180deg,#0b1117_0%,#091017_100%)] text-slate-100">
      <header className="border-b border-line/70 bg-chrome/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-xl border border-accent/30 bg-accent/10 p-2 text-accent">
              <PanelsTopLeft className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.32em] text-accent/80">Agent Video Studio Pro</p>
              <h1 className="truncate text-lg font-semibold">AI Studio Workspace</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatChip label="Scenes" value={String(summary.data?.inputSceneCount ?? 0)} />
            <StatChip label="Prepared" value={String(summary.data?.preparedSceneCount ?? 0)} />
            <StatChip label="Phase" value={job?.currentPhase ?? "Idle"} wide />
            <button
              type="button"
              onClick={() => {
                void handleScanScenes();
              }}
              disabled={isScanningScenes}
              className="rounded-full border border-line bg-panel px-4 py-2 text-sm text-slate-100 transition hover:border-accent/50 hover:text-accent"
            >
              <span className="inline-flex items-center gap-2">
                {isScanningScenes ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FolderSearch className="h-4 w-4" />}
                {isScanningScenes ? "Đang quét..." : "Quét Scene"}
              </span>
            </button>
            <button
              type="button"
              onClick={form.handleSubmit((values) => runFlow.mutate(values))}
              className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110"
            >
              <span className="inline-flex items-center gap-2">
                <Play className="h-4 w-4" />
                Chạy Auto Flow
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1680px] flex-col gap-4 p-4">
        <div className="grid min-h-0 gap-4 xl:grid-cols-[290px_minmax(0,1fr)_320px]">
          <aside className="panel-shell flex min-h-[680px] flex-col">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-muted">Storyboard</p>
                <h2 className="text-base font-semibold">Danh Sách Scene</h2>
              </div>
              <span className="rounded-full bg-accent/10 px-2.5 py-1 text-[11px] text-accent">{scenes.data?.scenes.length ?? 0}</span>
            </div>

            <div className="mb-2 rounded-xl border border-line/70 bg-black/15 p-2.5">
              <p className="text-[11px] text-muted">Đang chọn</p>
              <p className="mt-1 truncate text-sm font-medium">{selectedScene?.file ?? selectedVideoPath ?? "Chưa chọn scene"}</p>
              <p className="mt-1 text-[10px] text-muted">{isScanningScenes ? "Hệ thống đang quét thư mục input..." : lastScanAt ? `Quét lần cuối: ${lastScanAt}` : "Chưa quét trong phiên này"}</p>
            </div>

            <div className="flex-1 space-y-1.5 overflow-auto pr-1">
              {scenes.data?.scenes.map((scene) => (
                <button
                  key={scene.file}
                  type="button"
                  onClick={() => setSelectedVideoPath(scene.file)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                    selectedScene?.file === scene.file
                      ? "border-accent bg-accent/10 shadow-[inset_0_0_0_1px_rgba(69,224,211,0.15)]"
                      : "border-line bg-black/20 hover:border-accent/40 hover:bg-black/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">Scene {scene.index}</p>
                        <span className="text-[10px] text-muted">{scene.duration ? `${scene.duration.toFixed(1)}s` : "--"}</span>
                      </div>
                      <p className="truncate text-[10px] text-muted">{scene.file}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[10px] ${scene.preparedExists ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-700/50 text-slate-300"}`}>
                      {scene.preparedExists ? "Sẵn sàng" : "Gốc"}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-300">
                    <ScenePill label={scene.resolution ?? "--"} />
                    <ScenePill label={scene.hasAudio ? "Âm thanh" : "Im lặng"} />
                  </div>
                  {scene.warnings.length > 0 && <p className="mt-1.5 line-clamp-1 text-[10px] text-amber-300">{scene.warnings[0]}</p>}
                </button>
              ))}
            </div>
          </aside>

          <main className="grid min-h-[680px] gap-3 xl:grid-rows-[minmax(0,1fr)_150px]">
            <section className="panel-shell grid gap-3 lg:grid-cols-[minmax(300px,390px)_minmax(0,1fr)]">
              <div className="flex flex-col">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.22em] text-muted">Xem trước</p>
                    <h2 className="text-base font-semibold">Trình phát</h2>
                  </div>
                  {job && <span className={`rounded-full px-3 py-1 text-[11px] font-medium ${statusTone(job.status)}`}>{job.status}</span>}
                </div>

                <div className="flex-1 rounded-[18px] border border-line/70 bg-black/30 p-2.5">
                  <div className="mx-auto max-w-[300px] overflow-hidden rounded-[18px] border border-line/70 bg-black">
                    {selectedVideoPath ? (
                      <video
                        key={selectedVideoPath}
                        controls
                        className="aspect-[9/16] w-full bg-black object-contain"
                        src={`${apiBase}/api/video/file?path=${encodeURIComponent(selectedVideoPath)}`}
                      />
                    ) : (
                      <div className="flex aspect-[9/16] items-center justify-center text-sm text-muted">Chọn scene hoặc chạy Auto Flow để xem trước.</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 lg:grid-rows-[auto_auto_1fr]">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <MetricCard icon={MonitorPlay} label="Nguồn" value={selectedScene ? `Scene ${selectedScene.index}` : "Output"} />
                  <MetricCard icon={Gauge} label="Độ phân giải" value={selectedScene?.resolution ?? "720x1264"} />
                  <MetricCard icon={AudioLines} label="Âm thanh" value={selectedScene?.hasAudio ? "Có" : "Chưa rõ"} />
                  <MetricCard icon={Sparkles} label="Bản mới" value={summary.data?.latestOutputVideo ? "Sẵn sàng" : "Đang chờ"} />
                </div>

                <div className="rounded-[18px] border border-line/70 bg-black/15 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.22em] text-muted">Tổng quan</p>
                      <h3 className="text-sm font-semibold">{summary.data?.projectName ?? "Loading..."}</h3>
                    </div>
                    <span className="rounded-full bg-white/5 px-2 py-1 text-[10px] text-slate-300">{selectedScene ? "Đang xem scene" : "Đang xem output"}</span>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <InfoRow label="Thư mục gốc" value={summary.data?.rootPath ?? "--"} />
                    <InfoRow label="Số scene" value={String(summary.data?.inputSceneCount ?? 0)} />
                    <InfoRow label="Scene đã chuẩn hóa" value={String(summary.data?.preparedSceneCount ?? 0)} />
                    <InfoRow label="Bước hiện tại" value={job?.currentPhase ?? "Idle"} />
                  </div>
                </div>

                <div className="rounded-[18px] border border-line/70 bg-black/15 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.22em] text-muted">Tiến trình</p>
                      <h3 className="text-sm font-semibold">Timeline</h3>
                    </div>
                    <Gauge className="h-4 w-4 text-accent" />
                  </div>
                  <div className="space-y-2.5">
                    <TimelineLane label="Video" items={(scenes.data?.scenes ?? []).map((scene) => `S${scene.index}`)} compact />
                    <TimelineLane label="Audio" items={(scenes.data?.scenes ?? []).map((scene) => (scene.hasAudio ? `A${scene.index}` : "Off"))} compact />
                    <TimelineLane label="Subtitle" items={subtitles.data?.subtitlePath ? ["Synced SRT"] : ["Off"]} compact />
                    <TimelineLane label="QC" items={job?.outputs.reportPath ? ["Report"] : ["Pending"]} compact />
                  </div>
                  {job && (
                    <div className="mt-4">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="text-muted">Tiến độ render</span>
                        <span>{job.progress}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${job.progress}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="panel-shell">
              <div className="mb-2 flex items-center gap-2">
                <DockTabButton active={dockTab === "console"} onClick={() => setDockTab("console")} icon={ScrollText} label="Nhật ký" />
                <DockTabButton active={dockTab === "artifacts"} onClick={() => setDockTab("artifacts")} icon={FolderSearch} label="Tệp output" />
                <DockTabButton active={dockTab === "subtitles"} onClick={() => setDockTab("subtitles")} icon={Subtitles} label="Phụ đề" />
              </div>

              {dockTab === "console" && (
                <pre className="h-[86px] overflow-auto rounded-[16px] border border-line/70 bg-black/35 p-3 font-mono text-xs text-emerald-200">
                  {job?.logs.join("\n") || "Chưa có job nào đang chạy."}
                </pre>
              )}

              {dockTab === "artifacts" && (
                <div className="grid h-[86px] gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
                  <div className="space-y-2 overflow-auto pr-1">
                    {artifactPreviewItems.map((artifact) => (
                      <button
                        key={artifact.path}
                        type="button"
                        onClick={() => setSelectedArtifactPath(artifact.path)}
                        className={`w-full rounded-2xl border px-3 py-2 text-left text-xs transition ${
                          selectedArtifactPath === artifact.path ? "border-accent bg-accent/10 text-white" : "border-line bg-black/20 hover:border-accent/40"
                        }`}
                      >
                        <p className="truncate font-medium">{artifact.path}</p>
                      </button>
                    ))}
                  </div>
                  <pre className="overflow-auto rounded-[16px] border border-line/70 bg-black/25 p-3 font-mono text-xs text-slate-200">
                    {artifactContent || "Chọn tệp để xem nhanh."}
                  </pre>
                </div>
              )}

              {dockTab === "subtitles" && (
                <div className="grid h-[86px] gap-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted">{subtitles.data?.subtitlePath ?? "Chưa nạp file phụ đề"}</p>
                    <button
                      type="button"
                      onClick={() => saveSubtitle.mutate()}
                      className="rounded-full border border-line px-3 py-1 text-xs text-slate-200 transition hover:border-accent/40 hover:text-accent"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Save className="h-3.5 w-3.5" />
                        Lưu SRT
                      </span>
                    </button>
                  </div>
                  <textarea value={subtitleDraft} onChange={(event) => setSubtitleDraft(event.target.value)} className="studio-input h-full resize-none font-mono text-xs" />
                </div>
              )}
            </section>
          </main>

          <aside className="panel-shell min-h-[680px]">
            <div className="mb-4 flex items-center gap-3">
              <div className="rounded-xl border border-accent/30 bg-accent/10 p-2 text-accent">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-muted">Inspector</p>
                <h2 className="text-base font-semibold">Điều khiển Auto Flow</h2>
              </div>
            </div>

            <form className="space-y-3" onSubmit={form.handleSubmit((values) => runFlow.mutate(values))}>
              <div className="rounded-[18px] border border-line/70 bg-black/15 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Prompt chính</h3>
                  <span className="rounded-full bg-white/5 px-2 py-1 text-[10px] text-slate-300">Ưu tiên</span>
                </div>
                <Field label="Mô tả yêu cầu">
                  <textarea {...form.register("prompt")} rows={6} className="studio-input resize-none" placeholder="Nhập yêu cầu chính cho workflow AI" />
                </Field>
              </div>

              <div className="rounded-[18px] border border-line/70 bg-black/15 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Preset render</h3>
                  <span className="rounded-full bg-white/5 px-2 py-1 text-[10px] text-slate-300">720x1264 / 24fps</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Số scene dự kiến">
                    <input {...form.register("expectedSceneCount")} className="studio-input" type="number" min={1} />
                  </Field>
                  <Controller
                    control={form.control}
                    name="speedValue"
                    render={({ field }) => (
                      <Field label="Tốc độ">
                        <select {...field} className="studio-input">
                          <option value={1.25}>1.25x</option>
                          <option value={1.5}>1.5x</option>
                        </select>
                      </Field>
                    )}
                  />
                </div>
              </div>

              <div className="rounded-[18px] border border-line/70 bg-black/15 p-3">
                <h3 className="mb-2 text-sm font-semibold">Tùy chọn nhanh</h3>
                <div className="grid gap-2">
                  <ToggleRow label="Bật speed pass" checked={Boolean(form.watch("speedEnabled"))} onChange={(checked) => form.setValue("speedEnabled", checked)} compact />
                  <ToggleRow label="Tạo phụ đề" checked={Boolean(form.watch("subtitleEnabled"))} onChange={(checked) => form.setValue("subtitleEnabled", checked)} compact />
                  <ToggleRow label="Đồng bộ phụ đề" checked={Boolean(form.watch("syncSubtitle"))} onChange={(checked) => form.setValue("syncSubtitle", checked)} compact />
                  <ToggleRow label="Bật watermark" checked={Boolean(form.watch("watermarkEnabled"))} onChange={(checked) => form.setValue("watermarkEnabled", checked)} compact />
                  <ToggleRow label="Chạy QC" checked={Boolean(form.watch("qcEnabled"))} onChange={(checked) => form.setValue("qcEnabled", checked)} compact />
                  <ToggleRow label="Trích frame QC" checked={Boolean(form.watch("extractFrames"))} onChange={(checked) => form.setValue("extractFrames", checked)} compact />
                </div>
              </div>

              <div className="rounded-[18px] border border-line/70 bg-black/15 p-3">
                <h3 className="mb-2 text-sm font-semibold">Style phụ đề</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Cỡ chữ">
                    <input {...form.register("fontSize")} className="studio-input" type="number" />
                  </Field>
                  <Field label="Lề dưới">
                    <input {...form.register("marginV")} className="studio-input" type="number" />
                  </Field>
                </div>
                <div className="mt-2">
                  <Field label="Nội dung watermark">
                    <input {...form.register("watermarkText")} className="studio-input" />
                  </Field>
                </div>
              </div>

              <button type="submit" className="w-full rounded-2xl bg-accent px-4 py-3 font-semibold text-slate-950 transition hover:brightness-110">
                Chạy Auto Flow
              </button>
            </form>

            <div className="mt-3 rounded-[18px] border border-line/70 bg-black/15 p-3">
              <button
                type="button"
                onClick={() => setShowPhaseStack((value) => !value)}
                className="flex w-full items-center justify-between text-left"
              >
                <h3 className="text-sm font-semibold">Các bước xử lý</h3>
                <span className="inline-flex items-center gap-2 text-xs text-slate-300">
                  {showPhaseStack ? "Thu gọn" : "Mở ra"}
                  <ChevronDown className={`h-4 w-4 transition ${showPhaseStack ? "rotate-180" : ""}`} />
                </span>
              </button>
              {showPhaseStack && (
                <div className="mt-3 grid gap-2">
                  {phaseList.map((phase) => (
                    <div key={phase} className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-2 text-xs">
                      <span>{phase}</span>
                      <span className={`rounded-full px-2 py-0.5 ${job?.currentPhase.includes(phase) ? "bg-accent text-slate-950" : "bg-white/5 text-slate-400"}`}>
                        {job?.currentPhase.includes(phase) ? "Đang chạy" : "Sẵn sàng"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function TimelineLane({ label, items, compact = false }: { label: string; items: string[]; compact?: boolean }) {
  return (
    <div className={`grid items-center gap-3 ${compact ? "grid-cols-[68px_minmax(0,1fr)]" : "grid-cols-[90px_minmax(0,1fr)]"}`}>
      <span className={`${compact ? "text-xs" : "text-sm"} text-muted`}>{label}</span>
      <div className="flex gap-2 overflow-auto">
        {items.map((item, index) => (
          <div
            key={`${label}-${item}-${index}`}
            className={`rounded-2xl border border-accent/30 bg-accent/10 text-accent ${compact ? "min-w-[84px] px-2.5 py-1.5 text-xs" : "min-w-[150px] px-3 py-2 text-sm"}`}
          >
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.12em] text-slate-300">{label}</span>
      {children}
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
  compact = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between rounded-2xl border border-line bg-black/20 transition hover:border-accent/40 ${
        compact ? "px-3 py-2 text-xs" : "px-3 py-2 text-sm"
      }`}
    >
      <span>{label}</span>
      <span className={`rounded-full px-3 py-1 text-[10px] ${checked ? "bg-accent text-slate-950" : "bg-slate-700 text-slate-200"}`}>{checked ? "On" : "Off"}</span>
    </button>
  );
}

function StatChip({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-full border border-line bg-panel px-3 py-1.5 ${wide ? "max-w-[220px]" : ""}`}>
      <span className="mr-2 text-[10px] uppercase tracking-[0.18em] text-muted">{label}</span>
      <span className="truncate text-xs font-medium text-slate-100">{value}</span>
    </div>
  );
}

function MiniData({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/[0.03] px-2 py-1.5">
      <p className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-0.5 truncate text-[11px] text-slate-100">{value}</p>
    </div>
  );
}

function ScenePill({ label }: { label: string }) {
  return <span className="rounded-full bg-white/[0.05] px-2 py-1 text-[10px] text-slate-300">{label}</span>;
}

function MetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Sparkles;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-[22px] border border-line bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2 text-accent">
        <Icon className="h-4 w-4" />
        <span className="text-[11px] uppercase tracking-[0.18em] text-muted">{label}</span>
      </div>
      <p className="truncate text-sm font-semibold">{value}</p>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-black/30 px-3 py-2">
      <p className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 truncate text-sm text-slate-100">{value}</p>
    </div>
  );
}

function DockTabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Sparkles;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs transition ${
        active ? "bg-accent text-slate-950" : "border border-line bg-black/20 text-slate-200 hover:border-accent/40"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function PlaceholderPage({ title, description, icon: Icon }: { title: string; description: string; icon: typeof Sparkles }) {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen items-center justify-center bg-chrome px-6 text-center text-white">
      <div className="max-w-xl rounded-[28px] border border-line bg-panel/95 p-10 shadow-studio">
        <Icon className="mx-auto mb-4 h-10 w-10 text-accent" />
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-3 text-slate-300">{description}</p>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="mt-6 rounded-full bg-accent px-5 py-2.5 font-semibold text-slate-950"
        >
          Back To Studio
        </button>
      </div>
    </div>
  );
}

const navItems = [
  { to: "/", label: "Studio", icon: Clapperboard },
  { to: "/workflow", label: "Workflow", icon: Wand2 },
  { to: "/artifacts", label: "Artifacts", icon: FolderSearch },
  { to: "/subtitles", label: "Subtitles", icon: Subtitles },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function App() {
  const location = useLocation();

  return (
    <div>
      <nav className="sticky top-0 z-20 border-b border-line bg-chrome/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] gap-2 overflow-auto px-4 py-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm transition ${
                  active ? "bg-accent text-slate-950" : "bg-panel text-slate-200 hover:text-accent"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<StudioPage />} />
        <Route path="/workflow" element={<PlaceholderPage title="Workflow Page" description="Trang studio hiện đã hiển thị tiến trình và log thời gian thực. Route này để mở rộng phân tích từng phase sau." icon={Wand2} />} />
        <Route path="/artifacts" element={<PlaceholderPage title="Artifacts Page" description="Artifacts đang được xem ngay trong studio, bao gồm report và subtitle từ backend." icon={FolderSearch} />} />
        <Route path="/subtitles" element={<PlaceholderPage title="Subtitles Page" description="Chỉnh sửa phụ đề hiện đang được nhúng trong inspector để thao tác nhanh hơn." icon={Subtitles} />} />
        <Route path="/settings" element={<PlaceholderPage title="Settings Page" description="Health, toolchain status và project summary đã có sẵn từ backend và có thể mở rộng tại đây." icon={Settings} />} />
      </Routes>
    </div>
  );
}
