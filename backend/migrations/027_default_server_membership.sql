UPDATE servers
SET visibility = 'invite'
WHERE id = 'default';

INSERT INTO server_members (server_id, user_email, role, tier, secondary_tiers, joined_at)
SELECT
  'default',
  LOWER(email),
  CASE WHEN tier IN ('master', 'admin') THEN 'owner' ELSE 'member' END,
  tier,
  secondary_tiers,
  created_at
FROM local_accounts
WHERE tier = 'master'
   OR (
     LOWER(email) NOT IN (
       SELECT LOWER(email) FROM server_email_invites WHERE server_id <> 'default'
     )
     AND LOWER(email) NOT IN (
       SELECT LOWER(user_email) FROM server_members WHERE server_id <> 'default'
     )
   )
ON CONFLICT (server_id, user_email) DO NOTHING;
