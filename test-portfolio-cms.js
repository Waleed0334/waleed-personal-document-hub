import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const suites = [
    { name: 'PostgreSQL Runtime (PGlite) Migration, Multi-User Isolation, Trigger, RLS & Concurrency', file: 'tests/db-runtime.test.mjs' },
    { name: 'Multi-User Hub Frontend Isolation & Role UI (JSDOM + React)', file: 'tests/multi-user-hub.test.mjs' },
    { name: 'Split Prod-Vault vs DEV-CMS Client Isolation & Security (JSDOM + React)', file: 'tests/split-supabase-clients.test.mjs' },
    { name: 'PortfolioService Lifecycle, Recovery & Cleanup', file: 'tests/portfolio-service.test.mjs' },
    { name: 'Edge Function Handlers (serve-portfolio-asset & cleanup-portfolio-assets)', file: 'tests/edge-functions.test.mjs' },
    { name: 'Public Portfolio Browser DOM & XSS Security (JSDOM)', file: 'tests/public-portfolio-browser.test.mjs' }
];

console.log('=== Portfolio CMS Behavioral & Runtime Verification Runner ===\n');

for (const suite of suites) {
    console.log(`>>> Running: ${suite.name} (${suite.file})`);
    const result = spawnSync(process.execPath, [join(__dirname, suite.file)], {
        cwd: __dirname,
        stdio: 'inherit'
    });
    if (result.status !== 0) {
        console.error(`\nFAILED: ${suite.name} (exit code ${result.status ?? 'unknown'})`);
        process.exit(result.status ?? 1);
    }
    console.log('');
}

console.log('=== ALL PORTFOLIO CMS RUNTIME & BEHAVIORAL SUITES PASSED ===');
