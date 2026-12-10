-- ==============================================================================
-- PRE-FLIGHT READ-ONLY VERIFICATION SCRIPT FOR SUPABASE PROJECT
-- Project: waleed-document-hub (riujcltslmmrimjdgyor)
-- ==============================================================================
-- Run this script in Supabase Dashboard -> SQL Editor BEFORE executing any
-- Portfolio CMS migrations. It performs READ-ONLY inspection queries only.
-- ==============================================================================

-- 1. Verify existing tables in public schema and RLS status
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Verify existing RLS policies on public and storage schemas
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

-- 3. Verify existing storage buckets (confirm 'vault' is private and no name collisions)
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
FROM storage.buckets
ORDER BY id;

-- 4. Verify single authorized owner exists and vault_settings is intact
SELECT id, email, full_name, is_owner, created_at
FROM public.user_profiles
ORDER BY created_at;

SELECT key, value, description, updated_at
FROM public.vault_settings
ORDER BY key;

-- 5. Verify existing auth triggers and functions
SELECT tgname, tgrelid::regclass AS table_name, tgenabled
FROM pg_trigger
WHERE tgname IN ('on_auth_user_created', 'trigger_protect_user_profile_fields', 'trigger_documents_updated_at')
ORDER BY tgname;

-- 6. Verify Realtime publication membership
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;

-- 7. Check availability of extensions for server-side scheduled cleanup
SELECT name, default_version, installed_version
FROM pg_available_extensions
WHERE name IN ('pg_cron', 'pg_net', 'supabase_vault')
ORDER BY name;
