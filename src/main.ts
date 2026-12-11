// main.ts — Obsidian plugin entry point (Slice 2: confirm-first UX)
import { Plugin, Notice, TFile, TAbstractFile, MarkdownView, Menu } from "obsidian";
import { sha256 } from "./sha256";
import { ANALYSIS_SAMPLE_RATE, decodeToMonoFloat32 } from "./audio-decoder";
import workerSource from "music-analysis-worker";
import type { WorkerRequest, WorkerResponse } from "./worker";
import { injectAnalysisNote, injectFrontmatter } from "./yaml-injector";
import type { AnalysisResult } from "./analysis-engine";
import { AnalysisConfirmModal } from "./components/confirm-modal";
import { BpmControlState } from "./components/bpm-control";
import { KeyControlState } from "./components/key-control";
import { MusicDashboardProcessor } from "./components/dashboard-processor";
import { parseDetectedKey } from "./key-formatter";

export default class MusicAnalysisPlugin extends Plugin {
  private worker: Worker | null = null;
  private workerRequestId = 0;
  private unloaded = false;
  private readonly analysisCache = new Map<string, AnalysisResult>();
  private readonly pending = new Map<number, {
    resolve: (result: AnalysisResult) => void;
    reject: (error: Error) => void;
  }>();

  async onload() {
    this.addCommand({
      id: "analyze-audio",
      name: "Analyze audio (tempo, key, duration)",
      callback: () => this.runAnalysis(),
    });

    // Register `music-dashboard` code-block renderer
    const dashboardProcessor = new MusicDashboardProcessor({
      readFile: async (path: string) => {
        const f = this.app.vault.getFileByPath(path);
        if (!f) throw new Error("File not found: " + path);
        return await this.app.vault.read(f);
      },
      processFile: async (path: string, update: (content: string) => string) => {
        const f = this.app.vault.getFileByPath(path);
        if (!f) throw new Error("File not found: " + path);
        await this.app.vault.process(f, update);
      },
    });

    this.addCommand({
      id: "confirm-analysis",
      name: "Confirm analysis (open correction modal)",
      callback: () => this.openConfirmModal(dashboardProcessor),
    });

    this.registerMarkdownCodeBlockProcessor(
      "music-dashboard",
      (source, el, ctx) => dashboardProcessor.process(source, el, ctx)
    );

    // Right-click on audio files in file explorer → "Analyze audio"
    this.registerEvent(
      this.app.workspace.on(
        "file-menu",
        (menu: Menu, file: TAbstractFile) => {
          if (!(file instanceof TFile)) return;
          if (!this.isAudioFile(file)) return;

          menu.addItem((item) =>
            item
              .setTitle("Analyze audio")
              .setIcon("music")
              .onClick(() => this.runAnalysisForFile(file))
          );
        }
      )
    );
  }

  onunload() {
    this.unloaded = true;
    this.stopWorker(new Error("Music Analysis was disabled"));
    this.analysisCache.clear();
  }

  private async runAnalysis() {
    const file = this.app.workspace.getActiveFile();
    if (!file || !this.isAudioFile(file)) {
      new Notice("Select an audio file (mp3/wav/flac)");
      return;
    }
    await this.runAnalysisForFile(file);
  }

  /**
   * Core analysis for a specific audio file.
   * Creates / updates the companion .md note and opens it.
   */
  private async runAnalysisForFile(file: TFile) {
    try {
      const arrayBuf = await this.app.vault.readBinary(file);
      const hash = await sha256(arrayBuf);
      const notePath = `${file.path}.md`;
      if (this.unloaded) return;
      let result = this.analysisCache.get(hash);
      if (!result) {
        new Notice("Analyzing audio...");
        const samples = await decodeToMonoFloat32(arrayBuf);
        if (this.unloaded) return;
        result = await this.analyzeInWorker(samples);
        this.analysisCache.set(hash, result);
      }

      await this.writeNote(notePath, result, file.path);
      await this.openNote(notePath);
      new Notice("Analysis note ready");
    } catch (err: any) {
      if (this.unloaded) return;
      const message = err?.message || String(err);
      console.error("[MusicAnalysis] runAnalysisForFile error:", err);
      new Notice(`Analysis failed: ${message || "Could not decode or analyze this audio file"}`);
    }
  }

  private async openNote(notePath: string) {
    const noteFile = this.app.vault.getFileByPath(notePath);
    if (!noteFile) {
      console.warn("[MAM] Could not open note — file not found:", notePath);
      return;
    }
    const leaf = this.app.workspace.getLeaf();
    await leaf.openFile(noteFile);
  }

  /**
   * Open the confirm modal for the currently open analysis note.
   * Parses existing frontmatter and lets the user edit tempo/key.
   */
  private openConfirmModal(dashboardProcessor: MusicDashboardProcessor) {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Open an analysis note first");
      return;
    }

    const file = view.file;
    if (!file) {
      new Notice("No file open");
      return;
    }

    const cache = this.app.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter || {};

    if (!fm.tempo && !fm.key) {
      new Notice("No analysis data found in this note");
      return;
    }

    const bpmState: BpmControlState = {
      bpm: fm.tempo ?? 0,
      rawBpm: fm.raw_tempo ?? fm.tempo ?? 0,
      alternateBpm: fm.alternate_tempo,
      confirmed: fm.tempo_confirmed ?? false,
    };

    const keyState: KeyControlState = {
      ...parseDetectedKey(String(fm.key ?? "")),
      confirmed: fm.key_confirmed ?? false,
    };

    new AnalysisConfirmModal(
      this.app,
      {
        fileName: file.basename,
        bpm: bpmState,
        key: keyState,
      },
      {
        onSave: async (data) => {
          const selectedKey = data.key.scale === "minor" ? `${data.key.key}m` : data.key.key;
          const keyDisplay = selectedKey === String(fm.key ?? "").split(" / ")[0] && !data.key.confirmed
            ? String(fm.key ?? "")
            : selectedKey;
          const updated = await this.app.vault.process(file, (raw) => injectFrontmatter(raw, {
            tempo: data.bpm.bpm,
            raw_tempo: data.bpm.rawBpm,
            alternate_tempo: data.bpm.alternateBpm,
            tempo_confirmed: data.bpm.confirmed,
            key: keyDisplay,
            key_confirmed: data.key.confirmed,
          }));
          dashboardProcessor.refreshAfterCorrection(file.path, updated);
          new Notice("Analysis updated");
        },
      }
    ).open();
  }

  private isAudioFile(file: TFile): boolean {
    return /^(mp3|wav|flac|aiff?|ogg|m4a)$/i.test(file.extension);
  }

  private startWorker(): Worker {
    // A blob keeps the worker same-origin with Obsidian's renderer.
    const url = URL.createObjectURL(new Blob([workerSource], { type: "application/javascript" }));
    let worker: Worker;
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if ("error" in data) request.reject(new Error(data.error));
      else request.resolve(data.result);
    };
    worker.onerror = (event) => this.stopWorker(new Error(event.message || "Audio worker failed"));
    worker.onmessageerror = () => this.stopWorker(new Error("Could not read the audio worker response"));
    return worker;
  }

  private stopWorker(error: Error) {
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }

  private async analyzeInWorker(samples: Float32Array): Promise<AnalysisResult> {
    const worker = this.worker ??= this.startWorker();
    const id = ++this.workerRequestId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        const request: WorkerRequest = { id, samples, sampleRate: ANALYSIS_SAMPLE_RATE };
        worker.postMessage(request, [samples.buffer]);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  private async writeNote(path: string, result: AnalysisResult, sourceFile: string) {
    const durationStr = this.formatDuration(result.duration);
    const keyDisplay = result.relativeKey ? `${result.key} / ${result.relativeKey}` : result.key;

    const addDraft = (content: string) => injectAnalysisNote(content, {
      audio_source: sourceFile,
      key: keyDisplay,
      key_confirmed: false,
      tempo: result.tempo,
      raw_tempo: result.rawTempo,
      alternate_tempo: result.alternateTempo,
      tempo_confirmed: false,
      duration: durationStr,
    });

    const existing = this.app.vault.getFileByPath(path);
    if (existing) {
      await this.app.vault.process(existing, addDraft);
    } else {
      await this.app.vault.create(path, addDraft(""));
    }
  }

  private formatDuration(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }
}

// Side-note: expose for type-checking in tests
export { MusicAnalysisPlugin };
