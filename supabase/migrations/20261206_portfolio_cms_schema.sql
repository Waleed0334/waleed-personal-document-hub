-- ==============================================================================
-- WALEED'S PERSONAL DOCUMENT HUB -> PORTFOLIO CMS SCHEMA & SECURITY MIGRATION
-- ==============================================================================
-- Preserves all existing vault tables, policies, triggers, functions, and
-- private 'vault' storage bucket untouched.
--
-- Features:
--   - 7 isolated portfolio_* CMS tables (ZERO anon access)
--   - Singleton profile enforcement (ON DELETE RESTRICT + UNIQUE guard + trigger)
--   - 7 restricted public_portfolio_* views (anon SELECT published columns only)
--   - Private storage buckets 'portfolio-drafts' & 'portfolio-assets' (public = false)
--   - Durable cleanup queue with leases, worker fencing & permanent tombstones
--   - Realtime signal table portfolio_sync_events (idempotent publication setup)
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. Owner & Timestamp Helper Functions
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.is_vault_owner()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.user_profiles up
        WHERE up.id = auth.uid()
          AND up.is_owner = TRUE
    );
END;
$$;

REVOKE ALL ON FUNCTION public.is_vault_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_vault_owner() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_vault_owner() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_portfolio_publish_timestamps()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
        NEW.published_at = pg_catalog.now();
    ELSIF NEW.status = 'draft' THEN
        NEW.published_at = NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_portfolio_publish_timestamps() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_portfolio_publish_timestamps() FROM anon;
GRANT EXECUTE ON FUNCTION public.handle_portfolio_publish_timestamps() TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_portfolio_profile_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Security/Integrity Violation: portfolio_profile singleton row cannot be deleted.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_portfolio_profile_delete() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_portfolio_profile_delete() FROM anon;
REVOKE ALL ON FUNCTION public.prevent_portfolio_profile_delete() FROM authenticated;

-- ==============================================================================
-- 2. Portfolio CMS Base Tables (ZERO anon access; Owner-only RLS)
-- ==============================================================================

-- 2A. Singleton Profile & Contact Settings
CREATE TABLE IF NOT EXISTS public.portfolio_profile (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
    singleton_guard BOOLEAN NOT NULL DEFAULT TRUE CHECK (singleton_guard = TRUE),
    brand_name TEXT NOT NULL CHECK (length(trim(brand_name)) > 0),
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
    greeting_prefix TEXT NOT NULL DEFAULT 'Hi, I''m',
    dynamic_roles JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(dynamic_roles) = 'array'),
    headline TEXT NOT NULL CHECK (length(trim(headline)) > 0),
    about_title TEXT NOT NULL DEFAULT 'About Me',
    bio TEXT NOT NULL CHECK (length(trim(bio)) > 0),
    location TEXT,
    footer_text TEXT,
    profile_image_url TEXT,
    public_image_path TEXT,
    draft_image_path TEXT,
    resume_url TEXT,
    public_resume_path TEXT,
    draft_resume_path TEXT,
    email TEXT,
    phone TEXT,
    whatsapp_number TEXT,
    whatsapp_url TEXT,
    linkedin_url TEXT,
    linkedin_label TEXT,
    github_url TEXT,
    facebook_url TEXT,
    instagram_url TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    CONSTRAINT uq_portfolio_profile_singleton UNIQUE (singleton_guard)
);

-- 2B. Certificates
CREATE TABLE IF NOT EXISTS public.portfolio_certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    issuer TEXT NOT NULL CHECK (length(trim(issuer)) > 0),
    issue_date TEXT,
    credential_id TEXT,
    credential_url TEXT,
    description TEXT,
    image_url TEXT,
    public_image_path TEXT,
    draft_image_path TEXT,
    document_url TEXT,
    public_document_path TEXT,
    draft_document_path TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- 2C. Projects
CREATE TABLE IF NOT EXISTS public.portfolio_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL CHECK (length(trim(description)) > 0),
    technologies TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    github_url TEXT,
    live_url TEXT,
    thumbnail_url TEXT,
    public_thumbnail_path TEXT,
    draft_thumbnail_path TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- 2D. Skills
CREATE TABLE IF NOT EXISTS public.portfolio_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    category TEXT NOT NULL CHECK (length(trim(category)) > 0),
    proficiency TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- 2E. Education
CREATE TABLE IF NOT EXISTS public.portfolio_education (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    institution TEXT NOT NULL CHECK (length(trim(institution)) > 0),
    degree TEXT NOT NULL CHECK (length(trim(degree)) > 0),
    field TEXT,
    date_range TEXT NOT NULL CHECK (length(trim(date_range)) > 0),
    grade_cgpa TEXT,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- 2F. Experience
CREATE TABLE IF NOT EXISTS public.portfolio_experience (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    company TEXT NOT NULL CHECK (length(trim(company)) > 0),
    role TEXT NOT NULL CHECK (length(trim(role)) > 0),
    date_range TEXT NOT NULL CHECK (length(trim(date_range)) > 0),
    location TEXT,
    description TEXT,
    responsibilities TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- 2G. Achievements
CREATE TABLE IF NOT EXISTS public.portfolio_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT,
    achievement_date TEXT,
    link_url TEXT,
    image_url TEXT,
    public_image_path TEXT,
    draft_image_path TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

-- Indexes for ordered published & admin queries
CREATE INDEX IF NOT EXISTS idx_portfolio_certs_order ON public.portfolio_certificates(status, display_order, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_projects_order ON public.portfolio_projects(status, display_order, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_skills_order ON public.portfolio_skills(status, display_order, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_edu_order ON public.portfolio_education(status, display_order, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_exp_order ON public.portfolio_experience(status, display_order, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_ach_order ON public.portfolio_achievements(status, display_order, created_at);

-- ==============================================================================
-- 3. Base Table Privileges & Owner-Only RLS (ZERO anon privileges)
-- ==============================================================================
-- Special privileges for singleton profile (NO DELETE granted)
REVOKE ALL ON public.portfolio_profile FROM PUBLIC;
REVOKE ALL ON public.portfolio_profile FROM anon;
REVOKE ALL ON public.portfolio_profile FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.portfolio_profile TO authenticated;
ALTER TABLE public.portfolio_profile ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner can read portfolio_profile" ON public.portfolio_profile;
CREATE POLICY "Owner can read portfolio_profile"
    ON public.portfolio_profile FOR SELECT
    TO authenticated
    USING (public.is_vault_owner() AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner can insert portfolio_profile" ON public.portfolio_profile;
CREATE POLICY "Owner can insert portfolio_profile"
    ON public.portfolio_profile FOR INSERT
    TO authenticated
    WITH CHECK (public.is_vault_owner() AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner can update portfolio_profile" ON public.portfolio_profile;
CREATE POLICY "Owner can update portfolio_profile"
    ON public.portfolio_profile FOR UPDATE
    TO authenticated
    USING (public.is_vault_owner() AND auth.uid() = user_id)
    WITH CHECK (public.is_vault_owner() AND auth.uid() = user_id);

DROP TRIGGER IF EXISTS trigger_prevent_portfolio_profile_delete ON public.portfolio_profile;
CREATE TRIGGER trigger_prevent_portfolio_profile_delete
    BEFORE DELETE ON public.portfolio_profile
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_portfolio_profile_delete();

-- Uniform owner-only privileges & RLS for the remaining 6 base tables
DO $$
DECLARE
    tbl TEXT;
    cms_tables TEXT[] := ARRAY[
        'portfolio_certificates',
        'portfolio_projects',
        'portfolio_skills',
        'portfolio_education',
        'portfolio_experience',
        'portfolio_achievements'
    ];
BEGIN
    FOREACH tbl IN ARRAY cms_tables LOOP
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', tbl);
        EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
        EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

        EXECUTE format('DROP POLICY IF EXISTS "Owner can select %s" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Owner can select %s" ON public.%I FOR SELECT TO authenticated USING (public.is_vault_owner() AND auth.uid() = user_id)',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Owner can insert %s" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Owner can insert %s" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_vault_owner() AND auth.uid() = user_id)',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Owner can update %s" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Owner can update %s" ON public.%I FOR UPDATE TO authenticated USING (public.is_vault_owner() AND auth.uid() = user_id) WITH CHECK (public.is_vault_owner() AND auth.uid() = user_id)',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Owner can delete %s" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Owner can delete %s" ON public.%I FOR DELETE TO authenticated USING (public.is_vault_owner() AND auth.uid() = user_id)',
            tbl, tbl
        );
    END LOOP;
END
$$;

-- Attach publish timestamp triggers to all 7 tables
DO $$
DECLARE
    tbl TEXT;
    all_tables TEXT[] := ARRAY[
        'portfolio_profile',
        'portfolio_certificates',
        'portfolio_projects',
        'portfolio_skills',
        'portfolio_education',
        'portfolio_experience',
        'portfolio_achievements'
    ];
BEGIN
    FOREACH tbl IN ARRAY all_tables LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trigger_%s_publish_ts ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trigger_%s_publish_ts BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_portfolio_publish_timestamps()',
            tbl, tbl
        );
    END LOOP;
END
$$;

-- ==============================================================================
-- 4. Cleanup Queue & Durable Tombstones (Leases, Fencing & Reference Guards)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.portfolio_asset_cleanup_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    bucket_id TEXT NOT NULL CHECK (bucket_id IN ('portfolio-assets', 'portfolio-drafts')),
    object_path TEXT NOT NULL CHECK (
        length(trim(object_path)) > 0
        AND object_path !~ '\\'
        AND object_path !~ '[[:space:]]'
        AND object_path !~ '[[:cntrl:]]'
        AND object_path !~ '(^|/)(\.\.?)(/|$)'
    ),
    reason TEXT NOT NULL CHECK (reason IN (
        'unpublish',
        'republish_replace',
        'delete_item',
        'publish_rollback',
        'draft_replace'
    )),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'processing', 'deleting', 'resolved', 'cancelled_referenced', 'failed')
    ),
    attempt_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_at TIMESTAMPTZ,
    lease_expires_at TIMESTAMPTZ,
    worker_id TEXT,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

-- Partial unique index: at most ONE pending/failed job per (bucket_id, object_path);
-- completed ('resolved' / 'cancelled_referenced') history never blocks future cleanups.
CREATE UNIQUE INDEX IF NOT EXISTS uq_portfolio_cleanup_pending_target
    ON public.portfolio_asset_cleanup_queue (bucket_id, object_path)
    WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_portfolio_cleanup_claimable
    ON public.portfolio_asset_cleanup_queue (next_retry_at, lease_expires_at)
    WHERE status IN ('pending', 'processing', 'deleting');

REVOKE ALL ON public.portfolio_asset_cleanup_queue FROM PUBLIC;
REVOKE ALL ON public.portfolio_asset_cleanup_queue FROM anon;
REVOKE ALL ON public.portfolio_asset_cleanup_queue FROM authenticated;
GRANT SELECT ON public.portfolio_asset_cleanup_queue TO authenticated;
ALTER TABLE public.portfolio_asset_cleanup_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner can view portfolio cleanup queue" ON public.portfolio_asset_cleanup_queue;
CREATE POLICY "Owner can view portfolio cleanup queue"
    ON public.portfolio_asset_cleanup_queue FOR SELECT
    TO authenticated
    USING (public.is_vault_owner() AND auth.uid() = user_id);

-- Durable tombstone table: once cleanup commits to deleting a path, it can NEVER be referenced again.
-- NOTE: Rollback must drop portfolio_asset_tombstones BEFORE portfolio_asset_cleanup_queue.
CREATE TABLE IF NOT EXISTS public.portfolio_asset_tombstones (
    bucket_id TEXT NOT NULL CHECK (bucket_id IN ('portfolio-assets', 'portfolio-drafts')),
    object_path TEXT NOT NULL CHECK (length(trim(object_path)) > 0),
    cleanup_job_id UUID REFERENCES public.portfolio_asset_cleanup_queue(id) ON DELETE SET NULL,
    claimed_by_worker_id TEXT NOT NULL,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT pk_portfolio_asset_tombstones PRIMARY KEY (bucket_id, object_path)
);

REVOKE ALL ON public.portfolio_asset_tombstones FROM PUBLIC;
REVOKE ALL ON public.portfolio_asset_tombstones FROM anon;
REVOKE ALL ON public.portfolio_asset_tombstones FROM authenticated;
ALTER TABLE public.portfolio_asset_tombstones ENABLE ROW LEVEL SECURITY;

-- Check whether any portfolio row currently references (p_bucket_id, p_object_path)
CREATE OR REPLACE FUNCTION public.is_portfolio_asset_referenced(
    p_bucket_id pg_catalog.text,
    p_object_path pg_catalog.text
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_bucket_id IS NULL OR p_object_path IS NULL OR pg_catalog.length(pg_catalog.btrim(p_object_path)) = 0 THEN
        RETURN FALSE;
    END IF;

    IF p_bucket_id = 'portfolio-assets' THEN
        RETURN (
            EXISTS (SELECT 1 FROM public.portfolio_profile WHERE public_image_path = p_object_path OR public_resume_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_certificates WHERE public_image_path = p_object_path OR public_document_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_projects WHERE public_thumbnail_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_achievements WHERE public_image_path = p_object_path)
        );
    ELSIF p_bucket_id = 'portfolio-drafts' THEN
        RETURN (
            EXISTS (SELECT 1 FROM public.portfolio_profile WHERE draft_image_path = p_object_path OR draft_resume_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_certificates WHERE draft_image_path = p_object_path OR draft_document_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_projects WHERE draft_thumbnail_path = p_object_path)
            OR EXISTS (SELECT 1 FROM public.portfolio_achievements WHERE draft_image_path = p_object_path)
        );
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.is_portfolio_asset_referenced(pg_catalog.text, pg_catalog.text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_portfolio_asset_referenced(pg_catalog.text, pg_catalog.text) FROM anon;
REVOKE ALL ON FUNCTION public.is_portfolio_asset_referenced(pg_catalog.text, pg_catalog.text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.is_portfolio_asset_referenced(pg_catalog.text, pg_catalog.text) TO service_role;

-- Internal enqueue helper (SECURITY DEFINER; never directly callable by clients)
CREATE OR REPLACE FUNCTION public._enqueue_portfolio_cleanup(
    p_user_id pg_catalog.uuid,
    p_bucket_id pg_catalog.text,
    p_object_path pg_catalog.text,
    p_reason pg_catalog.text,
    p_delay_seconds pg_catalog.int4 DEFAULT 0
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_job_id pg_catalog.uuid;
BEGIN
    IF p_user_id IS NULL OR p_object_path IS NULL OR pg_catalog.length(pg_catalog.btrim(p_object_path)) = 0 THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.portfolio_asset_cleanup_queue (
        user_id,
        bucket_id,
        object_path,
        reason,
        status,
        attempt_count,
        next_retry_at,
        last_error
    )
    VALUES (
        p_user_id,
        p_bucket_id,
        p_object_path,
        p_reason,
        'pending',
        0,
        pg_catalog.now() + pg_catalog.make_interval(secs => GREATEST(0, COALESCE(p_delay_seconds, 0))),
        NULL
    )
    ON CONFLICT (bucket_id, object_path) WHERE status IN ('pending', 'failed')
    DO UPDATE SET
        reason = EXCLUDED.reason,
        status = 'pending',
        attempt_count = 0,
        next_retry_at = EXCLUDED.next_retry_at,
        last_error = NULL
    RETURNING id INTO v_job_id;

    RETURN v_job_id;
END;
$$;

REVOKE ALL ON FUNCTION public._enqueue_portfolio_cleanup(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._enqueue_portfolio_cleanup(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM anon;
REVOKE ALL ON FUNCTION public._enqueue_portfolio_cleanup(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM authenticated;

-- Scoped authenticated RPCs for client-side publish rollback intent only
CREATE OR REPLACE FUNCTION public.register_portfolio_publish_intent(
    p_bucket_id pg_catalog.text,
    p_object_path pg_catalog.text
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid pg_catalog.uuid := auth.uid();
BEGIN
    IF NOT public.is_vault_owner() OR v_uid IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only the vault owner may register portfolio publish intents.';
    END IF;

    IF p_bucket_id NOT IN ('portfolio-assets', 'portfolio-drafts') THEN
        RAISE EXCEPTION 'Invalid Bucket: % is not a portfolio bucket.', p_bucket_id;
    END IF;

    IF p_object_path IS NULL
       OR p_object_path NOT LIKE (v_uid::pg_catalog.text || '/%')
       OR pg_catalog.length(pg_catalog.substr(p_object_path, pg_catalog.length(v_uid::pg_catalog.text) + 2)) = 0
       OR p_object_path ~ '\\'
       OR p_object_path ~ '[[:space:]]'
       OR p_object_path ~ '[[:cntrl:]]'
       OR p_object_path LIKE '%//%'
       OR p_object_path LIKE '%/'
       OR p_object_path ~ '(^|/)(\.\.?)(/|$)' THEN
        RAISE EXCEPTION 'Security Violation: Invalid owner-scoped object path.';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_bucket_id || ':' || p_object_path));

    IF EXISTS (
        SELECT 1
        FROM public.portfolio_asset_tombstones t
        WHERE t.bucket_id = p_bucket_id
          AND t.object_path = p_object_path
    ) THEN
        RAISE EXCEPTION 'Asset Path Tombstoned: %/% cannot be used.', p_bucket_id, p_object_path;
    END IF;

    RETURN public._enqueue_portfolio_cleanup(v_uid, p_bucket_id, p_object_path, 'publish_rollback', 300);
END;
$$;

REVOKE ALL ON FUNCTION public.register_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.register_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) FROM anon;
GRANT EXECUTE ON FUNCTION public.register_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_portfolio_publish_intent(
    p_bucket_id pg_catalog.text,
    p_object_path pg_catalog.text
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid pg_catalog.uuid := auth.uid();
    v_updated pg_catalog.int4;
BEGIN
    IF NOT public.is_vault_owner() OR v_uid IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only the vault owner may clear portfolio publish intents.';
    END IF;

    IF p_bucket_id NOT IN ('portfolio-assets', 'portfolio-drafts') THEN
        RAISE EXCEPTION 'Invalid Bucket: %', p_bucket_id;
    END IF;

    IF p_object_path IS NULL
       OR p_object_path NOT LIKE (v_uid::pg_catalog.text || '/%')
       OR pg_catalog.length(pg_catalog.substr(p_object_path, pg_catalog.length(v_uid::pg_catalog.text) + 2)) = 0
       OR p_object_path ~ '\\'
       OR p_object_path ~ '[[:space:]]'
       OR p_object_path ~ '[[:cntrl:]]'
       OR p_object_path LIKE '%//%'
       OR p_object_path LIKE '%/'
       OR p_object_path ~ '(^|/)(\.\.?)(/|$)' THEN
        RAISE EXCEPTION 'Security Violation: Invalid owner-scoped object path.';
    END IF;

    IF NOT public.is_portfolio_asset_referenced(p_bucket_id, p_object_path) THEN
        RETURN FALSE;
    END IF;

    UPDATE public.portfolio_asset_cleanup_queue
    SET status = 'cancelled_referenced',
        locked_at = NULL,
        lease_expires_at = NULL,
        worker_id = NULL,
        resolved_at = pg_catalog.now(),
        last_error = 'Cancelled: asset committed to portfolio record'
    WHERE user_id = v_uid
      AND bucket_id = p_bucket_id
      AND object_path = p_object_path
      AND reason = 'publish_rollback'
      AND status IN ('pending', 'failed');

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clear_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) FROM anon;
GRANT EXECUTE ON FUNCTION public.clear_portfolio_publish_intent(pg_catalog.text, pg_catalog.text) TO authenticated;

-- BEFORE INSERT OR UPDATE Trigger: enforces tombstone guard across all media tables
-- Uses pg_catalog.to_jsonb(NEW) so non-shared columns across tables never fail SQL compilation.
CREATE OR REPLACE FUNCTION public.guard_portfolio_asset_references()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_new_json pg_catalog.jsonb := pg_catalog.to_jsonb(NEW);
    v_paths RECORD;
BEGIN
    FOR v_paths IN
        SELECT bucket_id, object_path
        FROM (
            SELECT 'portfolio-assets'::pg_catalog.text AS bucket_id,
                   CASE TG_TABLE_NAME
                       WHEN 'portfolio_profile' THEN v_new_json->>'public_image_path'
                       WHEN 'portfolio_certificates' THEN v_new_json->>'public_image_path'
                       WHEN 'portfolio_projects' THEN v_new_json->>'public_thumbnail_path'
                       WHEN 'portfolio_achievements' THEN v_new_json->>'public_image_path'
                   END AS object_path
            UNION ALL
            SELECT 'portfolio-assets',
                   CASE TG_TABLE_NAME
                       WHEN 'portfolio_profile' THEN v_new_json->>'public_resume_path'
                       WHEN 'portfolio_certificates' THEN v_new_json->>'public_document_path'
                   END
            UNION ALL
            SELECT 'portfolio-drafts',
                   CASE TG_TABLE_NAME
                       WHEN 'portfolio_profile' THEN v_new_json->>'draft_image_path'
                       WHEN 'portfolio_certificates' THEN v_new_json->>'draft_image_path'
                       WHEN 'portfolio_projects' THEN v_new_json->>'draft_thumbnail_path'
                       WHEN 'portfolio_achievements' THEN v_new_json->>'draft_image_path'
                   END
            UNION ALL
            SELECT 'portfolio-drafts',
                   CASE TG_TABLE_NAME
                       WHEN 'portfolio_profile' THEN v_new_json->>'draft_resume_path'
                       WHEN 'portfolio_certificates' THEN v_new_json->>'draft_document_path'
                   END
        ) s
        WHERE s.object_path IS NOT NULL AND pg_catalog.length(pg_catalog.btrim(s.object_path)) > 0
        ORDER BY s.bucket_id, s.object_path
    LOOP
        PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_paths.bucket_id || ':' || v_paths.object_path));

        IF EXISTS (
            SELECT 1
            FROM public.portfolio_asset_tombstones t
            WHERE t.bucket_id = v_paths.bucket_id
              AND t.object_path = v_paths.object_path
        ) THEN
            RAISE EXCEPTION 'Asset Path Tombstoned: %/% has been claimed for deletion and cannot be referenced. Upload a new immutable file.', v_paths.bucket_id, v_paths.object_path;
        END IF;
    END LOOP;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_portfolio_asset_references() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_portfolio_asset_references() FROM anon;
REVOKE ALL ON FUNCTION public.guard_portfolio_asset_references() FROM authenticated;

-- AFTER INSERT OR UPDATE OR DELETE Trigger: cancels newly committed rollback intents & enqueues dereferenced paths
CREATE OR REPLACE FUNCTION public.handle_portfolio_asset_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_new_json pg_catalog.jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN pg_catalog.to_jsonb(NEW) ELSE NULL END;
    v_old_json pg_catalog.jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN pg_catalog.to_jsonb(OLD) ELSE NULL END;
    v_new RECORD;
    v_old RECORD;
    v_reason pg_catalog.text;
BEGIN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        FOR v_new IN
            SELECT bucket_id, object_path
            FROM (
                SELECT 'portfolio-assets'::pg_catalog.text AS bucket_id,
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_new_json->>'public_image_path'
                           WHEN 'portfolio_certificates' THEN v_new_json->>'public_image_path'
                           WHEN 'portfolio_projects' THEN v_new_json->>'public_thumbnail_path'
                           WHEN 'portfolio_achievements' THEN v_new_json->>'public_image_path'
                       END AS object_path
                UNION ALL
                SELECT 'portfolio-assets',
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_new_json->>'public_resume_path'
                           WHEN 'portfolio_certificates' THEN v_new_json->>'public_document_path'
                       END
                UNION ALL
                SELECT 'portfolio-drafts',
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_new_json->>'draft_image_path'
                           WHEN 'portfolio_certificates' THEN v_new_json->>'draft_image_path'
                           WHEN 'portfolio_projects' THEN v_new_json->>'draft_thumbnail_path'
                           WHEN 'portfolio_achievements' THEN v_new_json->>'draft_image_path'
                       END
                UNION ALL
                SELECT 'portfolio-drafts',
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_new_json->>'draft_resume_path'
                           WHEN 'portfolio_certificates' THEN v_new_json->>'draft_document_path'
                       END
            ) n
            WHERE n.object_path IS NOT NULL AND pg_catalog.length(pg_catalog.btrim(n.object_path)) > 0
        LOOP
            UPDATE public.portfolio_asset_cleanup_queue
            SET status = 'cancelled_referenced',
                locked_at = NULL,
                lease_expires_at = NULL,
                worker_id = NULL,
                resolved_at = pg_catalog.now(),
                last_error = 'Cancelled automatically: path committed to portfolio record'
            WHERE bucket_id = v_new.bucket_id
              AND object_path = v_new.object_path
              AND reason = 'publish_rollback'
              AND status IN ('pending', 'failed');
        END LOOP;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        FOR v_old IN
            SELECT bucket_id, old_path, new_path, is_public
            FROM (
                SELECT 'portfolio-assets'::pg_catalog.text AS bucket_id,
                       TRUE AS is_public,
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_old_json->>'public_image_path'
                           WHEN 'portfolio_certificates' THEN v_old_json->>'public_image_path'
                           WHEN 'portfolio_projects' THEN v_old_json->>'public_thumbnail_path'
                           WHEN 'portfolio_achievements' THEN v_old_json->>'public_image_path'
                       END AS old_path,
                       CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE
                           CASE TG_TABLE_NAME
                               WHEN 'portfolio_profile' THEN v_new_json->>'public_image_path'
                               WHEN 'portfolio_certificates' THEN v_new_json->>'public_image_path'
                               WHEN 'portfolio_projects' THEN v_new_json->>'public_thumbnail_path'
                               WHEN 'portfolio_achievements' THEN v_new_json->>'public_image_path'
                           END
                       END AS new_path
                UNION ALL
                SELECT 'portfolio-assets',
                       TRUE,
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_old_json->>'public_resume_path'
                           WHEN 'portfolio_certificates' THEN v_old_json->>'public_document_path'
                       END,
                       CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE
                           CASE TG_TABLE_NAME
                               WHEN 'portfolio_profile' THEN v_new_json->>'public_resume_path'
                               WHEN 'portfolio_certificates' THEN v_new_json->>'public_document_path'
                           END
                       END
                UNION ALL
                SELECT 'portfolio-drafts',
                       FALSE,
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_old_json->>'draft_image_path'
                           WHEN 'portfolio_certificates' THEN v_old_json->>'draft_image_path'
                           WHEN 'portfolio_projects' THEN v_old_json->>'draft_thumbnail_path'
                           WHEN 'portfolio_achievements' THEN v_old_json->>'draft_image_path'
                       END,
                       CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE
                           CASE TG_TABLE_NAME
                               WHEN 'portfolio_profile' THEN v_new_json->>'draft_image_path'
                               WHEN 'portfolio_certificates' THEN v_new_json->>'draft_image_path'
                               WHEN 'portfolio_projects' THEN v_new_json->>'draft_thumbnail_path'
                               WHEN 'portfolio_achievements' THEN v_new_json->>'draft_image_path'
                           END
                       END
                UNION ALL
                SELECT 'portfolio-drafts',
                       FALSE,
                       CASE TG_TABLE_NAME
                           WHEN 'portfolio_profile' THEN v_old_json->>'draft_resume_path'
                           WHEN 'portfolio_certificates' THEN v_old_json->>'draft_document_path'
                       END,
                       CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE
                           CASE TG_TABLE_NAME
                               WHEN 'portfolio_profile' THEN v_new_json->>'draft_resume_path'
                               WHEN 'portfolio_certificates' THEN v_new_json->>'draft_document_path'
                           END
                       END
            ) d
            WHERE d.old_path IS NOT NULL
              AND pg_catalog.length(pg_catalog.btrim(d.old_path)) > 0
              AND d.old_path IS DISTINCT FROM d.new_path
        LOOP
            IF TG_OP = 'DELETE' THEN
                v_reason := 'delete_item';
            ELSIF v_old.is_public AND (v_new_json->>'status') = 'draft' THEN
                v_reason := 'unpublish';
            ELSIF v_old.is_public THEN
                v_reason := 'republish_replace';
            ELSE
                v_reason := 'draft_replace';
            END IF;

            PERFORM public._enqueue_portfolio_cleanup((v_old_json->>'user_id')::pg_catalog.uuid, v_old.bucket_id, v_old.old_path, v_reason, 0);
        END LOOP;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.handle_portfolio_asset_lifecycle() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_portfolio_asset_lifecycle() FROM anon;
REVOKE ALL ON FUNCTION public.handle_portfolio_asset_lifecycle() FROM authenticated;

DO $$
DECLARE
    tbl TEXT;
    media_tables TEXT[] := ARRAY[
        'portfolio_profile',
        'portfolio_certificates',
        'portfolio_projects',
        'portfolio_achievements'
    ];
BEGIN
    FOREACH tbl IN ARRAY media_tables LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trigger_%s_guard_assets ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trigger_%s_guard_assets BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_portfolio_asset_references()',
            tbl, tbl
        );

        EXECUTE format('DROP TRIGGER IF EXISTS trigger_%s_asset_lifecycle ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trigger_%s_asset_lifecycle AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_portfolio_asset_lifecycle()',
            tbl, tbl
        );
    END LOOP;
END
$$;

-- ==============================================================================
-- 5. Server-Side Cleanup Worker RPCs (service_role ONLY)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.claim_portfolio_cleanup_jobs(
    p_limit pg_catalog.int4 DEFAULT 25,
    p_lease_seconds pg_catalog.int4 DEFAULT 120,
    p_worker_id pg_catalog.text DEFAULT NULL
)
RETURNS SETOF public.portfolio_asset_cleanup_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_worker pg_catalog.text := COALESCE(NULLIF(pg_catalog.btrim(p_worker_id), ''), gen_random_uuid()::pg_catalog.text);
    v_lease pg_catalog.int4 := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
    v_limit pg_catalog.int4 := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));
BEGIN
    -- 1. Move exhausted expired leases to 'failed' so they cannot spin indefinitely
    UPDATE public.portfolio_asset_cleanup_queue
    SET status = 'failed',
        attempt_count = attempt_count + 1,
        locked_at = NULL,
        lease_expires_at = NULL,
        worker_id = NULL,
        last_error = 'Exceeded max retry attempts after worker lease expiration'
    WHERE status IN ('processing', 'deleting')
      AND lease_expires_at IS NOT NULL
      AND lease_expires_at <= pg_catalog.now()
      AND attempt_count + 1 >= 10;

    -- 2. Atomically claim pending jobs, expired processing leases, and ready/expired deleting jobs
    RETURN QUERY
    WITH candidates AS (
        SELECT id
        FROM public.portfolio_asset_cleanup_queue
        WHERE (
            status = 'pending'
            AND next_retry_at <= pg_catalog.now()
            AND attempt_count < 10
        ) OR (
            status = 'processing'
            AND lease_expires_at IS NOT NULL
            AND lease_expires_at <= pg_catalog.now()
            AND attempt_count + 1 < 10
        ) OR (
            status = 'deleting'
            AND (
                (worker_id IS NULL AND next_retry_at <= pg_catalog.now() AND attempt_count < 10)
                OR (lease_expires_at IS NOT NULL AND lease_expires_at <= pg_catalog.now() AND attempt_count + 1 < 10)
            )
        )
        ORDER BY created_at ASC
        LIMIT v_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.portfolio_asset_cleanup_queue q
    SET status = CASE WHEN q.status = 'deleting' THEN 'deleting' ELSE 'processing' END,
        locked_at = pg_catalog.now(),
        lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease),
        worker_id = v_worker,
        attempt_count = CASE
            WHEN q.status IN ('processing', 'deleting') AND q.lease_expires_at IS NOT NULL AND q.lease_expires_at <= pg_catalog.now()
            THEN q.attempt_count + 1
            ELSE q.attempt_count
        END,
        last_error = CASE
            WHEN q.status IN ('processing', 'deleting') AND q.lease_expires_at IS NOT NULL AND q.lease_expires_at <= pg_catalog.now()
            THEN 'Reclaimed after previous worker lease expired'
            ELSE q.last_error
        END
    FROM candidates c
    WHERE q.id = c.id
    RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_portfolio_cleanup_jobs(pg_catalog.int4, pg_catalog.int4, pg_catalog.text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_portfolio_cleanup_jobs(pg_catalog.int4, pg_catalog.int4, pg_catalog.text) FROM anon;
REVOKE ALL ON FUNCTION public.claim_portfolio_cleanup_jobs(pg_catalog.int4, pg_catalog.int4, pg_catalog.text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.claim_portfolio_cleanup_jobs(pg_catalog.int4, pg_catalog.int4, pg_catalog.text) TO service_role;

CREATE OR REPLACE FUNCTION public.commit_cleanup_deletion_claim(
    p_job_id pg_catalog.uuid,
    p_worker_id pg_catalog.text,
    p_lease_seconds pg_catalog.int4 DEFAULT 120
)
RETURNS TABLE(allow_delete BOOLEAN, bucket_id TEXT, object_path TEXT, outcome TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
    v_job public.portfolio_asset_cleanup_queue;
    v_lease pg_catalog.int4 := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
BEGIN
    SELECT * INTO v_job
    FROM public.portfolio_asset_cleanup_queue
    WHERE id = p_job_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT, 'not_found'::TEXT;
        RETURN;
    END IF;

    IF v_job.worker_id IS DISTINCT FROM p_worker_id
       OR v_job.lease_expires_at IS NULL
       OR v_job.lease_expires_at <= pg_catalog.now()
       OR v_job.status NOT IN ('processing', 'deleting') THEN
        RETURN QUERY SELECT FALSE, v_job.bucket_id, v_job.object_path, 'lease_lost'::TEXT;
        RETURN;
    END IF;

    -- Serialize with any concurrent guard_portfolio_asset_references() trigger on this exact path
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_job.bucket_id || ':' || v_job.object_path));

    IF v_job.status = 'deleting' THEN
        -- Already tombstoned by an earlier crashed worker; refresh lease for idempotent storage removal
        UPDATE public.portfolio_asset_cleanup_queue
        SET locked_at = pg_catalog.now(),
            lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease)
        WHERE id = p_job_id
          AND status = 'deleting'
          AND worker_id = p_worker_id;

        RETURN QUERY SELECT TRUE, v_job.bucket_id, v_job.object_path, 'deleting_reclaimed'::TEXT;
        RETURN;
    END IF;

    IF public.is_portfolio_asset_referenced(v_job.bucket_id, v_job.object_path) THEN
        UPDATE public.portfolio_asset_cleanup_queue
        SET status = 'cancelled_referenced',
            locked_at = NULL,
            lease_expires_at = NULL,
            worker_id = NULL,
            resolved_at = pg_catalog.now(),
            last_error = 'Cancelled: asset is currently referenced by a portfolio row'
        WHERE id = p_job_id
          AND status = 'processing'
          AND worker_id = p_worker_id;

        RETURN QUERY SELECT FALSE, v_job.bucket_id, v_job.object_path, 'cancelled_referenced'::TEXT;
        RETURN;
    END IF;

    -- Commit durable tombstone FIRST inside the same transaction as status = 'deleting'
    INSERT INTO public.portfolio_asset_tombstones (
        bucket_id,
        object_path,
        cleanup_job_id,
        claimed_by_worker_id
    )
    VALUES (
        v_job.bucket_id,
        v_job.object_path,
        v_job.id,
        p_worker_id
    )
    ON CONFLICT ON CONSTRAINT pk_portfolio_asset_tombstones DO NOTHING;

    UPDATE public.portfolio_asset_cleanup_queue
    SET status = 'deleting',
        locked_at = pg_catalog.now(),
        lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease)
    WHERE id = p_job_id
      AND status = 'processing'
      AND worker_id = p_worker_id;

    RETURN QUERY SELECT TRUE, v_job.bucket_id, v_job.object_path, 'claimed_for_deletion'::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_cleanup_deletion_claim(pg_catalog.uuid, pg_catalog.text, pg_catalog.int4) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.commit_cleanup_deletion_claim(pg_catalog.uuid, pg_catalog.text, pg_catalog.int4) FROM anon;
REVOKE ALL ON FUNCTION public.commit_cleanup_deletion_claim(pg_catalog.uuid, pg_catalog.text, pg_catalog.int4) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.commit_cleanup_deletion_claim(pg_catalog.uuid, pg_catalog.text, pg_catalog.int4) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_portfolio_cleanup_job(
    p_job_id pg_catalog.uuid,
    p_worker_id pg_catalog.text,
    p_outcome pg_catalog.text,
    p_error pg_catalog.text DEFAULT NULL,
    p_max_attempts pg_catalog.int4 DEFAULT 10
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated pg_catalog.int4;
BEGIN
    IF p_outcome = 'resolved' THEN
        UPDATE public.portfolio_asset_cleanup_queue
        SET status = 'resolved',
            locked_at = NULL,
            lease_expires_at = NULL,
            worker_id = NULL,
            resolved_at = pg_catalog.now(),
            last_error = NULL
        WHERE id = p_job_id
          AND status = 'deleting'
          AND worker_id = p_worker_id;
    ELSIF p_outcome = 'retry' THEN
        -- Keep status = 'deleting' (tombstone remains permanently active) with exponential backoff
        UPDATE public.portfolio_asset_cleanup_queue
        SET status = CASE WHEN attempt_count + 1 >= COALESCE(p_max_attempts, 10) THEN 'failed' ELSE 'deleting' END,
            attempt_count = attempt_count + 1,
            next_retry_at = pg_catalog.now() + pg_catalog.make_interval(
                secs => (60 * pg_catalog.power(2, LEAST(attempt_count, 6)))::pg_catalog.int4
            ),
            locked_at = NULL,
            lease_expires_at = NULL,
            worker_id = NULL,
            last_error = COALESCE(p_error, 'Storage removal failed')
        WHERE id = p_job_id
          AND status = 'deleting'
          AND worker_id = p_worker_id;
    ELSE
        RAISE EXCEPTION 'Invalid cleanup outcome: %', p_outcome;
    END IF;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_portfolio_cleanup_job(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_portfolio_cleanup_job(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM anon;
REVOKE ALL ON FUNCTION public.complete_portfolio_cleanup_job(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.complete_portfolio_cleanup_job(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4) TO service_role;

-- Owner RPC to safely re-queue 'failed' cleanup jobs WITHOUT clearing tombstones
CREATE OR REPLACE FUNCTION public.retry_failed_portfolio_cleanup_jobs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid pg_catalog.uuid := auth.uid();
    v_count pg_catalog.int4 := 0;
BEGIN
    IF NOT public.is_vault_owner() OR v_uid IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only the vault owner may retry failed cleanup jobs.';
    END IF;

    UPDATE public.portfolio_asset_cleanup_queue q
    SET status = CASE
            WHEN EXISTS (
                SELECT 1
                FROM public.portfolio_asset_tombstones t
                WHERE t.bucket_id = q.bucket_id
                  AND t.object_path = q.object_path
            ) THEN 'deleting'
            ELSE 'pending'
        END,
        attempt_count = 0,
        next_retry_at = pg_catalog.now(),
        locked_at = NULL,
        lease_expires_at = NULL,
        worker_id = NULL,
        last_error = 'Queued for manual retry by owner'
    WHERE q.user_id = v_uid
      AND q.status = 'failed';

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_failed_portfolio_cleanup_jobs() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.retry_failed_portfolio_cleanup_jobs() FROM anon;
GRANT EXECUTE ON FUNCTION public.retry_failed_portfolio_cleanup_jobs() TO authenticated;

-- Atomic batch reorder RPC: updates display_order in one transaction and emits at most 1 sync signal
CREATE OR REPLACE FUNCTION public.reorder_portfolio_items(
    p_section pg_catalog.text,
    p_ordered_ids pg_catalog.uuid[]
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid pg_catalog.uuid := auth.uid();
    v_table pg_catalog.text;
    v_updated pg_catalog.int4 := 0;
    v_has_published BOOLEAN := FALSE;
BEGIN
    IF NOT public.is_vault_owner() OR v_uid IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only the vault owner may reorder portfolio items.';
    END IF;

    IF p_section NOT IN ('certificates', 'projects', 'skills', 'education', 'experience', 'achievements') THEN
        RAISE EXCEPTION 'Invalid section for reordering: %', p_section;
    END IF;

    IF p_ordered_ids IS NULL OR pg_catalog.array_length(p_ordered_ids, 1) IS NULL THEN
        RETURN 0;
    END IF;

    v_table := 'portfolio_' || p_section;

    PERFORM pg_catalog.set_config('app.suppress_portfolio_sync', 'on', true);

    EXECUTE format(
        'UPDATE public.%I t
         SET display_order = u.ord::pg_catalog.int4,
             updated_at = pg_catalog.now()
         FROM pg_catalog.unnest($1) WITH ORDINALITY AS u(id, ord)
         WHERE t.id = u.id
           AND t.user_id = $2',
        v_table
    )
    USING p_ordered_ids, v_uid;

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    EXECUTE format(
        'SELECT EXISTS (
             SELECT 1 FROM public.%I
             WHERE id = ANY($1) AND user_id = $2 AND status = ''published''
         )',
        v_table
    )
    INTO v_has_published
    USING p_ordered_ids, v_uid;

    PERFORM pg_catalog.set_config('app.suppress_portfolio_sync', 'off', true);

    IF v_has_published THEN
        INSERT INTO public.portfolio_sync_events (section, version, updated_at)
        VALUES (p_section, 1, pg_catalog.now())
        ON CONFLICT (section) DO UPDATE SET
            version = public.portfolio_sync_events.version + 1,
            updated_at = pg_catalog.now();
    END IF;

    RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_portfolio_items(pg_catalog.text, pg_catalog.uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reorder_portfolio_items(pg_catalog.text, pg_catalog.uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.reorder_portfolio_items(pg_catalog.text, pg_catalog.uuid[]) TO authenticated;

-- ==============================================================================
-- 6. Restricted Public Views (Safe Published Columns Only) & Realtime Signal
-- ==============================================================================
-- Note (L3): Views intentionally execute with view-owner privileges (not security_invoker)
-- so anonymous visitors remain completely blocked from base tables while reading ONLY
-- projected public columns filtered strictly by WHERE status = 'published'.
CREATE OR REPLACE VIEW public.public_portfolio_profile AS
SELECT
    id,
    brand_name,
    full_name,
    greeting_prefix,
    dynamic_roles,
    headline,
    about_title,
    bio,
    location,
    footer_text,
    CASE WHEN public_image_path IS NOT NULL THEN NULL ELSE profile_image_url END AS static_profile_image_url,
    (public_image_path IS NOT NULL) AS has_managed_image,
    CASE WHEN public_resume_path IS NOT NULL THEN NULL ELSE resume_url END AS static_resume_url,
    (public_resume_path IS NOT NULL) AS has_managed_resume,
    email,
    phone,
    whatsapp_number,
    whatsapp_url,
    linkedin_url,
    linkedin_label,
    github_url,
    facebook_url,
    instagram_url,
    published_at,
    pg_catalog.floor(pg_catalog.date_part('epoch', updated_at))::pg_catalog.int8 AS asset_version
FROM public.portfolio_profile
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_certificates AS
SELECT
    id,
    title,
    issuer,
    issue_date,
    credential_id,
    credential_url,
    description,
    CASE WHEN public_image_path IS NOT NULL THEN NULL ELSE image_url END AS static_image_url,
    (public_image_path IS NOT NULL) AS has_managed_image,
    CASE WHEN public_document_path IS NOT NULL THEN NULL ELSE document_url END AS static_document_url,
    (public_document_path IS NOT NULL) AS has_managed_document,
    display_order,
    published_at,
    pg_catalog.floor(pg_catalog.date_part('epoch', updated_at))::pg_catalog.int8 AS asset_version
FROM public.portfolio_certificates
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_projects AS
SELECT
    id,
    title,
    description,
    technologies,
    github_url,
    live_url,
    CASE WHEN public_thumbnail_path IS NOT NULL THEN NULL ELSE thumbnail_url END AS static_thumbnail_url,
    (public_thumbnail_path IS NOT NULL) AS has_managed_thumbnail,
    display_order,
    published_at,
    pg_catalog.floor(pg_catalog.date_part('epoch', updated_at))::pg_catalog.int8 AS asset_version
FROM public.portfolio_projects
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_skills AS
SELECT
    id,
    name,
    category,
    proficiency,
    display_order,
    published_at
FROM public.portfolio_skills
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_education AS
SELECT
    id,
    institution,
    degree,
    field,
    date_range,
    grade_cgpa,
    description,
    display_order,
    published_at
FROM public.portfolio_education
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_experience AS
SELECT
    id,
    company,
    role,
    date_range,
    location,
    description,
    responsibilities,
    display_order,
    published_at
FROM public.portfolio_experience
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_portfolio_achievements AS
SELECT
    id,
    title,
    description,
    achievement_date,
    link_url,
    CASE WHEN public_image_path IS NOT NULL THEN NULL ELSE image_url END AS static_image_url,
    (public_image_path IS NOT NULL) AS has_managed_image,
    display_order,
    published_at,
    pg_catalog.floor(pg_catalog.date_part('epoch', updated_at))::pg_catalog.int8 AS asset_version
FROM public.portfolio_achievements
WHERE status = 'published';

DO $$
DECLARE
    vw TEXT;
    pub_views TEXT[] := ARRAY[
        'public_portfolio_profile',
        'public_portfolio_certificates',
        'public_portfolio_projects',
        'public_portfolio_skills',
        'public_portfolio_education',
        'public_portfolio_experience',
        'public_portfolio_achievements'
    ];
BEGIN
    FOREACH vw IN ARRAY pub_views LOOP
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', vw);
        EXECUTE format('REVOKE ALL ON public.%I FROM anon', vw);
        EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', vw);
        EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', vw);
    END LOOP;
END
$$;

-- Realtime Broadcast Signal Table (ZERO PII, ZERO drafts, emits ONLY on published changes)
CREATE TABLE IF NOT EXISTS public.portfolio_sync_events (
    section TEXT PRIMARY KEY,
    version BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON public.portfolio_sync_events FROM PUBLIC;
REVOKE ALL ON public.portfolio_sync_events FROM anon;
REVOKE ALL ON public.portfolio_sync_events FROM authenticated;
GRANT SELECT ON public.portfolio_sync_events TO anon, authenticated;
ALTER TABLE public.portfolio_sync_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can subscribe to portfolio sync events" ON public.portfolio_sync_events;
CREATE POLICY "Public can subscribe to portfolio sync events"
    ON public.portfolio_sync_events FOR SELECT
    TO anon, authenticated
    USING (true);

INSERT INTO public.portfolio_sync_events (section, version)
VALUES
    ('profile', 1),
    ('certificates', 1),
    ('projects', 1),
    ('skills', 1),
    ('education', 1),
    ('experience', 1),
    ('achievements', 1)
ON CONFLICT (section) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sync_portfolio_publish_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_should_notify BOOLEAN := FALSE;
    v_section pg_catalog.text := pg_catalog.regexp_replace(TG_TABLE_NAME, '^portfolio_', '');
BEGIN
    IF pg_catalog.current_setting('app.suppress_portfolio_sync', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_should_notify := (NEW.status = 'published');
    ELSIF TG_OP = 'UPDATE' THEN
        v_should_notify := (OLD.status = 'published' OR NEW.status = 'published');
    ELSIF TG_OP = 'DELETE' THEN
        v_should_notify := (OLD.status = 'published');
    END IF;

    IF v_should_notify THEN
        INSERT INTO public.portfolio_sync_events (section, version, updated_at)
        VALUES (v_section, 1, pg_catalog.now())
        ON CONFLICT (section) DO UPDATE SET
            version = public.portfolio_sync_events.version + 1,
            updated_at = pg_catalog.now();
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_portfolio_publish_event() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_portfolio_publish_event() FROM anon;
REVOKE ALL ON FUNCTION public.sync_portfolio_publish_event() FROM authenticated;

DO $$
DECLARE
    tbl TEXT;
    all_tables TEXT[] := ARRAY[
        'portfolio_profile',
        'portfolio_certificates',
        'portfolio_projects',
        'portfolio_skills',
        'portfolio_education',
        'portfolio_experience',
        'portfolio_achievements'
    ];
BEGIN
    FOREACH tbl IN ARRAY all_tables LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trigger_%s_sync_event ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trigger_%s_sync_event AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sync_portfolio_publish_event()',
            tbl, tbl
        );
    END LOOP;
END
$$;

-- ==============================================================================
-- 7. Private Storage Buckets ('portfolio-assets' & 'portfolio-drafts')
-- ==============================================================================
-- BOTH buckets are strictly private (public = false). Zero anon storage access.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    (
        'portfolio-assets',
        'portfolio-assets',
        false,
        26214400, -- 25 MB
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    ),
    (
        'portfolio-drafts',
        'portfolio-drafts',
        false,
        26214400, -- 25 MB
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    )
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS for 'portfolio-assets' (Owner-only; public reads ONLY via Edge Function)
DROP POLICY IF EXISTS "Owner can read portfolio-assets" ON storage.objects;
CREATE POLICY "Owner can read portfolio-assets"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'portfolio-assets' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can upload portfolio-assets" ON storage.objects;
CREATE POLICY "Owner can upload portfolio-assets"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'portfolio-assets' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can update portfolio-assets" ON storage.objects;
CREATE POLICY "Owner can update portfolio-assets"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'portfolio-assets' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    )
    WITH CHECK (
        bucket_id = 'portfolio-assets' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can delete portfolio-assets" ON storage.objects;
CREATE POLICY "Owner can delete portfolio-assets"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'portfolio-assets' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

-- Storage RLS for 'portfolio-drafts' (Owner-only; strictly private)
DROP POLICY IF EXISTS "Owner can read portfolio-drafts" ON storage.objects;
CREATE POLICY "Owner can read portfolio-drafts"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'portfolio-drafts' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can upload portfolio-drafts" ON storage.objects;
CREATE POLICY "Owner can upload portfolio-drafts"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'portfolio-drafts' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can update portfolio-drafts" ON storage.objects;
CREATE POLICY "Owner can update portfolio-drafts"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'portfolio-drafts' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    )
    WITH CHECK (
        bucket_id = 'portfolio-drafts' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

DROP POLICY IF EXISTS "Owner can delete portfolio-drafts" ON storage.objects;
CREATE POLICY "Owner can delete portfolio-drafts"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'portfolio-drafts' AND
        public.is_vault_owner() AND
        (storage.foldername(name))[1] = auth.uid()::text AND
        name LIKE (auth.uid()::text || '/%') AND
        name !~ '(^|/)(\.\.?)(/|$)'
    );

COMMIT;

-- ==============================================================================
-- 8. Idempotent Realtime Publication Registration
-- ==============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'portfolio_sync_events'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.portfolio_sync_events;
        END IF;
    END IF;
END
$$;
