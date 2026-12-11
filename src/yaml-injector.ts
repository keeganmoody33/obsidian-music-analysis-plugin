/**
 * YAML frontmatter injection utility.
 * Non-destructive: preserves existing frontmatter and body text.
 * ADR-003: Hybrid Asset Notes
 */

import { isMap, parseDocument } from "yaml";

export interface AudioMetadata {
  audio_source?: string;
  key?: string;
  key_confirmed?: boolean;
  tempo?: number;
  tempo_confirmed?: boolean;
  raw_tempo?: number;
  alternate_tempo?: number;
  time_signature?: string;
  duration?: string;
  total_bars?: number;
  audio_start_offset?: number;
  analysis_confidence?: number; // DEPRECATED — do not display as trust metric
  structure?: Array<{
    segment: string;
    bars: [number, number];
    time: [string, string];
  }>;
  artist?: string[];
  producer?: string[];
  mixer?: string[];
  engineer?: string[];
  musicians?: string[];
  producer_instagram?: string[];
  source_url?: string;
  license_status?: string;
}

const FRONTMATTER_DELIMITER = /^---[ \t]*\r?\n((?:[^\n]*\n)*?)---[ \t]*(?:\r?\n|$)/;
const DASHBOARD_BLOCK = /^ *```music-dashboard[ \t]*\r?$/m;

export function injectFrontmatter(
  content: string,
  metadata: AudioMetadata,
): string {
  const match = FRONTMATTER_DELIMITER.exec(content);

  const doc = parseDocument(match?.[1] ?? "");
  if (doc.errors.length || (doc.contents && !isMap(doc.contents))) {
    throw new Error("Fix the existing YAML frontmatter before saving analysis");
  }
  for (const [key, value] of Object.entries(metadata)) {
    if (value === undefined) doc.delete(key);
    else doc.set(key, value);
  }
  if (!doc.contents) return content;
  const body = content.slice(match?.[0].length ?? 0);
  const endOfLine = match?.[0].includes("\r\n") ? "\r\n" : "\n";
  const yaml = doc.toString().replace(/\n/g, endOfLine);
  return `---${endOfLine}${yaml}---${endOfLine}${body}`;
}

export function injectAnalysisNote(content: string, draft: AudioMetadata): string {
  const old = parseFrontmatter(content);
  const metadata = { ...draft };
  if (old.tempo_confirmed === true) {
    delete metadata.tempo;
    delete metadata.tempo_confirmed;
    delete metadata.raw_tempo;
    delete metadata.alternate_tempo;
  }
  if (old.key_confirmed === true) {
    delete metadata.key;
    delete metadata.key_confirmed;
  }

  const updated = injectFrontmatter(content, metadata);
  const body = updated.slice(FRONTMATTER_DELIMITER.exec(updated)?.[0].length ?? 0);
  return DASHBOARD_BLOCK.test(body)
    ? updated
    : updated + (body.trim() ? "\n\n" : "\n") + "```music-dashboard\n```\n";
}

/** Parse frontmatter from raw note content used by dashboard-processor. */
export function parseFrontmatter(raw: string): Record<string, unknown> {
  const match = FRONTMATTER_DELIMITER.exec(raw);
  if (!match) return {};
  try {
    const doc = parseDocument(match[1]);
    return doc.errors.length || !isMap(doc.contents) ? {} : doc.toJS();
  } catch {
    return {};
  }
}
