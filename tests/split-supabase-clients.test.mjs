import assert from 'node:assert/strict';
import path from 'node:path';
import esbuild from 'esbuild';
import { JSDOM } from 'jsdom';

console.log('--- Starting Split Vault vs DEV CMS Client & Security Tests ---');

// 1. Test resolvePortfolioSupabaseConfig & isSafePublicAnonKey (bundle pure helpers via esbuild)
const libBundled = await esbuild.build({
  entryPoints: [path.resolve('src/lib/portfolioSupabase.js')],
  bundle: true,
  write: false,
  format: 'esm',
  plugins: [
    {
      name: 'mock-vault-lib',
      setup(build) {
        build.onResolve({ filter: /\/supabase\.js$/ }, (args) => ({
          path: args.path,
          namespace: 'mock-supa',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-supa' }, () => ({
          contents: 'export const supabase = null; export const isSupabaseConfigured = () => false;',
          loader: 'js',
        }));
        build.onResolve({ filter: /^@supabase\/supabase-js$/ }, (args) => ({
          path: args.path,
          namespace: 'mock-sb-pkg',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-sb-pkg' }, () => ({
          contents: 'export function createClient(url, key, opts) { return { url, key, opts }; }',
          loader: 'js',
        }));
      },
    },
  ],
});

const libMod = await import(
  `data:text/javascript;base64,${Buffer.from(libBundled.outputFiles[0].text, 'utf8').toString('base64')}`
);

// 1a. Split Prod-Vault + DEV-CMS mode resolves exclusively to DEV host as separate project
const splitRes = libMod.resolvePortfolioSupabaseConfig({
  VITE_SUPABASE_URL: 'https://riujcltslmmrimjdgyor.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'prod_public_key_placeholder_123456',
  VITE_PORTFOLIO_SUPABASE_URL: 'https://sblxkfjocxzmdyvqonej.supabase.co',
  VITE_PORTFOLIO_SUPABASE_ANON_KEY: 'sb_publishable_dev_public_key_example_123',
});
assert.equal(splitRes.configured, true);
assert.equal(splitRes.isSeparateProject, true);
assert.equal(splitRes.url, 'https://sblxkfjocxzmdyvqonej.supabase.co');

// 1b. Fails closed if Vault is Prod and VITE_PORTFOLIO_SUPABASE_URL is omitted (never falls back to Prod)
const missingSplitRes = libMod.resolvePortfolioSupabaseConfig({
  VITE_SUPABASE_URL: 'https://riujcltslmmrimjdgyor.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'prod_public_key_placeholder_123456',
});
assert.equal(missingSplitRes.configured, false);
assert.match(missingSplitRes.reason, /sblxkfjocxzmdyvqonej\.supabase\.co/);

// 1c. Fails closed if someone attempts to point VITE_PORTFOLIO_SUPABASE_URL to Prod
const prodOverrideRes = libMod.resolvePortfolioSupabaseConfig({
  VITE_SUPABASE_URL: 'https://riujcltslmmrimjdgyor.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'prod_public_key_placeholder_123456',
  VITE_PORTFOLIO_SUPABASE_URL: 'https://riujcltslmmrimjdgyor.supabase.co',
  VITE_PORTFOLIO_SUPABASE_ANON_KEY: 'prod_public_key_placeholder_123456',
});
assert.equal(prodOverrideRes.configured, false);

// 1d. Rejects sb_secret_ and service_role JWTs
const fakeServiceJwt =
  'eyJhbGciOiJIUzI1NiJ9.' +
  Buffer.from(JSON.stringify({ role: 'service_role' }), 'utf8').toString('base64url') +
  '.sig';
assert.equal(libMod.isSafePublicAnonKey('sb_secret_abc123'), false);
assert.equal(libMod.isSafePublicAnonKey(fakeServiceJwt), false);
assert.equal(libMod.isSafePublicAnonKey('sb_publishable_valid_dev_token'), true);
const secretRejectRes = libMod.resolvePortfolioSupabaseConfig({
  VITE_PORTFOLIO_SUPABASE_URL: 'https://sblxkfjocxzmdyvqonej.supabase.co',
  VITE_PORTFOLIO_SUPABASE_ANON_KEY: fakeServiceJwt,
});
assert.equal(secretRejectRes.configured, false);

// 1e. Same-project localhost DEV mode shares Vault client (isSeparateProject = false)
const localSameRes = libMod.resolvePortfolioSupabaseConfig({
  VITE_SUPABASE_URL: 'https://sblxkfjocxzmdyvqonej.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_dev_public_key_example_123',
});
assert.equal(localSameRes.configured, true);
assert.equal(localSameRes.isSeparateProject, false);

// 1f. signInPortfolioCmsOwner rejects non-owner accounts & signs them out immediately
let signedOutNonOwner = false;
const nonOwnerMockClient = {
  auth: {
    signInWithPassword: async () => ({ data: { user: { id: 'non-owner-id', email: 'alice@example.com' } }, error: null }),
    signOut: async () => {
      signedOutNonOwner = true;
    },
  },
  from: () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: { id: 'non-owner-id', is_owner: false }, error: null }),
      }),
    }),
  }),
};
await assert.rejects(
  libMod.signInPortfolioCmsOwner('alice@example.com', 'password123', nonOwnerMockClient),
  /Only the designated DEV vault owner/
);
assert.equal(signedOutNonOwner, true);

// 2. Test PortfolioManagementView DEV CMS auth gate & PortfolioView owner shortcut in JSDOM
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const react = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = react;

async function loadView(entryRelativePath) {
  const bundled = await esbuild.build({
    entryPoints: [path.resolve(entryRelativePath)],
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react-dom'],
    plugins: [
      {
        name: 'mock-contexts',
        setup(build) {
          build.onResolve({ filter: /(AuthContext|PortfolioContext)$/ }, (args) => ({
            path: args.path,
            namespace: 'mock-ctx',
          }));
          build.onLoad({ filter: /.*/, namespace: 'mock-ctx' }, (args) => {
            if (args.path.includes('AuthContext')) {
              return { contents: 'export function useAuth() { return globalThis.__TEST_AUTH__; }', loader: 'js' };
            }
            return { contents: 'export function usePortfolio() { return globalThis.__TEST_PORTFOLIO__; }', loader: 'js' };
          });
        },
      },
    ],
  });

  const code = bundled.outputFiles[0].text
    .replace(/from\s*["']react["']/g, `from ${JSON.stringify(new URL('../node_modules/react/index.js', import.meta.url).href)}`)
    .replace(/from\s*["']react\/jsx-runtime["']/g, `from ${JSON.stringify(new URL('../node_modules/react/jsx-runtime.js', import.meta.url).href)}`);

  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

const { PortfolioManagementView } = await loadView('src/views/PortfolioManagementView.jsx');
const { PortfolioView } = await loadView('src/views/PortfolioView.jsx');

const rootEl = document.getElementById('root');
const root = createRoot(rootEl);

globalThis.__TEST_AUTH__ = { user: { email: 'wa006514@gmail.com' }, isOwner: true, isDemoMode: false };
globalThis.__TEST_PORTFOLIO__ = {
  loading: false,
  saving: false,
  error: null,
  notice: null,
  clearNotice: () => {},
  cleanupQueue: [],
  refreshPortfolio: () => {},
  runServerCleanup: () => {},
  isSeparateCmsProject: true,
  isCmsConfigured: true,
  cmsTargetUrl: 'https://sblxkfjocxzmdyvqonej.supabase.co',
  cmsAuthRequired: true,
  cmsAuthLoading: false,
  cmsAuthError: null,
  loginPortfolioCms: async () => {},
  logoutPortfolioCms: async () => {},
  profile: null,
  certificates: [],
  projects: [],
  skills: [],
  education: [],
  experience: [],
  achievements: [],
  resolveMediaPreviewUrl: async () => '',
};

await act(async () => {
  root.render(react.createElement(PortfolioManagementView));
});
assert.equal(rootEl.textContent.includes('Sign In to DEV Portfolio CMS'), true);
assert.equal(rootEl.textContent.includes('sblxkfjocxzmdyvqonej.supabase.co'), true);

// Unlocked once authenticated to DEV CMS -> all 7 section tabs appear
globalThis.__TEST_PORTFOLIO__.cmsAuthRequired = false;
globalThis.__TEST_PORTFOLIO__.profile = {
  id: '10000000-0000-4000-8000-000000000001',
  brand_name: 'MR. Waleed Ahmed Siddiqui',
  full_name: 'Waleed Ahmed Siddiqui',
  dynamic_roles: ['Data Scientist'],
  headline: 'Headline',
  bio: 'Bio',
  status: 'published',
};
await act(async () => {
  root.render(react.createElement(PortfolioManagementView));
});
for (const label of ['Profile & About', 'Certificates', 'Projects', 'Skills', 'Education', 'Experience', 'Achievements']) {
  assert.equal(rootEl.textContent.includes(label), true, `Missing CMS tab: ${label}`);
}
assert.equal(rootEl.textContent.includes('DEV CMS Connected'), true);

// PortfolioView shows owner shortcut button to open Portfolio Management
let openedCms = false;
await act(async () => {
  root.render(react.createElement(PortfolioView, { onOpenCms: () => { openedCms = true; } }));
});
assert.equal(rootEl.textContent.includes('Open Portfolio Management'), true);
const btn = Array.from(rootEl.querySelectorAll('button')).find((b) => b.textContent.includes('Open Portfolio Management'));
await act(async () => {
  btn.click();
});
assert.equal(openedCms, true);

await act(async () => {
  root.unmount();
});

console.log('✓ Split Prod-Vault vs DEV-CMS client isolation, non-owner rejection & DEV CMS UI verified.');
console.log('--- ALL SPLIT CLIENT SECURITY TESTS PASSED ---');
