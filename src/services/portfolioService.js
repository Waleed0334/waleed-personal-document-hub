import {
  portfolioSupabase,
  isPortfolioSupabaseConfigured,
  portfolioSupabaseConfig,
} from '../lib/portfolioSupabase.js';
import { generateUUID } from './documentService.js';

export const PORTFOLIO_MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const PORTFOLIO_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PORTFOLIO_ALLOWED_DOCUMENT_TYPES = ['application/pdf', ...PORTFOLIO_ALLOWED_IMAGE_TYPES];
export const PORTFOLIO_BUCKETS = {
  ASSETS: 'portfolio-assets',
  DRAFTS: 'portfolio-drafts',
};

const TRAVERSAL_RE = /(^|\/)(\.\.?)(\/|$)/;

export const PORTFOLIO_SECTION_CONFIG = {
  profile: {
    table: 'portfolio_profile',
    allowedFields: [
      'brand_name',
      'full_name',
      'greeting_prefix',
      'dynamic_roles',
      'headline',
      'about_title',
      'bio',
      'location',
      'footer_text',
      'profile_image_url',
      'public_image_path',
      'draft_image_path',
      'resume_url',
      'public_resume_path',
      'draft_resume_path',
      'email',
      'phone',
      'whatsapp_number',
      'whatsapp_url',
      'linkedin_url',
      'linkedin_label',
      'github_url',
      'facebook_url',
      'instagram_url',
      'status',
      'display_order',
    ],
    mediaSlots: {
      image: {
        publicCol: 'public_image_path',
        draftCol: 'draft_image_path',
        staticCol: 'profile_image_url',
        accept: 'image',
      },
      resume: {
        publicCol: 'public_resume_path',
        draftCol: 'draft_resume_path',
        staticCol: 'resume_url',
        accept: 'document',
      },
    },
  },
  certificates: {
    table: 'portfolio_certificates',
    allowedFields: [
      'title',
      'issuer',
      'issue_date',
      'credential_id',
      'credential_url',
      'description',
      'image_url',
      'public_image_path',
      'draft_image_path',
      'document_url',
      'public_document_path',
      'draft_document_path',
      'status',
      'display_order',
    ],
    mediaSlots: {
      image: {
        publicCol: 'public_image_path',
        draftCol: 'draft_image_path',
        staticCol: 'image_url',
        accept: 'image',
      },
      document: {
        publicCol: 'public_document_path',
        draftCol: 'draft_document_path',
        staticCol: 'document_url',
        accept: 'document',
      },
    },
  },
  projects: {
    table: 'portfolio_projects',
    allowedFields: [
      'title',
      'description',
      'technologies',
      'github_url',
      'live_url',
      'thumbnail_url',
      'public_thumbnail_path',
      'draft_thumbnail_path',
      'status',
      'display_order',
    ],
    mediaSlots: {
      thumbnail: {
        publicCol: 'public_thumbnail_path',
        draftCol: 'draft_thumbnail_path',
        staticCol: 'thumbnail_url',
        accept: 'image',
      },
    },
  },
  skills: {
    table: 'portfolio_skills',
    allowedFields: ['name', 'category', 'proficiency', 'status', 'display_order'],
    mediaSlots: {},
  },
  education: {
    table: 'portfolio_education',
    allowedFields: [
      'institution',
      'degree',
      'field',
      'date_range',
      'grade_cgpa',
      'description',
      'status',
      'display_order',
    ],
    mediaSlots: {},
  },
  experience: {
    table: 'portfolio_experience',
    allowedFields: [
      'company',
      'role',
      'date_range',
      'location',
      'description',
      'responsibilities',
      'status',
      'display_order',
    ],
    mediaSlots: {},
  },
  achievements: {
    table: 'portfolio_achievements',
    allowedFields: [
      'title',
      'description',
      'achievement_date',
      'link_url',
      'image_url',
      'public_image_path',
      'draft_image_path',
      'status',
      'display_order',
    ],
    mediaSlots: {
      image: {
        publicCol: 'public_image_path',
        draftCol: 'draft_image_path',
        staticCol: 'image_url',
        accept: 'image',
      },
    },
  },
};

export function validatePortfolioAssetFile(file, kind = 'any') {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  if (file.size > PORTFOLIO_MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File exceeds the 25 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
    };
  }

  const name = (file.name || '').toLowerCase();
  const isImageExt = name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.png') || name.endsWith('.webp');
  const isPdfExt = name.endsWith('.pdf');

  if (kind === 'image') {
    const allowed = PORTFOLIO_ALLOWED_IMAGE_TYPES.includes(file.type) || isImageExt;
    if (!allowed) {
      return { valid: false, error: 'Only JPG, PNG, or WEBP images are permitted for this slot.' };
    }
    return { valid: true };
  }

  const allowed = PORTFOLIO_ALLOWED_DOCUMENT_TYPES.includes(file.type) || isImageExt || isPdfExt;
  if (!allowed) {
    return { valid: false, error: 'Only PDF, JPG, PNG, or WEBP files are permitted.' };
  }
  return { valid: true };
}

export function buildImmutablePortfolioPath({ userId, section, itemId, slot, filename }) {
  if (!userId || !section || !itemId || !slot || !filename) {
    throw new Error('Missing required components for portfolio storage path.');
  }
  if (!PORTFOLIO_SECTION_CONFIG[section]) {
    throw new Error(`Invalid portfolio section: ${section}`);
  }
  const sanitized = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniquePrefix = generateUUID();
  const objectPath = `${userId}/${section}/${itemId}/${slot}/${uniquePrefix}_${sanitized}`;

  if (TRAVERSAL_RE.test(objectPath)) {
    throw new Error('Security Violation: Invalid traversal characters in object path.');
  }
  return objectPath;
}

export function sanitizeSectionPayload(section, payload) {
  const cfg = PORTFOLIO_SECTION_CONFIG[section];
  if (!cfg) {
    throw new Error(`Unsupported portfolio section: ${section}`);
  }
  const clean = {};
  for (const field of cfg.allowedFields) {
    if (field in payload) {
      clean[field] = payload[field];
    }
  }
  return clean;
}

export function clearRecordMediaSlots(section, record, clearSlots = []) {
  const cfg = PORTFOLIO_SECTION_CONFIG[section];
  if (!cfg || !record || !Array.isArray(clearSlots) || clearSlots.length === 0) {
    return record;
  }
  for (const [slot, slotCfg] of Object.entries(cfg.mediaSlots || {})) {
    if (clearSlots.includes(slot)) {
      record[slotCfg.publicCol] = null;
      record[slotCfg.draftCol] = null;
      record[slotCfg.staticCol] = null;
    }
  }
  return record;
}

function resolveClient(client) {
  if (client) return client;
  if (!isPortfolioSupabaseConfigured() || !portfolioSupabase) {
    throw new Error(
      portfolioSupabaseConfig?.reason || 'Portfolio CMS Supabase client is not configured.'
    );
  }
  return portfolioSupabase;
}

async function getAuthenticatedOwnerUser(client) {
  const sb = resolveClient(client);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    throw new Error('Authentication required: Please sign in as the vault owner.');
  }
  return data.user;
}

export async function getPortfolioSignedUrl(bucketId, objectPath, expiresInSeconds = 180, client = null) {
  if (!client && (!isPortfolioSupabaseConfigured() || !portfolioSupabase)) {
    return null;
  }
  const sb = resolveClient(client);
  if (bucketId !== PORTFOLIO_BUCKETS.ASSETS && bucketId !== PORTFOLIO_BUCKETS.DRAFTS) {
    throw new Error(`Refused signed URL for disallowed bucket: ${bucketId}`);
  }
  const { data, error } = await sb.storage
    .from(bucketId)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (error) {
    throw new Error(`Failed to create signed URL: ${error.message}`);
  }
  return data.signedUrl;
}

/**
 * Register a recoverable rollback intent BEFORE uploading to storage so any failed
 * multi-slot upload or aborted DB write is cleaned up automatically server-side.
 */
async function registerIntentAndUpload({
  sb,
  bucketId,
  blob,
  objectPath,
}) {
  const { error: intentErr } = await sb.rpc('register_portfolio_publish_intent', {
    p_bucket_id: bucketId,
    p_object_path: objectPath,
  });

  if (intentErr) {
    throw new Error(`Could not register upload recovery intent: ${intentErr.message}`);
  }

  const { error: uploadErr } = await sb.storage
    .from(bucketId)
    .upload(objectPath, blob, { cacheControl: '300', upsert: false });

  if (uploadErr) {
    throw new Error(`Storage upload failed (${bucketId}): ${uploadErr.message}`);
  }

  return { bucket: bucketId, path: objectPath };
}

async function uploadToDraftBucket({ sb, file, section, itemId, slot, userId, kind }) {
  const validation = validatePortfolioAssetFile(file, kind);
  if (!validation.valid) throw new Error(validation.error);

  const draftPath = buildImmutablePortfolioPath({
    userId,
    section,
    itemId,
    slot,
    filename: file.name,
  });

  return registerIntentAndUpload({
    sb,
    bucketId: PORTFOLIO_BUCKETS.DRAFTS,
    blob: file,
    objectPath: draftPath,
  });
}

async function uploadToPublishedAssetsBucket({
  sb,
  file,
  fromDraftPath,
  section,
  itemId,
  slot,
  userId,
  kind,
}) {
  let blobToUpload = file;
  let originalFilename = file?.name;

  if (!blobToUpload && fromDraftPath) {
    const { data: downloaded, error: dlErr } = await sb.storage
      .from(PORTFOLIO_BUCKETS.DRAFTS)
      .download(fromDraftPath);

    if (dlErr || !downloaded) {
      throw new Error(`Failed to read draft asset for publishing: ${dlErr?.message || 'Empty file'}`);
    }
    blobToUpload = downloaded;
    const rawName = fromDraftPath.split('/').pop() || 'asset';
    originalFilename = rawName.replace(/^[0-9a-f-]{36}_/i, '');
  }

  if (!blobToUpload) {
    return null;
  }

  if (file) {
    const validation = validatePortfolioAssetFile(file, kind);
    if (!validation.valid) throw new Error(validation.error);
  }

  const publicPath = buildImmutablePortfolioPath({
    userId,
    section,
    itemId,
    slot,
    filename: originalFilename || 'asset.bin',
  });

  return registerIntentAndUpload({
    sb,
    bucketId: PORTFOLIO_BUCKETS.ASSETS,
    blob: blobToUpload,
    objectPath: publicPath,
  });
}

async function copyPublishedAssetToDrafts({ sb, fromPublicPath, section, itemId, slot, userId }) {
  if (!fromPublicPath) return null;

  const { data: downloaded, error: dlErr } = await sb.storage
    .from(PORTFOLIO_BUCKETS.ASSETS)
    .download(fromPublicPath);

  if (dlErr || !downloaded) {
    throw new Error(`Failed to preserve published asset as private draft: ${dlErr?.message || 'Not found'}`);
  }

  const rawName = fromPublicPath.split('/').pop() || 'asset';
  const originalFilename = rawName.replace(/^[0-9a-f-]{36}_/i, '');
  const newDraftPath = buildImmutablePortfolioPath({
    userId,
    section,
    itemId,
    slot,
    filename: originalFilename,
  });

  return registerIntentAndUpload({
    sb,
    bucketId: PORTFOLIO_BUCKETS.DRAFTS,
    blob: downloaded,
    objectPath: newDraftPath,
  });
}

export async function triggerServerCleanup(client = null) {
  if (!client && (!isPortfolioSupabaseConfigured() || !portfolioSupabase)) return null;
  const sb = resolveClient(client);
  try {
    const { data, error } = await sb.functions.invoke('cleanup-portfolio-assets', {
      method: 'POST',
    });
    if (error) return { invoked: false, message: error.message };
    return { invoked: true, summary: data };
  } catch (err) {
    return { invoked: false, message: err.message };
  }
}

/**
 * Re-queues 'failed' cleanup jobs via retry_failed_portfolio_cleanup_jobs()
 * (preserving tombstones) and triggers the cleanup worker.
 */
export async function retryFailedAndRunCleanup(client = null) {
  const sb = resolveClient(client);
  const { error: retryErr } = await sb.rpc('retry_failed_portfolio_cleanup_jobs');
  if (retryErr) {
    return { invoked: false, message: retryErr.message };
  }
  return triggerServerCleanup(sb);
}

export async function fetchAllPortfolioAdminData(client = null) {
  if (!client && (!isPortfolioSupabaseConfigured() || !portfolioSupabase)) return null;
  const sb = resolveClient(client);

  const [
    profileRes,
    certsRes,
    projectsRes,
    skillsRes,
    eduRes,
    expRes,
    achRes,
    queueRes,
  ] = await Promise.all([
    sb.from('portfolio_profile').select('*').limit(1).maybeSingle(),
    sb.from('portfolio_certificates').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_projects').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_skills').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_education').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_experience').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_achievements').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true }),
    sb.from('portfolio_asset_cleanup_queue').select('*').in('status', ['pending', 'processing', 'deleting', 'failed']).order('created_at', { ascending: false }),
  ]);

  const errors = [profileRes, certsRes, projectsRes, skillsRes, eduRes, expRes, achRes, queueRes]
    .map((r) => r.error)
    .filter(Boolean);
  if (errors.length > 0) {
    throw new Error(errors[0].message);
  }

  return {
    profile: profileRes.data || null,
    certificates: certsRes.data || [],
    projects: projectsRes.data || [],
    skills: skillsRes.data || [],
    education: eduRes.data || [],
    experience: expRes.data || [],
    achievements: achRes.data || [],
    cleanupQueue: queueRes.data || [],
  };
}

export async function savePortfolioItem({
  section,
  existingItem = null,
  values = {},
  files = {},
  clearSlots = [],
  targetStatus = 'draft',
  client = null,
}) {
  const sb = resolveClient(client);
  const user = await getAuthenticatedOwnerUser(sb);
  const cfg = PORTFOLIO_SECTION_CONFIG[section];
  if (!cfg) throw new Error(`Unknown portfolio section: ${section}`);

  const itemId = existingItem?.id || generateUUID();
  const payload = sanitizeSectionPayload(section, {
    ...values,
    status: targetStatus,
  });

  const registeredIntents = [];

  try {
    for (const [slot, slotCfg] of Object.entries(cfg.mediaSlots)) {
      const pickedFile = files[slot] || null;
      const shouldClear = clearSlots.includes(slot);
      const prevPublicPath = existingItem?.[slotCfg.publicCol] || null;
      const prevDraftPath = existingItem?.[slotCfg.draftCol] || null;
      const prevStaticUrl = existingItem?.[slotCfg.staticCol] || null;
      const nextStaticUrl =
        slotCfg.staticCol in values ? values[slotCfg.staticCol] || null : prevStaticUrl;
      const switchedToNewExternalUrl =
        !pickedFile &&
        nextStaticUrl &&
        nextStaticUrl !== prevStaticUrl &&
        (prevPublicPath || prevDraftPath);

      if ((shouldClear || switchedToNewExternalUrl) && !pickedFile) {
        payload[slotCfg.publicCol] = null;
        payload[slotCfg.draftCol] = null;
        if (shouldClear) {
          payload[slotCfg.staticCol] = null;
        }
        continue;
      }

      if (targetStatus === 'published') {
        if (pickedFile) {
          const reg = await uploadToPublishedAssetsBucket({
            sb,
            file: pickedFile,
            section,
            itemId,
            slot,
            userId: user.id,
            kind: slotCfg.accept,
          });
          payload[slotCfg.publicCol] = reg.path;
          payload[slotCfg.draftCol] = null;
          registeredIntents.push(reg);
        } else if (prevDraftPath) {
          const reg = await uploadToPublishedAssetsBucket({
            sb,
            fromDraftPath: prevDraftPath,
            section,
            itemId,
            slot,
            userId: user.id,
            kind: slotCfg.accept,
          });
          payload[slotCfg.publicCol] = reg.path;
          payload[slotCfg.draftCol] = null;
          registeredIntents.push(reg);
        }
      } else {
        if (pickedFile) {
          const reg = await uploadToDraftBucket({
            sb,
            file: pickedFile,
            section,
            itemId,
            slot,
            userId: user.id,
            kind: slotCfg.accept,
          });
          payload[slotCfg.draftCol] = reg.path;
          payload[slotCfg.publicCol] = null;
          registeredIntents.push(reg);
        } else if (prevPublicPath) {
          const reg = await copyPublishedAssetToDrafts({
            sb,
            fromPublicPath: prevPublicPath,
            section,
            itemId,
            slot,
            userId: user.id,
          });
          payload[slotCfg.draftCol] = reg.path;
          payload[slotCfg.publicCol] = null;
          registeredIntents.push(reg);
        }
      }
    }

    let savedRow;
    if (section === 'profile') {
      if (existingItem?.id) {
        const { data, error } = await sb
          .from(cfg.table)
          .update(payload)
          .eq('id', existingItem.id)
          .select()
          .single();
        if (error) throw new Error(error.message);
        savedRow = data;
      } else {
        const { data, error } = await sb
          .from(cfg.table)
          .upsert(
            {
              id: itemId,
              user_id: user.id,
              singleton_guard: true,
              ...payload,
            },
            { onConflict: 'singleton_guard' }
          )
          .select()
          .single();
        if (error) throw new Error(error.message);
        savedRow = data;
      }
    } else if (existingItem?.id) {
      const { data, error } = await sb
        .from(cfg.table)
        .update(payload)
        .eq('id', existingItem.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      savedRow = data;
    } else {
      const { data, error } = await sb
        .from(cfg.table)
        .insert([{ id: itemId, user_id: user.id, ...payload }])
        .select()
        .single();
      if (error) throw new Error(error.message);
      savedRow = data;
    }

    for (const reg of registeredIntents) {
      await sb.rpc('clear_portfolio_publish_intent', {
        p_bucket_id: reg.bucket,
        p_object_path: reg.path,
      });
    }

    triggerServerCleanup(sb);
    return savedRow;
  } catch (err) {
    // Registered rollback intents remain in portfolio_asset_cleanup_queue for server cleanup
    if (registeredIntents.length > 0) {
      triggerServerCleanup(sb);
    }
    throw err;
  }
}

export async function setPortfolioItemStatus({ section, item, targetStatus, client = null }) {
  return savePortfolioItem({
    section,
    existingItem: item,
    values: {},
    files: {},
    targetStatus,
    client,
  });
}

export async function deletePortfolioItem({ section, itemId, client = null }) {
  if (section === 'profile') {
    throw new Error('Profile singleton cannot be deleted.');
  }
  const sb = resolveClient(client);
  await getAuthenticatedOwnerUser(sb);
  const cfg = PORTFOLIO_SECTION_CONFIG[section];
  if (!cfg) throw new Error(`Unknown portfolio section: ${section}`);

  const { error } = await sb.from(cfg.table).delete().eq('id', itemId);
  if (error) throw new Error(error.message);

  triggerServerCleanup(sb);
  return true;
}

export async function reorderPortfolioItems({ section, orderedIds, client = null }) {
  const sb = resolveClient(client);
  await getAuthenticatedOwnerUser(sb);
  if (!PORTFOLIO_SECTION_CONFIG[section] || section === 'profile') {
    throw new Error(`Invalid section for reordering: ${section}`);
  }

  const { error } = await sb.rpc('reorder_portfolio_items', {
    p_section: section,
    p_ordered_ids: orderedIds,
  });
  if (error) throw new Error(error.message);
  return true;
}
