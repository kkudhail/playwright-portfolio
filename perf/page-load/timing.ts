import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, type Page } from '@playwright/test';

// Helpers for the Sauce Demo page-load timings. Plan and results:
// docs/perf-notes.md, sections 3 and 4.

/** Where the perf run writes its output (git-ignored). */
export const RESULTS_DIR = path.join(__dirname, '../results');
/** One JSON file per row, written by page-load.perf.ts and combined by report.teardown.ts. */
export const ROWS_DIR = path.join(RESULTS_DIR, 'page-load-rows');
/** Saved logins for the perf run, written by auth.setup.ts. */
export const AUTH_DIR = path.join(RESULTS_DIR, '.auth');

export const RUNS_PER_ROW = 10;

/**
 * Starting budget for the headline time (full load, or the login action),
 * until a baseline exists. See docs/perf-notes.md section 4.
 */
export const BUDGET_MS = 1000;

/** UNSTABLE: worst run more than this many times the median ... */
const UNSTABLE_RATIO = 2;
/** ... and more than this many ms above it, so tiny pages aren't flagged. */
const UNSTABLE_FLOOR_MS = 500;

export function authFile(user: string): string {
  return path.join(AUTH_DIR, `${user}.json`);
}

/** The values we keep from one PerformanceNavigationTiming entry, in ms from navigation start. */
export interface NavTiming {
  ttfb: number; // responseStart
  domReady: number; // domContentLoadedEventEnd
  load: number; // loadEventEnd: the headline number
  transferSize: number; // bytes over the network for the document; 0 = served from cache
}

/** One row of the report: a page load, or a timed action that isn't a navigation. */
export interface RowResult {
  row: string;
  kind: 'page-load' | 'login-action';
  user: string;
  url: string;
  /** Headline time per run, in run order: full load, or click-to-title for the login action. */
  headlineMs: number[];
  /** Navigation Timing per run (page loads only). */
  navigation?: NavTiming[];
  meta: RunMeta;
}

export interface RunMeta {
  date: string;
  browser: string;
  machine: string;
  network: string;
}

export function runMeta(browserName: string, browserVersion: string): RunMeta {
  const cpu = os.cpus()[0]?.model ?? 'unknown CPU';
  return {
    date: new Date().toISOString(),
    browser: `${browserName} ${browserVersion}`,
    machine: `${os.platform()} ${os.arch()}, ${cpu}`,
    // Not detectable from here: set PERF_NETWORK="home broadband, Wi-Fi" or similar.
    network: process.env.PERF_NETWORK ?? 'not recorded (set PERF_NETWORK)',
  };
}

/**
 * Reads the Navigation Timing entry for the current document. Waits (without
 * a fixed sleep) for loadEventEnd to be set: it can still be 0 just after
 * page.goto() resolves on the load event.
 */
export async function readNavigationTiming(page: Page): Promise<NavTiming> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
          return nav?.loadEventEnd ?? 0;
        }),
      { message: 'Navigation Timing loadEventEnd is set' },
    )
    .toBeGreaterThan(0);

  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return {
      ttfb: nav.responseStart,
      domReady: nav.domContentLoadedEventEnd,
      load: nav.loadEventEnd,
      transferSize: nav.transferSize,
    };
  });

  expect(timing.ttfb, 'time to first byte is positive').toBeGreaterThan(0);
  expect(timing.ttfb, 'first byte comes before DOM ready').toBeLessThanOrEqual(timing.domReady);
  expect(timing.domReady, 'DOM ready comes before full load').toBeLessThanOrEqual(timing.load);
  return timing;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The slowest run and its 1-based run number (to tell a cold first run from a random spike). */
export function worst(values: number[]): { value: number; run: number } {
  const value = Math.max(...values);
  return { value, run: values.indexOf(value) + 1 };
}

/** Flags from docs/perf-notes.md section 4, applied to the headline time. */
export function flags(values: number[], budgetMs = BUDGET_MS): string[] {
  const med = median(values);
  const max = worst(values).value;
  const result: string[] = [];
  if (med > budgetMs) result.push('SLOW');
  if (max > UNSTABLE_RATIO * med && max - med > UNSTABLE_FLOOR_MS) result.push('UNSTABLE');
  return result;
}

export function writeRow(result: RowResult): string {
  fs.mkdirSync(ROWS_DIR, { recursive: true });
  // Row name and user together: the login-action row exists once per user.
  const slug = `${result.row}-${result.user}`.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const file = path.join(ROWS_DIR, `${slug}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  return file;
}

export function readRows(): RowResult[] {
  if (!fs.existsSync(ROWS_DIR)) return [];
  return fs
    .readdirSync(ROWS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(ROWS_DIR, f), 'utf8')) as RowResult);
}

const ms = (n: number) => `${Math.round(n)}`;

function medWorst(values: number[]): string {
  const w = worst(values);
  return `${ms(median(values))} / ${ms(w.value)} (run ${w.run})`;
}

/** The Markdown report: one row per page or action, slowest median first. */
export function toMarkdown(rows: RowResult[], budgetMs = BUDGET_MS): string {
  const sorted = [...rows].sort((a, b) => median(b.headlineMs) - median(a.headlineMs));
  const meta = rows[0]?.meta;
  const lines = [
    '# Sauce Demo page-load timings',
    '',
    `- **Date:** ${meta?.date ?? 'n/a'}`,
    `- **Browser:** ${meta?.browser ?? 'n/a'}`,
    `- **Machine:** ${meta?.machine ?? 'n/a'}`,
    `- **Network:** ${meta?.network ?? 'n/a'}`,
    `- **Runs:** ${RUNS_PER_ROW} per row, each in a fresh browser context (cold cache)`,
    `- **Budget:** ${budgetMs} ms headline (starting budget, no baseline yet)`,
    '',
    'All times in ms, shown as **median / worst (run number)**. The headline is',
    'Navigation Timing `loadEventEnd` for page loads, and click-to-"Products"',
    'for the login action (a wall-clock timer: no navigation entry covers it).',
    '',
    '| Row | User | Headline | TTFB | DOM ready | Cold runs | Flags |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of sorted) {
    const nav = r.navigation;
    const cold = nav ? `${nav.filter((n) => n.transferSize > 0).length}/${nav.length}` : 'n/a';
    lines.push(
      [
        '',
        r.row,
        `\`${r.user}\``,
        `**${medWorst(r.headlineMs)}**`,
        nav ? medWorst(nav.map((n) => n.ttfb)) : 'n/a',
        nav ? medWorst(nav.map((n) => n.domReady)) : 'n/a',
        cold,
        flags(r.headlineMs, budgetMs).join(', ') || '',
        '',
      ].join(' | ').trim(),
    );
  }
  lines.push(
    '',
    '**Flags:** SLOW = median over budget. UNSTABLE = worst run more than',
    `${UNSTABLE_RATIO} × the median and more than ${UNSTABLE_FLOOR_MS} ms above it.`,
    '"Cold runs" = runs whose document came over the network (`transferSize` > 0).',
    '',
  );
  return lines.join('\n');
}
