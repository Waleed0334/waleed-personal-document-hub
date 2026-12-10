import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

console.log('--- Starting Real PostgreSQL (PGlite) Migration, Trigger, RLS & Concurrency Tests ---');

const db = new PGlite();

// Bootstrap Supabase-compatible extensions/roles/auth/storage stubs in local PGlite
await db.exec(`
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN;

  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE SCHEMA IF NOT EXISTS storage;
  CREATE SCHEMA IF NOT EXISTS extensions;

  CREATE TABLE auth.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT,
    email_confirmed_at TIMESTAMPTZ,
    raw_user_meta_data JSONB DEFAULT '{}'::jsonb
  );

  CREATE OR REPLACE FUNCTION auth.uid()
  RETURNS UUID
  LANGUAGE sql
  STABLE
  AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  CREATE TABLE storage.buckets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    public BOOLEAN DEFAULT FALSE,
    file_size_limit BIGINT,
    allowed_mime_types TEXT[]
  );

  CREATE TABLE storage.objects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id TEXT NOT NULL,
    name TEXT NOT NULL
  );

  CREATE OR REPLACE FUNCTION storage.foldername(name TEXT)
  RETURNS TEXT[]
  LANGUAGE sql
  IMMUTABLE
  AS $$
    SELECT string_to_array(name, '/');
  $$;

  CREATE PUBLICATION supabase_realtime;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
  GRANT ALL ON TABLE storage.objects TO authenticated, service_role;
`);

// Execute existing initial vault schema & document access RPC
const initialSql = fs
  .readFileSync(path.resolve('supabase/migrations/20261115_initial_schema.sql'), 'utf8')
  .replace(/CREATE EXTENSION IF NOT EXISTS "uuid-ossp";/g, '-- uuid-ossp skipped in pglite (gen_random_uuid built-in)');
await db.exec(initialSql);
const accessRpcSql = fs.readFileSync(path.resolve('supabase/migrations/20261115_record_document_access_rpc.sql'), 'utf8');
await db.exec(accessRpcSql);

// Register the authorized owner in auth.users BEFORE multi-user migration (simulating existing vault owner & data)
const OWNER_ID = '11111111-1111-4111-8111-111111111111';
await db.query(
  `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
   VALUES ($1, 'wa006514@gmail.com', now(), '{"full_name":"Waleed Ahmed Siddiqui"}'::jsonb)`,
  [OWNER_ID]
);

// Owner creates a pre-existing private vault document BEFORE multi-user upgrade
const OWNER_DOC_ID = '10101010-1010-4101-8101-101010101010';
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
await db.query(
  `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
   VALUES ($1, $2, 'Owner Private Passport', 'passport.pdf', $3, 1024, 'application/pdf', '00000000-0000-0000-0000-000000000001', 'Personal Documents')`,
  [OWNER_DOC_ID, OWNER_ID, `${OWNER_ID}/${OWNER_DOC_ID}/passport.pdf`]
);
await db.exec(`COMMIT;`);

// Execute new additive multi-user migration TWICE to confirm idempotency & data preservation
const multiUserSql = fs.readFileSync(path.resolve('supabase/migrations/20261208_multi_user_hub_isolation.sql'), 'utf8');
await db.exec(multiUserSql);
await db.exec(multiUserSql);

const preExistingOwner = await db.query(`SELECT id, email, full_name, is_owner FROM public.user_profiles WHERE id = $1`, [OWNER_ID]);
assert.equal(preExistingOwner.rows[0].is_owner, true);
assert.equal(preExistingOwner.rows[0].full_name, 'Waleed Ahmed Siddiqui');

// Verify unverified user gets NO profile until email_confirmed_at is set
const UNVERIFIED_ID = '20202020-2020-4202-8202-202020202020';
await db.query(
  `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
   VALUES ($1, 'pending@example.com', NULL, '{"full_name":"Pending User"}'::jsonb)`,
  [UNVERIFIED_ID]
);
const pendingProfileRes = await db.query(`SELECT count(*)::int AS cnt FROM public.user_profiles WHERE id = $1`, [UNVERIFIED_ID]);
assert.equal(pendingProfileRes.rows[0].cnt, 0, 'Unverified user must not receive user_profiles row');

// Register verified User A and User B -> both must succeed with is_owner = FALSE
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const USER_B_ID = '33333333-3333-4333-8333-333333333333';
await db.query(
  `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
   VALUES ($1, 'alice@example.com', now(), '{"full_name":"Alice Example"}'::jsonb)`,
  [USER_A_ID]
);
await db.query(
  `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
   VALUES ($1, 'bob@example.com', now(), '{}'::jsonb)`,
  [USER_B_ID]
);

const usersCheck = await db.query(`SELECT id, email, full_name, is_owner FROM public.user_profiles ORDER BY id`);
assert.equal(usersCheck.rows.length, 3);
assert.deepEqual(
  usersCheck.rows.map((r) => ({ id: r.id, is_owner: r.is_owner })),
  [
    { id: OWNER_ID, is_owner: true },
    { id: USER_A_ID, is_owner: false },
    { id: USER_B_ID, is_owner: false },
  ]
);
assert.equal(usersCheck.rows[1].full_name, 'Alice Example');
assert.equal(usersCheck.rows[2].full_name, 'bob');

// Verify singleton owner invariant: a second is_owner = TRUE row cannot exist
await assert.rejects(
  db.query(
    `INSERT INTO public.user_profiles (id, email, full_name, is_owner) VALUES ($1, 'fake@example.com', 'Fake', TRUE)`,
    [UNVERIFIED_ID]
  ),
  /uq_single_vault_owner|duplicate key/
);
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${USER_A_ID}', true);`);
await assert.rejects(
  db.query(`UPDATE public.user_profiles SET is_owner = TRUE WHERE id = $1`, [USER_A_ID]),
  /permission denied|Privilege escalation attempt/
);
await db.exec(`ROLLBACK;`);
console.log('✓ Multi-user verified registration, unverified deferral, and single-owner enforcement verified.');

// Execute Portfolio CMS Schema migration TWICE to verify 100% idempotency (including Realtime!)
const schemaSql = fs.readFileSync(path.resolve('supabase/migrations/20261206_portfolio_cms_schema.sql'), 'utf8');
await db.exec(schemaSql);
await db.exec(schemaSql);
console.log('✓ 20261206_portfolio_cms_schema.sql executed cleanly and idempotently in real PostgreSQL.');

// Verify buckets are strictly private
const bucketsRes = await db.query(`SELECT id, public FROM storage.buckets ORDER BY id`);
assert.deepEqual(bucketsRes.rows, [
  { id: 'portfolio-assets', public: false },
  { id: 'portfolio-drafts', public: false },
  { id: 'vault', public: false },
]);

// Execute Seed SQL TWICE to verify idempotency and verbatim seed assertions
const seedSql = fs.readFileSync(path.resolve('supabase/migrations/20261206_portfolio_seed.sql'), 'utf8');
await db.exec(seedSql);
await db.exec(seedSql);

const counts = await db.query(`
  SELECT
    (SELECT count(*)::int FROM public.portfolio_profile) AS profiles,
    (SELECT count(*)::int FROM public.portfolio_certificates) AS certs,
    (SELECT count(*)::int FROM public.portfolio_projects) AS projects,
    (SELECT count(*)::int FROM public.portfolio_skills) AS skills,
    (SELECT count(*)::int FROM public.portfolio_education) AS edu
`);
assert.deepEqual(counts.rows[0], { profiles: 1, certs: 3, projects: 6, skills: 9, edu: 3 });
console.log('✓ 20261206_portfolio_seed.sql executed idempotently with all in-transaction assertions.');

// Verify Singleton Profile enforcement: duplicate insert blocked, DELETE blocked, owner DELETE RESTRICT blocked
await assert.rejects(
  db.query(
    `INSERT INTO public.portfolio_profile (user_id, brand_name, full_name, headline, bio)
     VALUES ($1, 'X', 'X', 'X', 'X')`,
    [OWNER_ID]
  ),
  /uq_portfolio_profile_singleton|duplicate key/
);
await assert.rejects(db.query(`DELETE FROM public.portfolio_profile`), /singleton row cannot be deleted/);
await assert.rejects(
  db.query(`DELETE FROM auth.users WHERE id = $1`, [OWNER_ID]),
  /violates foreign key constraint|portfolio_profile|designated vault owner profile cannot be deleted/
);
console.log('✓ Singleton profile duplicate/delete & owner delete protections verified.');

// Verify C1 fix: INSERT/UPDATE/DELETE on ALL 4 media tables execute guard & lifecycle triggers cleanly
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
const draftPath = `${OWNER_ID}/certificates/20000000-0000-4000-8000-000000000099/image/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa_cert.png`;
const pubPath = `${OWNER_ID}/certificates/20000000-0000-4000-8000-000000000099/image/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb_cert.png`;
const projPath = `${OWNER_ID}/projects/30000000-0000-4000-8000-000000000099/thumbnail/cccccccc-cccc-4ccc-8ccc-cccccccccccc_proj.png`;
const achPath = `${OWNER_ID}/achievements/60000000-0000-4000-8000-000000000099/image/dddddddd-dddd-4ddd-8ddd-dddddddddddd_ach.png`;
const profImgPath = `${OWNER_ID}/profile/10000000-0000-4000-8000-000000000001/image/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee_me.png`;

// Test Fix D: register_portfolio_publish_intent & clear_portfolio_publish_intent reject backslashes and unexpected whitespace
for (const badPath of [
  `${OWNER_ID}/certificates\\evil.png`,
  `${OWNER_ID}/certificates/..\\evil.png`,
  `${OWNER_ID}/certificates/my file.png`,
  `${OWNER_ID}/certificates/bad\tfile.png`,
  `${OWNER_ID}/certificates/bad\nfile.png`,
  `${OWNER_ID}//double-slash.png`,
  `${OWNER_ID}/`,
  `${OWNER_ID}/../secret.png`,
]) {
  await db.exec(`SAVEPOINT sp_bad_reg`);
  await assert.rejects(
    db.query(`SELECT public.register_portfolio_publish_intent('portfolio-drafts', $1)`, [badPath]),
    /Security Violation: Invalid owner-scoped object path/,
    `register_portfolio_publish_intent must reject path: ${JSON.stringify(badPath)}`
  );
  await db.exec(`ROLLBACK TO SAVEPOINT sp_bad_reg; RELEASE SAVEPOINT sp_bad_reg;`);

  await db.exec(`SAVEPOINT sp_bad_clr`);
  await assert.rejects(
    db.query(`SELECT public.clear_portfolio_publish_intent('portfolio-drafts', $1)`, [badPath]),
    /Security Violation: Invalid owner-scoped object path/,
    `clear_portfolio_publish_intent must reject path: ${JSON.stringify(badPath)}`
  );
  await db.exec(`ROLLBACK TO SAVEPOINT sp_bad_clr; RELEASE SAVEPOINT sp_bad_clr;`);
}

// Test register_portfolio_publish_intent + clear_portfolio_publish_intent + triggers on certificates
await db.query(`SELECT public.register_portfolio_publish_intent('portfolio-drafts', $1)`, [draftPath]);
await db.query(
  `INSERT INTO public.portfolio_certificates (id, user_id, title, issuer, draft_image_path, status)
   VALUES ('20000000-0000-4000-8000-000000000099', $1, 'Draft Cert', 'Org', $2, 'draft')`,
  [OWNER_ID, draftPath]
);
const cancelledIntent = await db.query(
  `SELECT status FROM public.portfolio_asset_cleanup_queue WHERE bucket_id = 'portfolio-drafts' AND object_path = $1`,
  [draftPath]
);
assert.equal(cancelledIntent.rows[0].status, 'cancelled_referenced');

// Test Projects, Achievements, Profile media triggers (all previously crashed before C1 fix!)
await db.query(
  `INSERT INTO public.portfolio_projects (id, user_id, title, description, public_thumbnail_path, status)
   VALUES ('30000000-0000-4000-8000-000000000099', $1, 'Dyn Proj', 'Desc', $2, 'published')`,
  [OWNER_ID, projPath]
);
await db.query(
  `INSERT INTO public.portfolio_achievements (id, user_id, title, public_image_path, status)
   VALUES ('60000000-0000-4000-8000-000000000099', $1, 'Award', $2, 'published')`,
  [OWNER_ID, achPath]
);
await db.query(
  `UPDATE public.portfolio_profile SET public_image_path = $1 WHERE id = '10000000-0000-4000-8000-000000000001'`,
  [profImgPath]
);

// Publish cert, then unpublish -> verify queue gets unpublish job
await db.query(`SELECT public.register_portfolio_publish_intent('portfolio-assets', $1)`, [pubPath]);
await db.query(
  `UPDATE public.portfolio_certificates
   SET status = 'published', public_image_path = $1, draft_image_path = NULL
   WHERE id = '20000000-0000-4000-8000-000000000099'`,
  [pubPath]
);
await db.query(
  `UPDATE public.portfolio_certificates
   SET status = 'draft', public_image_path = NULL, draft_image_path = $1
   WHERE id = '20000000-0000-4000-8000-000000000099'`,
  [draftPath]
);
// Also delete achievement -> verify delete_item enqueued
await db.query(`DELETE FROM public.portfolio_achievements WHERE id = '60000000-0000-4000-8000-000000000099'`);
await db.exec(`COMMIT;`);
console.log('✓ Triggers across all 4 media tables (profile, certificates, projects, achievements) succeeded at runtime.');

// Verify anon restrictions: zero access to base tables, queue, tombstones, documents; drafts hidden in views
for (const forbidden of [
  'public.portfolio_profile',
  'public.portfolio_certificates',
  'public.portfolio_projects',
  'public.portfolio_asset_cleanup_queue',
  'public.portfolio_asset_tombstones',
  'public.documents',
]) {
  await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
  await assert.rejects(db.query(`SELECT * FROM ${forbidden}`), /permission denied/);
  await db.exec(`ROLLBACK;`);
}
await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
const pubCerts = await db.query(`SELECT * FROM public.public_portfolio_certificates`);
assert.equal(pubCerts.rows.length, 3, 'Draft certificate must be invisible in public_portfolio_certificates');
assert.equal('user_id' in pubCerts.rows[0], false);
assert.equal('draft_image_path' in pubCerts.rows[0], false);
assert.equal('public_image_path' in pubCerts.rows[0], false);
await db.exec(`COMMIT;`);
console.log('✓ Anonymous role denied on all base/queue/tombstone/vault tables and sees only safe published view columns.');

// Test Tombstone Enforcement, Lease Recovery, Worker-ID Fencing & Both Race Orders (as service_role)
await db.exec(`BEGIN; SET LOCAL ROLE service_role;`);
const claimed = await db.query(
  `SELECT * FROM public.claim_portfolio_cleanup_jobs(25, 120, 'worker-1')`
);
assert.ok(claimed.rows.length >= 2, 'Should claim unpublish + delete_item jobs');

const unpubJob = claimed.rows.find((r) => r.object_path === pubPath);
assert.ok(unpubJob, 'Unpublish job for pubPath should be claimed');

// Commit deletion claim -> inserts tombstone + transitions to 'deleting'
const claimRes = await db.query(
  `SELECT * FROM public.commit_cleanup_deletion_claim($1, 'worker-1', 120)`,
  [unpubJob.id]
);
assert.equal(claimRes.rows[0].allow_delete, true);
assert.equal(claimRes.rows[0].outcome, 'claimed_for_deletion');
await db.exec(`COMMIT;`);

// Case B: Delayed/concurrent publish referencing tombstoned pubPath -> MUST BE REJECTED!
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
await assert.rejects(
  db.query(
    `UPDATE public.portfolio_certificates SET public_image_path = $1, status = 'published'
     WHERE id = '20000000-0000-4000-8000-000000000099'`,
    [pubPath]
  ),
  /Asset Path Tombstoned/
);
await db.exec(`ROLLBACK;`);

// Case A: Publish commits BEFORE cleanup claims deletion -> worker sees reference & cancels safely
const racePath = `${OWNER_ID}/certificates/20000000-0000-4000-8000-000000000099/image/ffffffff-ffff-4fff-8fff-ffffffffffff_race.png`;
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
const raceJobRes = await db.query(`SELECT public.register_portfolio_publish_intent('portfolio-assets', $1) AS id`, [racePath]);
await db.exec(`COMMIT;`);
// Pretend 5m grace elapsed (superuser test setup) and worker-race claims it into 'processing'
await db.query(`UPDATE public.portfolio_asset_cleanup_queue SET next_retry_at = now() - interval '1 second' WHERE id = $1`, [raceJobRes.rows[0].id]);
await db.exec(`BEGIN; SET LOCAL ROLE service_role;`);
await db.query(`SELECT * FROM public.claim_portfolio_cleanup_jobs(25, 120, 'worker-race')`);
await db.exec(`COMMIT;`);
// Publish commits BEFORE commit_cleanup_deletion_claim runs!
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
await db.query(`UPDATE public.portfolio_certificates SET public_image_path = $1, draft_image_path = NULL, status = 'published' WHERE id = '20000000-0000-4000-8000-000000000099'`, [racePath]);
await db.exec(`COMMIT;`);
// Now worker-race runs commit_cleanup_deletion_claim -> MUST cancel without tombstoning!
await db.exec(`BEGIN; SET LOCAL ROLE service_role;`);
const raceClaim = await db.query(`SELECT * FROM public.commit_cleanup_deletion_claim($1, 'worker-race', 120)`, [raceJobRes.rows[0].id]);
assert.equal(raceClaim.rows[0].allow_delete, false);
assert.equal(raceClaim.rows[0].outcome, 'cancelled_referenced');
await db.exec(`COMMIT;`);

// Simulate crashed worker-1 by expiring its lease in DB, then let worker-2 reclaim it
await db.query(
  `UPDATE public.portfolio_asset_cleanup_queue SET lease_expires_at = now() - interval '10 seconds' WHERE id = $1`,
  [unpubJob.id]
);
await db.exec(`BEGIN; SET LOCAL ROLE service_role;`);
const reclaimed = await db.query(`SELECT * FROM public.claim_portfolio_cleanup_jobs(25, 120, 'worker-2')`);
const reclaimedJob = reclaimed.rows.find((r) => r.id === unpubJob.id);
assert.ok(reclaimedJob, 'Expired deleting lease must be reclaimed by worker-2');
assert.equal(reclaimedJob.status, 'deleting');
assert.equal(reclaimedJob.worker_id, 'worker-2');

// Fenced stale worker-1 cannot complete job after worker-2 reclaimed it
const staleComplete = await db.query(
  `SELECT public.complete_portfolio_cleanup_job($1, 'worker-1', 'resolved', NULL, 10) AS ok`,
  [unpubJob.id]
);
assert.equal(staleComplete.rows[0].ok, false);
await db.exec(`COMMIT;`);

// Force job to 'failed' (superuser test setup) and verify retry_failed_portfolio_cleanup_jobs preserves tombstone & re-queues as 'deleting'
await db.query(
  `UPDATE public.portfolio_asset_cleanup_queue SET status = 'failed', worker_id = NULL, lease_expires_at = NULL WHERE id = $1`,
  [unpubJob.id]
);

await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
const retriedCount = await db.query(`SELECT public.retry_failed_portfolio_cleanup_jobs() AS cnt`);
assert.equal(retriedCount.rows[0].cnt, 1);

// Verify batch reorder RPC updates display_order and bumps portfolio_sync_events once
const beforeSync = await db.query(`SELECT version FROM public.portfolio_sync_events WHERE section = 'certificates'`);
await db.query(
  `SELECT public.reorder_portfolio_items('certificates', ARRAY[
    '20000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002'
  ]::uuid[])`
);
const afterSync = await db.query(`SELECT version FROM public.portfolio_sync_events WHERE section = 'certificates'`);
assert.equal(Number(afterSync.rows[0].version), Number(beforeSync.rows[0].version) + 1);
await db.exec(`COMMIT;`);

const postRetryJob = await db.query(`SELECT status FROM public.portfolio_asset_cleanup_queue WHERE id = $1`, [unpubJob.id]);
assert.equal(postRetryJob.rows[0].status, 'deleting', 'Failed tombstoned job must retry as deleting, keeping tombstone active');
console.log('✓ Durable tombstones, lease reclaim, worker fencing, failed retry, and batch reorder verified.');

// Verify strict multi-user vault isolation (User A vs User B vs Owner — zero owner bypass) & owner-only Portfolio CMS
const CAT_A_ID = 'aaaa1111-1111-4111-8111-111111111111';
const DOC_A_ID = 'aaaa2222-2222-4222-8222-222222222222';
const DOC_B_ID = 'bbbb2222-2222-4222-8222-222222222222';

// User A creates private custom category, private document, and updates own inactivity timeout
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${USER_A_ID}', true);`);
await db.query(
  `INSERT INTO public.categories (id, user_id, name, slug, is_system) VALUES ($1, $2, 'Alice Receipts', 'alice-receipts', FALSE)`,
  [CAT_A_ID, USER_A_ID]
);
await db.query(
  `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
   VALUES ($1, $2, 'Alice Tax Return', 'tax.pdf', $3, 2048, 'application/pdf', $4, 'Alice Receipts')`,
  [DOC_A_ID, USER_A_ID, `${USER_A_ID}/${DOC_A_ID}/tax.pdf`, CAT_A_ID]
);
await db.query(`UPDATE public.user_profiles SET inactivity_timeout_minutes = 30 WHERE id = $1`, [USER_A_ID]);

// User A CANNOT read/modify portfolio_* CMS tables or call owner CMS RPCs
const userAPortfolio = await db.query(`SELECT * FROM public.portfolio_profile`);
assert.equal(userAPortfolio.rows.length, 0, 'Non-owner must see 0 portfolio_profile rows');
await db.exec(`SAVEPOINT sp_usera_cms_ins`);
await assert.rejects(
  db.query(
    `INSERT INTO public.portfolio_skills (user_id, name, category) VALUES ($1, 'Hack', 'Programming')`,
    [USER_A_ID]
  ),
  /row-level security/
);
await db.exec(`ROLLBACK TO SAVEPOINT sp_usera_cms_ins; RELEASE SAVEPOINT sp_usera_cms_ins;`);
await db.exec(`SAVEPOINT sp_usera_cms_rpc`);
await assert.rejects(
  db.query(`SELECT public.register_portfolio_publish_intent('portfolio-drafts', $1)`, [`${USER_A_ID}/skills/x.png`]),
  /Access Denied: Only the vault owner/
);
await db.exec(`ROLLBACK TO SAVEPOINT sp_usera_cms_rpc; RELEASE SAVEPOINT sp_usera_cms_rpc;`);
await db.exec(`COMMIT;`);

// User B cannot see User A's or Owner's documents/custom categories/profiles,
// CANNOT insert NULL category_id (schema NOT NULL), CAN use is_system = TRUE category,
// and CANNOT assign User A's category_id on INSERT or UPDATE
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${USER_B_ID}', true);`);
assert.equal((await db.query(`SELECT * FROM public.documents`)).rows.length, 0);
assert.equal((await db.query(`SELECT * FROM public.categories WHERE is_system = FALSE`)).rows.length, 0);
assert.deepEqual((await db.query(`SELECT id FROM public.user_profiles`)).rows, [{ id: USER_B_ID }]);
await db.exec(`SAVEPOINT sp_userb_rec`);
await assert.rejects(db.query(`SELECT public.record_document_access($1)`, [DOC_A_ID]), /Access Denied/);
await db.exec(`ROLLBACK TO SAVEPOINT sp_userb_rec; RELEASE SAVEPOINT sp_userb_rec;`);
await db.exec(`SAVEPOINT sp_userb_null_cat`);
await assert.rejects(
  db.query(
    `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
     VALUES ($1, $2, 'Null Cat Doc', 'null.pdf', $3, 512, 'application/pdf', NULL, 'Uncategorized')`,
    [DOC_B_ID, USER_B_ID, `${USER_B_ID}/${DOC_B_ID}/null.pdf`]
  ),
  /row-level security|null value in column "category_id" violates not-null constraint/
);
await db.exec(`ROLLBACK TO SAVEPOINT sp_userb_null_cat; RELEASE SAVEPOINT sp_userb_null_cat;`);
await db.exec(`SAVEPOINT sp_userb_cat`);
await assert.rejects(
  db.query(
    `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
     VALUES ($1, $2, 'Bad Cat Doc', 'x.pdf', $3, 512, 'application/pdf', $4, 'Alice Receipts')`,
    [DOC_B_ID, USER_B_ID, `${USER_B_ID}/${DOC_B_ID}/x.pdf`, CAT_A_ID]
  ),
  /row-level security/
);
await db.exec(`ROLLBACK TO SAVEPOINT sp_userb_cat; RELEASE SAVEPOINT sp_userb_cat;`);
// Succeeds with shared system category, then rejects UPDATE attempting to assign User A's custom category
await db.query(
  `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
   VALUES ($1, $2, 'Bob Other Doc', 'bob.pdf', $3, 512, 'application/pdf', '00000000-0000-0000-0000-000000000005', 'Other Documents')`,
  [DOC_B_ID, USER_B_ID, `${USER_B_ID}/${DOC_B_ID}/bob.pdf`]
);
await db.exec(`SAVEPOINT sp_userb_cat_upd`);
await assert.rejects(
  db.query(`UPDATE public.documents SET category_id = $1 WHERE id = $2`, [CAT_A_ID, DOC_B_ID]),
  /row-level security/
);
await db.exec(`ROLLBACK TO SAVEPOINT sp_userb_cat_upd; RELEASE SAVEPOINT sp_userb_cat_upd;`);
await db.exec(`COMMIT;`);

// Table-level NOT NULL schema check on documents.category_id even bypassing RLS
await assert.rejects(
  db.query(
    `INSERT INTO public.documents (id, user_id, title, original_filename, file_path, file_size, file_type, category_id, category_name)
     VALUES ($1, $2, 'Null Cat Bypass', 'null.pdf', $3, 512, 'application/pdf', NULL, 'Uncategorized')`,
    ['cccc3333-3333-4333-8333-333333333333', USER_B_ID, `${USER_B_ID}/cccc3333-3333-4333-8333-333333333333/null.pdf`]
  ),
  /null value in column "category_id" of relation "documents" violates not-null constraint/
);

// Verify pg_policies on public.documents: exactly the 4 hardened policies exist (zero legacy permissive policies)
const docPolicies = await db.query(
  `SELECT policyname, cmd, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename = 'documents' ORDER BY policyname`
);
assert.deepEqual(
  docPolicies.rows.map((r) => ({ policyname: r.policyname, cmd: r.cmd })),
  [
    { policyname: 'Owner can delete own documents', cmd: 'DELETE' },
    { policyname: 'Owner can insert own documents', cmd: 'INSERT' },
    { policyname: 'Owner can update own documents', cmd: 'UPDATE' },
    { policyname: 'Owner can view own documents', cmd: 'SELECT' },
  ]
);
const insPolicy = docPolicies.rows.find((r) => r.policyname === 'Owner can insert own documents');
const updPolicy = docPolicies.rows.find((r) => r.policyname === 'Owner can update own documents');
assert.ok(insPolicy.with_check.includes('categories') && insPolicy.with_check.includes('is_system'));
assert.ok(updPolicy.with_check.includes('categories') && updPolicy.with_check.includes('is_system'));

// Verify owner profile cannot be deleted even directly (while non-owner rows ARE deletable)
await assert.rejects(
  db.query(`DELETE FROM public.user_profiles WHERE id = $1`, [OWNER_ID]),
  /designated vault owner profile cannot be deleted/
);
const TEMP_USER_ID = '44444444-4444-4444-8444-444444444444';
await db.query(
  `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
   VALUES ($1, 'temp@example.com', now(), '{"full_name":"Temp User"}'::jsonb)`,
  [TEMP_USER_ID]
);
const tempCheck = await db.query(`SELECT is_owner FROM public.user_profiles WHERE id = $1`, [TEMP_USER_ID]);
assert.equal(tempCheck.rows[0]?.is_owner, false);
await db.query(`DELETE FROM auth.users WHERE id = $1`, [TEMP_USER_ID]);
const tempGone = await db.query(`SELECT count(*)::int AS cnt FROM public.user_profiles WHERE id = $1`, [TEMP_USER_ID]);
assert.equal(tempGone.rows[0].cnt, 0, 'Non-owner user deletion must succeed cleanly');

// Owner has ZERO bypass to read/update/delete User A's documents, categories, or profile (sees ONLY own DOC_ID)
await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${OWNER_ID}', true);`);
const ownerDocs = await db.query(`SELECT id FROM public.documents ORDER BY id`);
assert.deepEqual(ownerDocs.rows, [{ id: OWNER_DOC_ID }]);
assert.equal((await db.query(`SELECT * FROM public.categories WHERE id = $1`, [CAT_A_ID])).rows.length, 0);
assert.deepEqual((await db.query(`SELECT id, inactivity_timeout_minutes FROM public.user_profiles`)).rows, [
  { id: OWNER_ID, inactivity_timeout_minutes: 15 },
]);
assert.equal((await db.query(`UPDATE public.documents SET title = 'Tampered' WHERE id = $1 RETURNING id`, [DOC_A_ID])).rows.length, 0);
assert.equal((await db.query(`DELETE FROM public.documents WHERE id = $1 RETURNING id`, [DOC_A_ID])).rows.length, 0);
await db.exec(`SAVEPOINT sp_owner_rec_a`);
await assert.rejects(db.query(`SELECT public.record_document_access($1)`, [DOC_A_ID]), /Access Denied/);
await db.exec(`ROLLBACK TO SAVEPOINT sp_owner_rec_a; RELEASE SAVEPOINT sp_owner_rec_a;`);
await db.exec(`COMMIT;`);
console.log('✓ Strict per-user Hub isolation (zero owner bypass, blocked cross-user category assignment) & owner-only CMS verified.');

// Verify Rollback executes cleanly and leaves existing owner, multi-user profiles & vault data intact
const rollbackSql = fs.readFileSync(path.resolve('supabase/migrations/rollback_portfolio_cms.sql'), 'utf8');
await db.exec(rollbackSql);
const vaultCheck = await db.query(`
  SELECT
    (SELECT count(*)::int FROM public.categories WHERE is_system = TRUE) AS sys_cats,
    (SELECT count(*)::int FROM public.categories WHERE is_system = FALSE) AS custom_cats,
    (SELECT count(*)::int FROM public.user_profiles) AS users,
    (SELECT count(*)::int FROM public.user_profiles WHERE is_owner = TRUE) AS owners,
    (SELECT count(*)::int FROM public.documents) AS docs
`);
assert.deepEqual(vaultCheck.rows[0], { sys_cats: 5, custom_cats: 1, users: 3, owners: 1, docs: 3 });
await assert.rejects(db.query(`SELECT * FROM public.portfolio_asset_tombstones`), /does not exist/);
console.log('✓ rollback_portfolio_cms.sql executed cleanly and preserved existing vault.');

await db.close();
console.log('--- ALL REAL POSTGRESQL RUNTIME TESTS PASSED ---');
