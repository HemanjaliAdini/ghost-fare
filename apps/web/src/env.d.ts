/** Injected at build time from docs/test-summary.json and docs/golden-report.md. Null when the file is missing. */
declare const __TEST_SUMMARY__: { passed: number; files: number } | null;
declare const __GOLDEN_SUMMARY__: { found: number; expected: number } | null;
