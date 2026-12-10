import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { JSDOM } from 'jsdom';
import {
  PORTFOLIO_MAX_FILE_SIZE_BYTES,
  validatePortfolioAssetFile,
  buildImmutablePortfolioPath,
  sanitizeSectionPayload,
  clearRecordMediaSlots,
  savePortfolioItem,
  setPortfolioItemStatus,
  deletePortfolioItem,
  reorderPortfolioItems,
  retryFailedAndRunCleanup,
} from '../src/services/portfolioService.js';

console.log('--- Starting PortfolioService Behavioral & Lifecycle Tests ---');

const OWNER_UID = '11111111-1111-4111-8111-111111111111';

function createMockSupabase({ failDbOnTable = null } = {}) {
  const events = [];
  const storageObjects = new Map();

  const makeQuery = (table) => {
    const chain = {
      _payload: null,
      update: (p) => {
        chain._op = 'update';
        chain._payload = p;
        return chain;
      },
      insert: (p) => {
        chain._op = 'insert';
        chain._payload = p;
        return chain;
      },
      delete: () => {
        chain._op = 'delete';
        return chain;
      },
      eq: (_col, val) => {
        chain._eq = val;
        if (chain._op === 'delete') {
          events.push({ type: 'db_delete', table, id: val });
          return Promise.resolve({ error: null });
        }
        return chain;
      },
      select: () => chain,
      single: async () => {
        if (failDbOnTable === table) {
          return { data: null, error: { message: 'Simulated DB constraint failure' } };
        }
        const row = Array.isArray(chain._payload) ? chain._payload[0] : chain._payload;
        events.push({ type: `db_${chain._op}`, table, row });
        return { data: { id: row?.id || chain._eq || 'row-1', ...row }, error: null };
      },
    };
    return chain;
  };

  return {
    events,
    storageObjects,
    auth: {
      getUser: async () => ({ data: { user: { id: OWNER_UID } }, error: null }),
    },
    rpc: async (fn, args) => {
      events.push({ type: 'rpc', fn, args });
      return { data: true, error: null };
    },
    functions: {
      invoke: async (name) => {
        events.push({ type: 'invoke', name });
        return { data: { resolved: 1 }, error: null };
      },
    },
    from: (table) => makeQuery(table),
    storage: {
      from: (bucket) => ({
        upload: async (objectPath, blob) => {
          events.push({ type: 'storage_upload', bucket, objectPath });
          storageObjects.set(`${bucket}:${objectPath}`, blob);
          return { data: { path: objectPath }, error: null };
        },
        download: async (objectPath) => {
          events.push({ type: 'storage_download', bucket, objectPath });
          const blob = storageObjects.get(`${bucket}:${objectPath}`) || new Blob(['ok']);
          return { data: blob, error: null };
        },
      }),
    },
  };
}

// 1. Unit checks for path, validation & allowlist
const p1 = buildImmutablePortfolioPath({
  userId: OWNER_UID,
  section: 'certificates',
  itemId: 'item-1',
  slot: 'image',
  filename: '../evil photo.png',
});
const p2 = buildImmutablePortfolioPath({
  userId: OWNER_UID,
  section: 'certificates',
  itemId: 'item-1',
  slot: 'image',
  filename: '../evil photo.png',
});
assert.notEqual(p1, p2);
assert.ok(!/(^|\/)(\.\.?)(\/|$)/.test(p1));
assert.equal(validatePortfolioAssetFile({ name: 'x.pdf', size: 100, type: 'application/pdf' }, 'image').valid, false);
assert.equal(validatePortfolioAssetFile({ name: 'x.pdf', size: PORTFOLIO_MAX_FILE_SIZE_BYTES + 1, type: 'application/pdf' }, 'document').valid, false);

const sanitized = sanitizeSectionPayload('certificates', { title: 'Cert', user_id: 'bad', singleton_guard: false });
assert.equal('user_id' in sanitized, false);
assert.equal('singleton_guard' in sanitized, false);

// 2. Recoverable draft upload: registers intent on portfolio-drafts BEFORE upload & clears on commit
const sbDraftOk = createMockSupabase();
const fakeImg = { name: 'cert.png', size: 512, type: 'image/png' };
const savedDraft = await savePortfolioItem({
  section: 'certificates',
  values: { title: 'Draft Cert', issuer: 'FAST' },
  files: { image: fakeImg },
  targetStatus: 'draft',
  client: sbDraftOk,
});
assert.ok(savedDraft.draft_image_path);
assert.equal(savedDraft.public_image_path, null);

const idxDraftIntent = sbDraftOk.events.findIndex(
  (e) => e.type === 'rpc' && e.fn === 'register_portfolio_publish_intent' && e.args.p_bucket_id === 'portfolio-drafts'
);
const idxDraftUpload = sbDraftOk.events.findIndex((e) => e.type === 'storage_upload' && e.bucket === 'portfolio-drafts');
const idxDraftClear = sbDraftOk.events.findIndex(
  (e) => e.type === 'rpc' && e.fn === 'clear_portfolio_publish_intent' && e.args.p_bucket_id === 'portfolio-drafts'
);
assert.ok(idxDraftIntent > -1 && idxDraftUpload > idxDraftIntent && idxDraftClear > idxDraftUpload);

// 3. DB write failure leaves publish_rollback intent active in queue (never cleared) and triggers worker
const sbDraftFail = createMockSupabase({ failDbOnTable: 'portfolio_certificates' });
await assert.rejects(
  savePortfolioItem({
    section: 'certificates',
    values: { title: 'Fails', issuer: 'FAST' },
    files: { image: fakeImg },
    targetStatus: 'draft',
    client: sbDraftFail,
  }),
  /Simulated DB constraint failure/
);
assert.equal(sbDraftFail.events.some((e) => e.fn === 'register_portfolio_publish_intent'), true);
assert.equal(sbDraftFail.events.some((e) => e.fn === 'clear_portfolio_publish_intent'), false);
assert.equal(sbDraftFail.events.some((e) => e.type === 'invoke' && e.name === 'cleanup-portfolio-assets'), true);

// 4. Fix B: clearSlots clears managed paths AND static/external URL even if pre-filled values passed
const sbClear = createMockSupabase();
const cleared = await savePortfolioItem({
  section: 'certificates',
  existingItem: {
    id: 'cert-1',
    title: 'Cert',
    issuer: 'FAST',
    public_image_path: `${OWNER_UID}/certificates/cert-1/image/old.png`,
    image_url: 'codercup.jpeg',
    status: 'published',
  },
  values: { title: 'Cert', issuer: 'FAST', image_url: 'codercup.jpeg' },
  clearSlots: ['image'],
  targetStatus: 'published',
  client: sbClear,
});
assert.equal(cleared.public_image_path, null);
assert.equal(cleared.draft_image_path, null);
assert.equal(cleared.image_url, null);

// Fix E: clearRecordMediaSlots (used by PortfolioContext Demo Mode) clears both paths and fallback URL
const demoCleared = clearRecordMediaSlots(
  'projects',
  {
    id: 'proj-1',
    title: 'Demo',
    public_thumbnail_path: 'u/projects/p/thumbnail/x.png',
    draft_thumbnail_path: 'u/projects/p/thumbnail/y.png',
    thumbnail_url: 'https://example.com/img.png',
  },
  ['thumbnail']
);
assert.equal(demoCleared.public_thumbnail_path, null);
assert.equal(demoCleared.draft_thumbnail_path, null);
assert.equal(demoCleared.thumbnail_url, null);

// Fix B UI regression: Render real CrudSectionManager in JSDOM -> Edit -> Clear Existing -> Save & Publish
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

const capturedSaveCalls = [];
const seededCert = {
  id: 'cert-ui-1',
  title: 'ACM Cup',
  issuer: 'ACM',
  public_image_path: `${OWNER_UID}/certificates/cert-ui-1/image/pub.png`,
  image_url: 'codercup.jpeg',
  document_url: 'waleed_coderscup.pdf',
  status: 'published',
  display_order: 1,
};

const bundled = await esbuild.build({
  entryPoints: [path.resolve('src/components/portfolio-cms/CrudSectionManager.jsx')],
  bundle: true,
  write: false,
  format: 'esm',
  jsx: 'automatic',
  external: ['react', 'react-dom'],
  plugins: [
    {
      name: 'mock-portfolio-ctx',
      setup(build) {
        build.onResolve({ filter: /PortfolioContext$/ }, () => ({
          path: 'mock-portfolio-ctx',
          namespace: 'mock-ctx',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-ctx' }, () => ({
          contents: `
            export function usePortfolio() {
              return globalThis.__TEST_PORTFOLIO_CTX__;
            }
          `,
          loader: 'js',
        }));
      },
    },
  ],
});

const codeWithAbsoluteImports = bundled.outputFiles[0].text
  .replace(/from\s*["']react["']/g, `from ${JSON.stringify(new URL('../node_modules/react/index.js', import.meta.url).href)}`)
  .replace(/from\s*["']react\/jsx-runtime["']/g, `from ${JSON.stringify(new URL('../node_modules/react/jsx-runtime.js', import.meta.url).href)}`);

globalThis.__TEST_PORTFOLIO_CTX__ = {
  certificates: [seededCert],
  saving: false,
  saveItem: async (args) => {
    capturedSaveCalls.push(args);
    return { ...seededCert, ...args.values, public_image_path: null, draft_image_path: null };
  },
  togglePublishStatus: async () => {},
  removeItem: async () => {},
  moveItem: async () => {},
  resolveMediaPreviewUrl: async () => 'https://signed.example/cert.png',
};

const crudModUrl = `data:text/javascript;base64,${Buffer.from(codeWithAbsoluteImports, 'utf8').toString('base64')}`;
const { CrudSectionManager } = await import(crudModUrl);

const rootEl = document.getElementById('root');
const root = createRoot(rootEl);
await act(async () => {
  root.render(react.createElement(CrudSectionManager, { section: 'certificates' }));
});

const editBtn = Array.from(rootEl.querySelectorAll('button')).find((b) => b.textContent.includes('Edit'));
assert.ok(editBtn, 'Edit button must render');
await act(async () => {
  editBtn.click();
});

const clearBtns = Array.from(rootEl.querySelectorAll('button')).filter((b) => b.textContent.includes('Clear Existing'));
assert.ok(clearBtns.length >= 1, 'Clear Existing button must render for seeded image slot');
await act(async () => {
  clearBtns[0].click();
});

const publishBtn = Array.from(rootEl.querySelectorAll('button')).find((b) => b.textContent.includes('Save & Publish'));
assert.ok(publishBtn, 'Save & Publish button must render');
await act(async () => {
  publishBtn.click();
});

assert.equal(capturedSaveCalls.length, 1);
assert.deepEqual(capturedSaveCalls[0].clearSlots, ['image']);
assert.equal(capturedSaveCalls[0].values.image_url, null, 'Clearing existing image must clear pre-filled image_url so saving never restores it');
assert.equal(capturedSaveCalls[0].values.document_url, 'waleed_coderscup.pdf', 'Uncleared slot URL must remain untouched');
await act(async () => {
  root.unmount();
});
console.log('✓ CrudSectionManager Clear Existing + Demo Mode clearSlots regressions verified.');

// 5. Unpublish copies from portfolio-assets -> portfolio-drafts and clears public path
const sbUnpub = createMockSupabase();
const unpublished = await setPortfolioItemStatus({
  section: 'certificates',
  item: {
    id: 'cert-1',
    title: 'Cert',
    issuer: 'FAST',
    public_image_path: `${OWNER_UID}/certificates/cert-1/image/live.png`,
    status: 'published',
  },
  targetStatus: 'draft',
  client: sbUnpub,
});
assert.equal(unpublished.status, 'draft');
assert.equal(unpublished.public_image_path, null);
assert.ok(unpublished.draft_image_path);

// 6. Delete, batch reorder, and failed-cleanup retry RPC calls
await deletePortfolioItem({ section: 'certificates', itemId: 'cert-1', client: sbUnpub });
assert.equal(sbUnpub.events.some((e) => e.type === 'db_delete' && e.id === 'cert-1'), true);

await reorderPortfolioItems({ section: 'projects', orderedIds: ['p2', 'p1'], client: sbUnpub });
assert.equal(
  sbUnpub.events.some((e) => e.fn === 'reorder_portfolio_items' && e.args.p_section === 'projects'),
  true
);

await retryFailedAndRunCleanup(sbUnpub);
assert.equal(sbUnpub.events.some((e) => e.fn === 'retry_failed_portfolio_cleanup_jobs'), true);
assert.equal(sbUnpub.events.some((e) => e.type === 'invoke' && e.name === 'cleanup-portfolio-assets'), true);

console.log('--- ALL PORTFOLIOSERVICE BEHAVIORAL TESTS PASSED ---');
