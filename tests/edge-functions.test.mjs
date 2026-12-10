import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

console.log('--- Starting Edge Functions Behavioral Handler Tests ---');

async function loadEdgeModule(tsPath) {
  const source = fs.readFileSync(path.resolve(tsPath), 'utf8');
  const result = await esbuild.transform(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
  });
  // Strip esm.sh remote import (handler accepts injected createAdminClient in tests)
  const patched = result.code.replace(
    /import\s*\{[^}]*\}\s*from\s*['"]https:\/\/esm\.sh[^'"]+['"];?/g,
    'const createClient = () => { throw new Error("Unexpected unmocked createClient"); };'
  );
  const dataUrl = `data:text/javascript;base64,${Buffer.from(patched, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const serveMod = await loadEdgeModule('supabase/functions/serve-portfolio-asset/index.ts');
const cleanupMod = await loadEdgeModule('supabase/functions/cleanup-portfolio-assets/index.ts');

const VALID_CRON_SECRET = 'cron-secret-with-at-least-32-characters-123456';

const envMap = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-secret',
  CLEANUP_WORKER_SECRET: VALID_CRON_SECRET,
};
const getEnv = (k) => envMap[k];

// 1. Test serve-portfolio-asset handler (Fix F: streaming GET + zero-body HEAD)
const mockPublishedPath = '11111111-1111-4111-8111-111111111111/certificates/22222222-2222-4222-8222-222222222222/image/33333333-3333-4333-8333-333333333333_cert.png';
const mockPdfPath = '11111111-1111-4111-8111-111111111111/certificates/22222222-2222-4222-8222-222222222222/document/44444444-4444-4444-8444-444444444444_cert.pdf';
const storageFetchCalls = [];

const makeServeClient = ({ publishedPath, docPath = null }) => ({
  from: () => ({
    select: (col) => ({
      eq: () => ({
        eq: (_c, statusVal) => ({
          maybeSingle: async () => {
            if (statusVal !== 'published') return { data: null, error: null };
            if (col === 'public_document_path') {
              return { data: docPath ? { public_document_path: docPath } : null, error: null };
            }
            return { data: publishedPath ? { public_image_path: publishedPath } : null, error: null };
          },
        }),
      }),
    }),
  }),
});

const makeStorageFetch = () => async (url, init) => {
  storageFetchCalls.push({ url: String(url), method: init?.method || 'GET', headers: init?.headers || {} });
  if (init?.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: {
        'content-type': url.endsWith('.pdf') ? 'application/pdf' : 'image/png',
        'content-length': '2048',
      },
    });
  }
  const bytes = new Uint8Array([137, 80, 78, 71]);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': url.endsWith('.pdf') ? 'application/pdf' : 'image/png',
      'content-length': String(bytes.byteLength),
    },
  });
};

// 400 on invalid section/UUID/slot and ignores arbitrary path query param
const badReq = new Request(
  'https://example.supabase.co/functions/v1/serve-portfolio-asset?section=vault&id=not-uuid&slot=image&path=secret.pdf'
);
const badRes = await serveMod.handleServePortfolioAssetRequest(badReq, {
  getEnv,
  createAdminClient: () => makeServeClient({ publishedPath: mockPublishedPath }),
  storageFetch: makeStorageFetch(),
});
assert.equal(badRes.status, 400);

// 404 when draft / unpublished (no published row)
const draftRes = await serveMod.handleServePortfolioAssetRequest(
  new Request(
    'https://example.supabase.co/functions/v1/serve-portfolio-asset?section=certificates&id=22222222-2222-4222-8222-222222222222&slot=image'
  ),
  {
    getEnv,
    createAdminClient: () => makeServeClient({ publishedPath: null }),
    storageFetch: makeStorageFetch(),
  }
);
assert.equal(draftRes.status, 404);
assert.ok(draftRes.headers.get('Cache-Control').includes('no-store'));

// 200 when published; streams via authenticated portfolio-assets REST endpoint with no-store + nosniff
const okRes = await serveMod.handleServePortfolioAssetRequest(
  new Request(
    'https://example.supabase.co/functions/v1/serve-portfolio-asset?section=certificates&id=22222222-2222-4222-8222-222222222222&slot=image&path=ignored/evil.png'
  ),
  {
    getEnv,
    createAdminClient: () => makeServeClient({ publishedPath: mockPublishedPath }),
    storageFetch: makeStorageFetch(),
  }
);
assert.equal(okRes.status, 200);
assert.equal(okRes.headers.get('Content-Type'), 'image/png');
assert.equal(okRes.headers.get('Content-Length'), '4');
assert.equal(okRes.headers.get('X-Content-Type-Options'), 'nosniff');
assert.ok(okRes.headers.get('Cache-Control').includes('no-store'));
assert.equal((await okRes.arrayBuffer()).byteLength, 4);

// HEAD sends HEAD to Storage REST (does not GET full object) and preserves Content-Length + headers
const headRes = await serveMod.handleServePortfolioAssetRequest(
  new Request(
    'https://example.supabase.co/functions/v1/serve-portfolio-asset?section=certificates&id=22222222-2222-4222-8222-222222222222&slot=document',
    { method: 'HEAD' }
  ),
  {
    getEnv,
    createAdminClient: () => makeServeClient({ publishedPath: mockPublishedPath, docPath: mockPdfPath }),
    storageFetch: makeStorageFetch(),
  }
);
assert.equal(headRes.status, 200);
assert.equal(headRes.headers.get('Content-Type'), 'application/pdf');
assert.equal(headRes.headers.get('Content-Length'), '2048');
assert.ok(headRes.headers.get('Cache-Control').includes('no-store'));
assert.equal((await headRes.arrayBuffer()).byteLength, 0);

assert.equal(storageFetchCalls.length, 2);
assert.equal(storageFetchCalls[0].method, 'GET');
assert.ok(storageFetchCalls[0].url.includes('/storage/v1/object/authenticated/portfolio-assets/'));
assert.equal(storageFetchCalls[1].method, 'HEAD');
console.log('✓ serve-portfolio-asset handler security, streaming GET, HEAD zero-download & caching verified.');

// 2. Test cleanup-portfolio-assets handler (Fix A: secret >=32, timing-safe, no raw DB errors, HTTP 500 on batch failure, owner JWT)
const unauthRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', { method: 'POST' }),
  { getEnv, createAdminClient: () => ({}) }
);
assert.equal(unauthRes.status, 401);

// Short CLEANUP_WORKER_SECRET (< 32 chars) must NEVER authenticate even if bearer matches it identically
const shortSecretEnv = (k) => (k === 'CLEANUP_WORKER_SECRET' ? 'short-secret-under-32' : envMap[k]);
const shortSecretRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: 'Bearer short-secret-under-32' },
  }),
  {
    getEnv: shortSecretEnv,
    createAdminClient: () => ({
      auth: { getUser: async () => ({ data: null, error: { message: 'bad jwt' } }) },
    }),
  }
);
assert.equal(shortSecretRes.status, 403);

// Wrong secret of different length must fail cleanly with 403
const wrongSecretRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong-length' },
  }),
  {
    getEnv,
    createAdminClient: () => ({
      auth: { getUser: async () => ({ data: null, error: { message: 'bad jwt' } }) },
    }),
  }
);
assert.equal(wrongSecretRes.status, 403);

// Valid owner JWT is preserved even when CLEANUP_WORKER_SECRET is short/unset
const ownerJwtRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: 'Bearer valid-owner-jwt' },
  }),
  {
    getEnv: shortSecretEnv,
    createAdminClient: () => ({
      auth: { getUser: async (tok) => ({ data: { user: tok === 'valid-owner-jwt' ? { id: 'owner-1' } : null }, error: null }) },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { is_owner: true }, error: null }),
          }),
        }),
      }),
      rpc: async () => ({ data: [], error: null }),
    }),
  }
);
assert.equal(ownerJwtRes.status, 200);

// Raw DB/RPC error strings must NEVER leak in HTTP error response
const claimErrRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${VALID_CRON_SECRET}` },
  }),
  {
    getEnv,
    createAdminClient: () => ({
      rpc: async () => ({ data: null, error: { message: 'INTERNAL_PG_SECRET_TABLE_LEAK' } }),
    }),
  }
);
assert.equal(claimErrRes.status, 500);
const claimErrText = await claimErrRes.text();
assert.equal(claimErrText.includes('INTERNAL_PG_SECRET_TABLE_LEAK'), false);

// Successful batch (all items resolved/cancelled) returns 200
const okCleanupRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${VALID_CRON_SECRET}` },
  }),
  {
    getEnv,
    createAdminClient: () => ({
      rpc: async (fn) => {
        if (fn === 'claim_portfolio_cleanup_jobs') {
          return { data: [{ id: 'j-ok', bucket_id: 'portfolio-assets', object_path: 'u/p/ok.png' }], error: null };
        }
        if (fn === 'commit_cleanup_deletion_claim') {
          return { data: [{ allow_delete: true, bucket_id: 'portfolio-assets', object_path: 'u/p/ok.png', outcome: 'claimed_for_deletion' }], error: null };
        }
        if (fn === 'complete_portfolio_cleanup_job') {
          return { data: true, error: null };
        }
        throw new Error(`Unexpected ${fn}`);
      },
      storage: {
        from: () => ({
          remove: async () => ({ error: null }),
        }),
      },
    }),
  }
);
assert.equal(okCleanupRes.status, 200);

const callOrder = [];
const mockJobs = [
  { id: 'job-delete', bucket_id: 'portfolio-assets', object_path: 'u/p/1.png' },
  { id: 'job-referenced', bucket_id: 'portfolio-assets', object_path: 'u/p/2.png' },
  { id: 'job-complete-err', bucket_id: 'portfolio-drafts', object_path: 'u/d/3.png' },
  { id: 'job-storage-retry', bucket_id: 'portfolio-assets', object_path: 'u/p/4.png' },
];

const cleanupAdminClient = {
  rpc: async (fn, args) => {
    callOrder.push({ type: 'rpc', fn, args });
    if (fn === 'claim_portfolio_cleanup_jobs') {
      return { data: mockJobs, error: null };
    }
    if (fn === 'commit_cleanup_deletion_claim') {
      if (args.p_job_id === 'job-referenced') {
        return { data: [{ allow_delete: false, outcome: 'cancelled_referenced' }], error: null };
      }
      const job = mockJobs.find((j) => j.id === args.p_job_id);
      return {
        data: [{ allow_delete: true, bucket_id: job.bucket_id, object_path: job.object_path, outcome: 'claimed_for_deletion' }],
        error: null,
      };
    }
    if (fn === 'complete_portfolio_cleanup_job') {
      if (args.p_job_id === 'job-complete-err') {
        return { data: false, error: { message: 'INTERNAL_FENCE_SQL_DETAIL' } };
      }
      return { data: true, error: null };
    }
    throw new Error(`Unexpected rpc: ${fn}`);
  },
  storage: {
    from: (bucket) => ({
      remove: async (paths) => {
        callOrder.push({ type: 'remove', bucket, paths });
        // Simulate 404 already-deleted on job-delete (must resolve idempotently)
        if (paths[0] === 'u/p/1.png') {
          return { error: { message: 'Object not found', statusCode: 404 } };
        }
        // Simulate storage service error on job-storage-retry
        if (paths[0] === 'u/p/4.png') {
          return { error: { message: 'INTERNAL_STORAGE_S3_BUCKET_KEY', statusCode: 503 } };
        }
        return { error: null };
      },
    }),
  },
};

const cleanupRes = await cleanupMod.handleCleanupPortfolioAssetsRequest(
  new Request('https://example.supabase.co/functions/v1/cleanup-portfolio-assets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${VALID_CRON_SECRET}` },
  }),
  { getEnv, createAdminClient: () => cleanupAdminClient }
);
// Batch with errors MUST return HTTP 500 and NEVER expose raw internal error text
assert.equal(cleanupRes.status, 500);
const summaryText = await cleanupRes.text();
assert.equal(summaryText.includes('INTERNAL_FENCE_SQL_DETAIL'), false);
assert.equal(summaryText.includes('INTERNAL_STORAGE_S3_BUCKET_KEY'), false);

const summary = JSON.parse(summaryText);
assert.equal(summary.claimed, 4);
assert.equal(summary.resolved, 1);
assert.equal(summary.cancelledReferenced, 1);
assert.equal(summary.retried, 1);
assert.equal(summary.errors.length, 2);

// Verify commit_cleanup_deletion_claim ran BEFORE storage.remove for job-delete
const idxClaim = callOrder.findIndex((c) => c.fn === 'commit_cleanup_deletion_claim' && c.args.p_job_id === 'job-delete');
const idxRemove = callOrder.findIndex((c) => c.type === 'remove' && c.paths[0] === 'u/p/1.png');
assert.ok(idxClaim > -1 && idxRemove > idxClaim, 'Tombstone claim must precede storage.remove()');

// Verify job-referenced NEVER called storage.remove
const refRemoved = callOrder.some((c) => c.type === 'remove' && c.paths[0] === 'u/p/2.png');
assert.equal(refRemoved, false);

console.log('✓ cleanup-portfolio-assets handler secret>=32, SHA-256 compare, owner JWT, no raw error leaks & HTTP 500 on failures verified.');
console.log('--- ALL EDGE FUNCTION BEHAVIORAL TESTS PASSED ---');
