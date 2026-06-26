-- ============================================================
-- SUPABASE REALTIME FIX FOR PINA APP
-- Run this in Supabase SQL Editor to fix RLS for custom auth
-- ============================================================

-- 1. Check current publication status
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime';

-- 2. Ensure realtime publication exists and includes notifications table
-- (Skip if already done, this is idempotent)
BEGIN;
  -- Only create if not exists
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
      CREATE PUBLICATION supabase_realtime;
    END IF;
  END
  $$;
COMMIT;

-- Add notifications table to publication (idempotent)
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;

-- 3. Enable RLS on notifications table (if not already enabled)
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- 4. Drop ALL existing policies on notifications to start fresh
DROP POLICY IF EXISTS "Users see own notifications" ON notifications;
DROP POLICY IF EXISTS "Allow all select for realtime" ON notifications;
DROP POLICY IF EXISTS "Allow all insert" ON notifications;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON notifications;
DROP POLICY IF EXISTS "Enable read access for all users" ON notifications;

-- 5. CREATE NEW POLICIES FOR CUSTOM AUTH (MongoDB/JWT) + FLUTTER ANON KEY

-- INSERT: Allow anyone with anon key to insert (backend uses service role anyway)
-- This allows the Node.js backend (with service role) to insert freely
CREATE POLICY "Allow insert from service role" ON notifications
  FOR INSERT WITH CHECK (true);

-- SELECT: OPEN POLICY - required because Flutter app uses custom auth (not Supabase Auth)
-- The Flutter client connects with anon key but has NO Supabase Auth session
-- Without this, Realtime cannot read rows to emit them
-- ⚠️ SECURITY NOTE: This means ANY client with anon key can READ all notifications
-- For production, consider one of the alternatives below
CREATE POLICY "Allow select for realtime delivery" ON notifications
  FOR SELECT USING (true);

-- UPDATE: Only allow marking as read (open policy for simplicity)
CREATE POLICY "Allow update for read status" ON notifications
  FOR UPDATE USING (true) WITH CHECK (true);

-- DELETE: Allow deletion (optional, restrict if needed)
CREATE POLICY "Allow delete for cleanup" ON notifications
  FOR DELETE USING (true);

-- ============================================================
-- ALTERNATIVE PRODUCTION-SAFE POLICIES (uncomment if using Supabase Auth)
-- ============================================================
/*
-- Use this ONLY if you migrate to Supabase Auth and user_id stores UUID
DROP POLICY IF EXISTS "Allow select for realtime delivery" ON notifications;
DROP POLICY IF EXISTS "Allow insert from service role" ON notifications;

CREATE POLICY "Users see own notifications" ON notifications
  FOR ALL USING (auth.uid()::text = user_id);
*/

-- ============================================================
-- VERIFY SETUP
-- ============================================================

-- Check policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
FROM pg_policies
WHERE tablename = 'notifications';

-- Test: Insert a dummy notification (will succeed if policies work)
-- INSERT INTO notifications (user_id, type, title, message)
-- VALUES ('test@example.com', 'test', 'Test', 'If you see this, insert works');

-- ============================================================
-- TROUBLESHOOTING CHECKLIST
-- ============================================================
--
-- 1. If Realtime still doesn't trigger, check Supabase Dashboard:
--    Database → Replication → Realtime tab → Ensure "notifications" has insert checked
--
-- 2. Check that SUPABASE_SERVICE_ROLE_KEY is set in backend .env
--    (NOT the anon key - service role key starts with "eyJ..." and is in Project Settings → API)
--
-- 3. In Flutter logs, look for:
--    "📡 Realtime subscription status: RealtimeSubscribeStatus.subscribed"
--    If you see "channelError", the WebSocket connection is failing - check network/RLS
--
-- 4. Test manually:
--    Run this INSERT while Flutter app is open:
--    INSERT INTO notifications (user_id, type, title, message, is_read)
--    VALUES ('actual-user-email@example.com', 'test', 'Hello', 'World', false);
--
-- 5. Common mistakes:
--    - user_id in INSERT doesn't match Flutter filter value (email case sensitivity!)
--    - Channel name conflicts between users (should be unique per user)
--    - Missing .subscribe() or not awaiting subscription
--    - Widget disposed before callback fires (check mounted)
--
-- ============================================================

