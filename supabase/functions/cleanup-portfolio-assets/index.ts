// ==============================================================================
// Edge Function: cleanup-portfolio-assets
// Purpose: Trusted server-side worker that drains portfolio_asset_cleanup_queue
//          using processing leases, durable tombstones, reference verification,
//          and worker-ID fencing.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const MIN_CLEANUP_SECRET_LENGTH = 32;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
};

async function timingSafeSecretEquals(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function isObjectNotFoundError(err: { message?: string; statusCode?: string | number } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('not found') || msg.includes('no such object') || String(err.statusCode) === '404';
}

export async function handleCleanupPortfolioAssetsRequest(
  req: Request,
  deps?: {
    getEnv?: (key: string) => string | undefined;
    createAdminClient?: (url: string, key: string) => any;
  }
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const getEnv = deps?.getEnv || ((k: string) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined));
  const supabaseUrl = getEnv('SUPABASE_URL');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  const cronSecret = getEnv('CLEANUP_WORKER_SECRET') || '';

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server credentials' }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!bearerToken) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const makeClient =
    deps?.createAdminClient ||
    ((u: string, k: string) =>
      createClient(u, k, { auth: { persistSession: false, autoRefreshToken: false } }));

  const supabaseAdmin = makeClient(supabaseUrl, serviceRoleKey);

  // Authorize either high-entropy cron secret (>= 32 chars) OR verified vault owner JWT
  let authorized =
    cronSecret.length >= MIN_CLEANUP_SECRET_LENGTH &&
    (await timingSafeSecretEquals(bearerToken, cronSecret));

  if (!authorized) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(bearerToken);
    if (!userErr && userData?.user?.id) {
      const { data: profile } = await supabaseAdmin
        .from('user_profiles')
        .select('is_owner')
        .eq('id', userData.user.id)
        .maybeSingle();

      if (profile?.is_owner === true) {
        authorized = true;
      }
    }
  }

  if (!authorized) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const workerId = crypto.randomUUID();
  const leaseSeconds = 120;

  // 1. Atomically claim pending jobs and reclaim expired processing/deleting leases
  const { data: jobs, error: claimErr } = await supabaseAdmin.rpc('claim_portfolio_cleanup_jobs', {
    p_limit: 25,
    p_lease_seconds: leaseSeconds,
    p_worker_id: workerId,
  });

  if (claimErr) {
    console.error('[cleanup-portfolio-assets] claim_portfolio_cleanup_jobs failed:', claimErr.message);
    return new Response(JSON.stringify({ error: 'Cleanup job claim failed' }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const summary = {
    workerId,
    claimed: (jobs || []).length,
    resolved: 0,
    cancelledReferenced: 0,
    retried: 0,
    skippedLeaseLost: 0,
    errors: [] as string[],
  };

  for (const job of jobs || []) {
    // 2. Commit durable tombstone BEFORE any external storage.remove() call
    const { data: claimRows, error: commitErr } = await supabaseAdmin.rpc(
      'commit_cleanup_deletion_claim',
      {
        p_job_id: job.id,
        p_worker_id: workerId,
        p_lease_seconds: leaseSeconds,
      }
    );

    if (commitErr) {
      console.error(`[cleanup-portfolio-assets] commit_cleanup_deletion_claim failed (${job.id}):`, commitErr.message);
      summary.errors.push(`${job.id}: Deletion claim failed`);
      continue;
    }

    const claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
    if (!claim || !claim.allow_delete) {
      if (claim?.outcome === 'cancelled_referenced') {
        summary.cancelledReferenced += 1;
      } else {
        summary.skippedLeaseLost += 1;
      }
      continue;
    }

    // Never touch 'vault' bucket under any circumstance
    if (claim.bucket_id !== 'portfolio-assets' && claim.bucket_id !== 'portfolio-drafts') {
      summary.errors.push(`${job.id}: Disallowed storage bucket`);
      continue;
    }

    // 3. Perform external storage removal (safe because tombstone is durably committed)
    const { error: removeErr } = await supabaseAdmin.storage
      .from(claim.bucket_id)
      .remove([claim.object_path]);

    if (!removeErr || isObjectNotFoundError(removeErr)) {
      const { data: completeOk, error: completeErr } = await supabaseAdmin.rpc(
        'complete_portfolio_cleanup_job',
        {
          p_job_id: job.id,
          p_worker_id: workerId,
          p_outcome: 'resolved',
          p_error: null,
          p_max_attempts: 10,
        }
      );

      if (completeErr || completeOk === false) {
        console.error(`[cleanup-portfolio-assets] resolve RPC failed (${job.id}):`, completeErr?.message || 'fence mismatch');
        summary.errors.push(`${job.id}: Cleanup completion update failed`);
      } else {
        summary.resolved += 1;
      }
    } else {
      console.error(`[cleanup-portfolio-assets] storage remove failed (${job.id}):`, removeErr.message);
      const { data: retryOk, error: completeErr } = await supabaseAdmin.rpc(
        'complete_portfolio_cleanup_job',
        {
          p_job_id: job.id,
          p_worker_id: workerId,
          p_outcome: 'retry',
          p_error: 'Storage removal failed',
          p_max_attempts: 10,
        }
      );

      if (completeErr || retryOk === false) {
        console.error(`[cleanup-portfolio-assets] retry RPC failed (${job.id}):`, completeErr?.message || 'fence mismatch');
        summary.errors.push(`${job.id}: Storage removal and retry state update failed`);
      } else {
        summary.retried += 1;
        summary.errors.push(`${job.id}: Storage removal failed`);
      }
    }
  }

  return new Response(JSON.stringify(summary), {
    status: summary.errors.length > 0 ? 500 : 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

if (typeof Deno !== 'undefined') {
  Deno.serve((req: Request) => handleCleanupPortfolioAssetsRequest(req));
}
