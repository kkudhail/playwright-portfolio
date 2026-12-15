import fs from 'fs';
import path from 'path';
import { test as teardown, expect } from '@playwright/test';
import { RESULTS_DIR, RUNS_PER_ROW, readRows, toMarkdown } from './timing';

// Runs after every page-load row (it's the teardown of the perf project in
// playwright.perf.config.ts). Combines the rows into one JSON file and one
// Markdown table, and attaches the table to the HTML report.

teardown('write the page-load report', async () => {
  const rows = readRows();
  expect(rows.length, 'at least one row was measured').toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.headlineMs, `${row.row} [${row.user}] has a time for every run`).toHaveLength(RUNS_PER_ROW);
  }

  const markdown = toMarkdown(rows);
  const jsonFile = path.join(RESULTS_DIR, 'page-load.json');
  const mdFile = path.join(RESULTS_DIR, 'page-load.md');
  fs.writeFileSync(jsonFile, JSON.stringify(rows, null, 2));
  fs.writeFileSync(mdFile, markdown);

  await teardown.info().attach('page-load.md', { path: mdFile, contentType: 'text/markdown' });
  await teardown.info().attach('page-load.json', { path: jsonFile, contentType: 'application/json' });
  console.log(`\n${markdown}`);
});
