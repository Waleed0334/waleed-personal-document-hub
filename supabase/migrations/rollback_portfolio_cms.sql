-- ==============================================================================
-- ROLLBACK SCRIPT FOR PORTFOLIO CMS SCHEMA (DOES NOT TOUCH EXISTING VAULT)
-- ==============================================================================
-- Dependency order verified:
--   1. Remove portfolio_sync_events from supabase_realtime (idempotent)
--   2. Drop restricted public views
--   3. Drop portfolio_asset_tombstones BEFORE portfolio_asset_cleanup_queue
--      (respecting cleanup_job_id foreign-key dependency)
--   4. Drop portfolio_asset_cleanup_queue, portfolio_sync_events, and portfolio_* tables
--   5. Drop Portfolio CMS functions
--   6. Drop ONLY portfolio-assets and portfolio-drafts policies on storage.objects
--
-- Note: Empty and delete 'portfolio-assets' and 'portfolio-drafts' buckets via
-- Supabase Storage API / Dashboard before or after running this script.
-- Existing 'vault' bucket, 'documents', 'categories', 'user_profiles', and
-- 'vault_settings' remain 100% untouched.
-- ==============================================================================

-- 1. Unschedule cron cleanup job if pg_cron is installed (idempotent)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup-portfolio-assets-every-5m') THEN
            PERFORM cron.unschedule('cleanup-portfolio-assets-every-5m');
        END IF;
    END IF;
END
$$;

-- 2. Unregister from Realtime publication (if registered)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'portfolio_sync_events'
        ) THEN
            ALTER PUBLICATION supabase_realtime DROP TABLE public.portfolio_sync_events;
        END IF;
    END IF;
END
$$;

BEGIN;

-- 2. Drop Restricted Public Views
DROP VIEW IF EXISTS public.public_portfolio_achievements;
DROP VIEW IF EXISTS public.public_portfolio_experience;
DROP VIEW IF EXISTS public.public_portfolio_education;
DROP VIEW IF EXISTS public.public_portfolio_skills;
DROP VIEW IF EXISTS public.public_portfolio_projects;
DROP VIEW IF EXISTS public.public_portfolio_certificates;
DROP VIEW IF EXISTS public.public_portfolio_profile;

-- 3. Drop Tombstones, Queue-Returning Functions, and Cleanup Queue (explicit dependency order)
DROP TABLE IF EXISTS public.portfolio_asset_tombstones;
DROP FUNCTION IF EXISTS public.claim_portfolio_cleanup_jobs(pg_catalog.int4, pg_catalog.int4, pg_catalog.text);
DROP TABLE IF EXISTS public.portfolio_asset_cleanup_queue;
DROP TABLE IF EXISTS public.portfolio_sync_events;

-- 4. Drop Portfolio CMS Tables (CASCADE removes attached triggers/indexes)
DROP TABLE IF EXISTS public.portfolio_achievements CASCADE;
DROP TABLE IF EXISTS public.portfolio_experience CASCADE;
DROP TABLE IF EXISTS public.portfolio_education CASCADE;
DROP TABLE IF EXISTS public.portfolio_skills CASCADE;
DROP TABLE IF EXISTS public.portfolio_projects CASCADE;
DROP TABLE IF EXISTS public.portfolio_certificates CASCADE;
DROP TABLE IF EXISTS public.portfolio_profile CASCADE;

-- 5. Drop ONLY Portfolio Storage Policies (preserve all 'vault' policies) BEFORE dropping is_vault_owner()
DROP POLICY IF EXISTS "Owner can read portfolio-assets" ON storage.objects;
DROP POLICY IF EXISTS "Owner can upload portfolio-assets" ON storage.objects;
DROP POLICY IF EXISTS "Owner can update portfolio-assets" ON storage.objects;
DROP POLICY IF EXISTS "Owner can delete portfolio-assets" ON storage.objects;

DROP POLICY IF EXISTS "Owner can read portfolio-drafts" ON storage.objects;
DROP POLICY IF EXISTS "Owner can upload portfolio-drafts" ON storage.objects;
DROP POLICY IF EXISTS "Owner can update portfolio-drafts" ON storage.objects;
DROP POLICY IF EXISTS "Owner can delete portfolio-drafts" ON storage.objects;

-- 6. Drop Remaining Portfolio CMS Helper & Worker Functions
DROP FUNCTION IF EXISTS public.reorder_portfolio_items(pg_catalog.text, pg_catalog.uuid[]);
DROP FUNCTION IF EXISTS public.retry_failed_portfolio_cleanup_jobs();
DROP FUNCTION IF EXISTS public.complete_portfolio_cleanup_job(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4);
DROP FUNCTION IF EXISTS public.commit_cleanup_deletion_claim(pg_catalog.uuid, pg_catalog.text, pg_catalog.int4);
DROP FUNCTION IF EXISTS public.handle_portfolio_asset_lifecycle();
DROP FUNCTION IF EXISTS public.guard_portfolio_asset_references();
DROP FUNCTION IF EXISTS public.clear_portfolio_publish_intent(pg_catalog.text, pg_catalog.text);
DROP FUNCTION IF EXISTS public.register_portfolio_publish_intent(pg_catalog.text, pg_catalog.text);
DROP FUNCTION IF EXISTS public._enqueue_portfolio_cleanup(pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text, pg_catalog.int4);
DROP FUNCTION IF EXISTS public.is_portfolio_asset_referenced(pg_catalog.text, pg_catalog.text);
DROP FUNCTION IF EXISTS public.sync_portfolio_publish_event();
DROP FUNCTION IF EXISTS public.prevent_portfolio_profile_delete();
DROP FUNCTION IF EXISTS public.handle_portfolio_publish_timestamps();
DROP FUNCTION IF EXISTS public.is_vault_owner();

COMMIT;
