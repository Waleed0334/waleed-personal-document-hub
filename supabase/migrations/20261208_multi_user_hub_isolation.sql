-- ==============================================================================
-- WALEED'S PERSONAL DOCUMENT HUB -> MULTI-USER HUB ISOLATION MIGRATION
-- ==============================================================================
-- Preserves the existing owner account (wa006514@gmail.com, is_owner = TRUE),
-- existing vault_settings, categories, documents, private 'vault' bucket, and
-- owner-only Portfolio CMS isolation while enabling independent verified users.
--
-- Security Invariants:
--   1. Verified-only signup provisioning (email_confirmed_at IS NOT NULL).
--   2. At most ONE user_profiles row may ever hold is_owner = TRUE.
--   3. Normal Hub users always receive is_owner = FALSE.
--   4. NO owner bypass exists on documents, custom categories, user_profiles,
--      or 'vault' storage objects.
--   5. Documents cannot reference another user's custom category_id.
--   6. Portfolio CMS remains strictly restricted to public.is_vault_owner().
-- ==============================================================================

BEGIN;

-- 1. Verify existing owner integrity and authorized_owner_email configuration
DO $$
DECLARE
    v_owner_count INTEGER;
    v_owner_email TEXT;
BEGIN
    SELECT COUNT(*) INTO v_owner_count
    FROM public.user_profiles
    WHERE is_owner = TRUE;

    IF v_owner_count > 1 THEN
        RAISE EXCEPTION 'Migration aborted: expected at most 1 owner in public.user_profiles, found %.', v_owner_count;
    END IF;

    SELECT value INTO v_owner_email
    FROM public.vault_settings
    WHERE key = 'authorized_owner_email';

    IF v_owner_email IS NULL OR pg_catalog.length(pg_catalog.btrim(v_owner_email)) = 0 THEN
        RAISE EXCEPTION 'Migration aborted: public.vault_settings missing authorized_owner_email.';
    END IF;
END
$$;

-- 2. Remove owner name default for new generic users & enforce singleton owner invariants
ALTER TABLE public.user_profiles
    ALTER COLUMN full_name SET DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_single_vault_owner
    ON public.user_profiles (is_owner)
    WHERE is_owner = TRUE;

-- Prevent accidental deletion of the designated owner profile (normal users with is_owner = FALSE may delete)
CREATE OR REPLACE FUNCTION public.prevent_owner_profile_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Security/Integrity Violation: The designated vault owner profile cannot be deleted.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_owner_profile_delete() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_owner_profile_delete() FROM anon;
REVOKE ALL ON FUNCTION public.prevent_owner_profile_delete() FROM authenticated;

DROP TRIGGER IF EXISTS trigger_prevent_owner_profile_delete ON public.user_profiles;
CREATE TRIGGER trigger_prevent_owner_profile_delete
    BEFORE DELETE ON public.user_profiles
    FOR EACH ROW
    WHEN (OLD.is_owner = TRUE)
    EXECUTE FUNCTION public.prevent_owner_profile_delete();

-- 3. Update handle_new_user() for verified multi-user registration + designated owner
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    existing_owner_count pg_catalog.int4;
    configured_owner_email pg_catalog.text;
    v_is_owner pg_catalog.bool := FALSE;
    v_full_name pg_catalog.text;
BEGIN
    -- Require verified email before provisioning a profile (prevents unverified squatting)
    IF NEW.email_confirmed_at IS NULL OR NEW.email IS NULL THEN
        RETURN NEW;
    END IF;

    -- Idempotency check if profile already exists
    IF EXISTS (
        SELECT 1
        FROM public.user_profiles
        WHERE id = NEW.id
    ) THEN
        RETURN NEW;
    END IF;

    -- Serialize owner check to avoid race conditions during concurrent signups
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('vault_owner_initialization_lock'::pg_catalog.text));

    SELECT pg_catalog.count(*) INTO existing_owner_count
    FROM public.user_profiles
    WHERE is_owner = TRUE;

    SELECT value INTO configured_owner_email
    FROM public.vault_settings
    WHERE key = 'authorized_owner_email';

    -- Only the designated owner email receives is_owner = TRUE (if unclaimed)
    IF existing_owner_count = 0
       AND configured_owner_email IS NOT NULL
       AND pg_catalog.lower(NEW.email) = pg_catalog.lower(configured_owner_email) THEN
        v_is_owner := TRUE;
    END IF;

    v_full_name := COALESCE(
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'name'), ''),
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'user_name'), ''),
        NULLIF(pg_catalog.split_part(NEW.email, '@', 1), ''),
        'Vault User'
    );

    INSERT INTO public.user_profiles (id, email, full_name, is_owner)
    VALUES (NEW.id, NEW.email, v_full_name, v_is_owner)
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- 4. Defensively drop legacy permissive policies & replace documents INSERT/UPDATE policies
--    with strict category ownership validation (categories.id NOT NULL enforced at table level)
DROP POLICY IF EXISTS "Allow all authenticated users access" ON public.documents;
DROP POLICY IF EXISTS "Allow public read access" ON public.documents;
DROP POLICY IF EXISTS "Users can manage documents" ON public.documents;

DROP POLICY IF EXISTS "Owner can insert own documents" ON public.documents;
CREATE POLICY "Owner can insert own documents"
    ON public.documents FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id AND
        file_path LIKE (auth.uid()::text || '/' || id::text || '/%') AND
        file_path !~ '(^|/)(\.\.?)(/|$)' AND
        EXISTS (
            SELECT 1
            FROM public.categories c
            WHERE c.id = category_id
              AND (c.is_system = TRUE OR c.user_id = auth.uid())
        )
    );

DROP POLICY IF EXISTS "Owner can update own documents" ON public.documents;
CREATE POLICY "Owner can update own documents"
    ON public.documents FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id AND
        file_path LIKE (auth.uid()::text || '/' || id::text || '/%') AND
        file_path !~ '(^|/)(\.\.?)(/|$)' AND
        EXISTS (
            SELECT 1
            FROM public.categories c
            WHERE c.id = category_id
              AND (c.is_system = TRUE OR c.user_id = auth.uid())
        )
    );

COMMIT;
