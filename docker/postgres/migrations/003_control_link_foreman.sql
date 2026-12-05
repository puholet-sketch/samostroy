-- Прораб, закреплённый за control link (ACL ссылки отчёта).
ALTER TABLE control_links
  ADD COLUMN IF NOT EXISTS foreman_user_id TEXT NOT NULL DEFAULT '';
