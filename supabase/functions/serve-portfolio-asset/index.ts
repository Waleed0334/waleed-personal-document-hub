// ==============================================================================
// Edge Function: serve-portfolio-asset
// Purpose: Public read gateway for published CMS portfolio media.
//          Verifies live status = 'published' in PostgreSQL before streaming
//          exclusively from the private 'portfolio-assets' bucket.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_PATH_RE = /^[0-9a-f-]{36}\/(profile|certificates|projects|achievements)\/[0-9a-f-]{36}\/(image|resume|document|thumbnail)\/[A-Za-z0-9._-]+$/;
const TRAVERSAL_RE = /(^|\/)(\.\.?)(\/|$)/;

const SECTION_SLOT_MAP: Record<string, { table: string; slots: Record<string, string> }> = {
  profile: {
    table: 'portfolio_profile',
    slots: {
      image: 'public_image_path',
      resume: 'public_resume_path',
    },
  },
  certificates: {
    table: 'portfolio_certificates',
    slots: {
      image: 'public_image_path',
      document: 'public_document_path',
    },
  },
  projects: {
    table: 'portfolio_projects',
    slots: {
      thumbnail: 'public_thumbnail_path',
    },
  },
  achievements: {
    table: 'portfolio_achievements',
    slots: {
      image: 'public_image_path',
    },
  },
};

const ALLOWED_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  'CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
};

function inferContentType(storagePath: string, blobType?: string): string | null {
  if (blobType && ALLOWED_CONTENT_TYPES.has(blobType.split(';')[0].trim().toLowerCase())) {
    return blobType.split(';')[0].trim().toLowerCase();
  }
  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return null;
}

function encodeStorageObjectPath(storagePath: string): string {
  return storagePath.split('/').map(encodeURIComponent).join('/');
}

export async function handleServePortfolioAssetRequest(
  req: Request,
  deps?: {
    getEnv?: (key: string) => string | undefined;
    createAdminClient?: (url: string, key: string) => any;
    storageFetch?: typeof fetch;
  }
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const getEnv = deps?.getEnv || ((k: string) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined));
  const supabaseUrl = getEnv('SUPABASE_URL');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response('Server misconfiguration', {
      status: 500,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const url = new URL(req.url);
  const section = url.searchParams.get('section') ?? '';
  const id = url.searchParams.get('id') ?? '';
  const slot = url.searchParams.get('slot') ?? '';

  const sectionConfig = SECTION_SLOT_MAP[section];
  if (!sectionConfig || !UUID_RE.test(id) || !(slot in sectionConfig.slots)) {
    return new Response('Invalid asset descriptor', {
      status: 400,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const column = sectionConfig.slots[slot];
  const makeClient =
    deps?.createAdminClient ||
    ((u: string, k: string) =>
      createClient(u, k, { auth: { persistSession: false, autoRefreshToken: false } }));

  const supabaseAdmin = makeClient(supabaseUrl, serviceRoleKey);

  // 1. Derive authoritative storage path strictly from published database row
  const { data: row, error: dbError } = await supabaseAdmin
    .from(sectionConfig.table)
    .select(column)
    .eq('id', id)
    .eq('status', 'published')
    .maybeSingle();

  if (dbError) {
    return new Response('Asset lookup failed', {
      status: 500,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const storagePath = row ? (row as Record<string, string | null>)[column] : null;
  if (!storagePath || TRAVERSAL_RE.test(storagePath) || !STORAGE_PATH_RE.test(storagePath)) {
    return new Response('Not Found', {
      status: 404,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const rawFilename = storagePath.split('/').pop() || 'asset';
  const safeFilename = rawFilename.replace(/[^A-Za-z0-9._-]/g, '_');

  // 2. Prefer direct authenticated Storage REST stream/HEAD so GET avoids buffering up to 25MB
  //    in Edge Function RAM and HEAD avoids downloading object bytes.
  const useDirectStorageFetch = typeof deps?.storageFetch === 'function' || !deps?.createAdminClient;

  if (useDirectStorageFetch) {
    const fetchImpl = deps?.storageFetch || fetch;
    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const storageUrl = `${baseUrl}/storage/v1/object/authenticated/portfolio-assets/${encodeStorageObjectPath(storagePath)}`;
    const storageRes = await fetchImpl(storageUrl, {
      method: req.method,
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
      },
    });

    if (!storageRes.ok) {
      if (storageRes.body) {
        await storageRes.body.cancel().catch(() => {});
      }
      return new Response('Not Found', {
        status: 404,
        headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
      });
    }

    const contentType = inferContentType(storagePath, storageRes.headers.get('content-type') || undefined);
    if (!contentType) {
      if (storageRes.body) {
        await storageRes.body.cancel().catch(() => {});
      }
      return new Response('Unsupported Media Type', {
        status: 415,
        headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
      });
    }

    const responseHeaders: Record<string, string> = {
      ...CORS_HEADERS,
      ...NO_STORE_HEADERS,
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
    };
    const contentLength = storageRes.headers.get('content-length');
    if (contentLength && /^\d+$/.test(contentLength)) {
      responseHeaders['Content-Length'] = contentLength;
    }

    if (req.method === 'HEAD') {
      if (storageRes.body) {
        await storageRes.body.cancel().catch(() => {});
      }
      return new Response(null, { status: 200, headers: responseHeaders });
    }

    return new Response(storageRes.body, {
      status: 200,
      headers: responseHeaders,
    });
  }

  // Fallback for injected test clients without storageFetch
  const bucketClient = supabaseAdmin.storage.from('portfolio-assets');
  if (req.method === 'HEAD' && typeof bucketClient.info === 'function') {
    const { data: infoData, error: infoErr } = await bucketClient.info(storagePath);
    if (infoErr || !infoData) {
      return new Response('Not Found', {
        status: 404,
        headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
      });
    }
    const contentType = inferContentType(storagePath, infoData.contentType);
    if (!contentType) {
      return new Response('Unsupported Media Type', {
        status: 415,
        headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
      });
    }
    const responseHeaders: Record<string, string> = {
      ...CORS_HEADERS,
      ...NO_STORE_HEADERS,
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
    };
    if (infoData.size != null) {
      responseHeaders['Content-Length'] = String(infoData.size);
    }
    return new Response(null, { status: 200, headers: responseHeaders });
  }

  const { data: fileBlob, error: storageError } = await bucketClient.download(storagePath);

  if (storageError || !fileBlob) {
    return new Response('Not Found', {
      status: 404,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const contentType = inferContentType(storagePath, fileBlob.type);
  if (!contentType) {
    return new Response('Unsupported Media Type', {
      status: 415,
      headers: { ...CORS_HEADERS, ...NO_STORE_HEADERS },
    });
  }

  const responseHeaders: Record<string, string> = {
    ...CORS_HEADERS,
    ...NO_STORE_HEADERS,
    'Content-Type': contentType,
    'Content-Disposition': `inline; filename="${safeFilename}"`,
  };
  if (typeof fileBlob.size === 'number') {
    responseHeaders['Content-Length'] = String(fileBlob.size);
  }

  if (req.method === 'HEAD') {
    return new Response(null, { status: 200, headers: responseHeaders });
  }

  const streamOrBlob = typeof fileBlob.stream === 'function' ? fileBlob.stream() : fileBlob;
  return new Response(streamOrBlob, {
    status: 200,
    headers: responseHeaders,
  });
}

if (typeof Deno !== 'undefined') {
  Deno.serve((req: Request) => handleServePortfolioAssetRequest(req));
}
