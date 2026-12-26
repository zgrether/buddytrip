-- P1-27: which of v1's JSON fields hold ids, so the Phase 7 move knows what to re-map.
-- Read-only: one SELECT. Run it in the SQL editor of v1's Supabase project (BuddyTrip), not PMDF.
-- It prints column names, field paths and counts. It never prints a value, a name or an id.
--   path  [] is a list item; <id> is a key that is itself an id; <key> is any other key that isn't a plain word.
--   kind  what the id belongs to; "uuid, no match" matches nothing below (deleted, or a list this doesn't read).
-- A row starting "NOT SCANNED" means v1 has a JSON column this file doesn't list: add it and run again.
WITH RECURSIVE
src(tbl, col, row_id, doc) AS (
  SELECT 'courses', 'par', id::text, par FROM courses
  UNION ALL SELECT 'courses', 'handicap_index', id::text, handicap_index FROM courses
  UNION ALL SELECT 'courses', 'tee_sets', id::text, tee_sets FROM courses
  UNION ALL SELECT 'game_matches', 'side_a', id::text, side_a FROM game_matches
  UNION ALL SELECT 'game_matches', 'side_b', id::text, side_b FROM game_matches
  UNION ALL SELECT 'game_recredits', 'before', id::text, before FROM game_recredits
  UNION ALL SELECT 'game_recredits', 'after', id::text, after FROM game_recredits
  UNION ALL SELECT 'game_type_templates', 'config', id::text, config FROM game_type_templates
  UNION ALL SELECT 'game_type_templates', 'config_schema', id::text, config_schema FROM game_type_templates
  UNION ALL SELECT 'game_type_templates', 'scorecard_schema', id::text, scorecard_schema FROM game_type_templates
  UNION ALL SELECT 'games', 'config', id::text, config FROM games
  UNION ALL SELECT 'games', 'modifiers', id::text, modifiers FROM games
  UNION ALL SELECT 'games', 'bracket_config', id::text, bracket_config FROM games
  UNION ALL SELECT 'games', 'points_distribution', id::text, points_distribution FROM games
  UNION ALL SELECT 'games', 'scorecard_schema', id::text, scorecard_schema FROM games
  UNION ALL SELECT 'games', 'credited_roster', id::text, credited_roster FROM games
  UNION ALL SELECT 'ideas', 'proposed_dates', id::text, proposed_dates FROM ideas
  UNION ALL SELECT 'logistics_items', 'image_urls', id::text, image_urls FROM logistics_items
  UNION ALL SELECT 'news_posts', 'blocks', id::text, blocks FROM news_posts
  UNION ALL SELECT 'schedule_items', 'tee_times', id::text, tee_times FROM schedule_items
  UNION ALL SELECT 'score_entries', 'annotations', id::text, annotations FROM score_entries
  UNION ALL SELECT 'users', 'notification_prefs', id::text, notification_prefs FROM users
),
walk(tbl, col, row_id, path, node) AS (
  SELECT tbl, col, row_id, '', doc FROM src WHERE doc IS NOT NULL
  UNION ALL
  SELECT w.tbl, w.col, w.row_id, w.path || c.step, c.node
    FROM walk w
   CROSS JOIN LATERAL (
     SELECT '.' || CASE
              WHEN e.key ~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|^ghost-' THEN '<id>'
              WHEN e.key ~ '^[A-Za-z_][A-Za-z_]{0,39}$' THEN e.key
              ELSE '<key>'
            END AS step, e.value AS node
       FROM jsonb_each(CASE jsonb_typeof(w.node) WHEN 'object' THEN w.node ELSE '{}' END) e
     UNION ALL
     SELECT '[]', a.value FROM jsonb_array_elements(CASE jsonb_typeof(w.node) WHEN 'array' THEN w.node ELSE '[]' END) a
   ) c
),
-- every string, and every key, with the path it was found at
words(tbl, col, row_id, path, word) AS (
  SELECT tbl, col, row_id, path, node #>> '{}' FROM walk WHERE jsonb_typeof(node) = 'string'
  UNION ALL
  SELECT w.tbl, w.col, w.row_id,
         w.path || CASE WHEN k ~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|^ghost-' THEN '.<id> (the key)' ELSE '.<key> (the key)' END,
         k
    FROM walk w
   CROSS JOIN LATERAL jsonb_object_keys(CASE jsonb_typeof(w.node) WHEN 'object' THEN w.node ELSE '{}' END) k
),
known(id, kind) AS (
  SELECT id::text, 'person' FROM users
  UNION ALL SELECT id::text, 'trip' FROM trips
  UNION ALL SELECT id::text, 'competition' FROM competitions
  UNION ALL SELECT id::text, 'team' FROM teams
  UNION ALL SELECT id::text, 'play group' FROM play_groups
  UNION ALL SELECT id::text, 'game' FROM games
  UNION ALL SELECT id::text, 'course' FROM courses
  UNION ALL SELECT id::text, 'trip member' FROM trip_members
),
found AS (
  SELECT w.tbl, w.col, w.path, w.row_id,
         CASE
           WHEN w.word LIKE 'ghost-%' THEN 'placeholder person'
           ELSE coalesce(k.kind, 'uuid, no match')
         END AS kind
    FROM words w
    LEFT JOIN known k ON k.id = w.word
   WHERE k.id IS NOT NULL
      OR w.word ~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ghost-'
)
SELECT tbl || '.' || col AS "column", path, kind, count(DISTINCT row_id) AS rows, count(*) AS times
  FROM found
 GROUP BY tbl, col, path, kind
UNION ALL
SELECT 'NOT SCANNED ' || c.table_name || '.' || c.column_name, '', '', 0, 0
  FROM information_schema.columns c
 WHERE c.table_schema = 'public' AND c.data_type = 'jsonb'
   AND (c.table_name::text, c.column_name::text) NOT IN (
     VALUES ('courses', 'par'), ('courses', 'handicap_index'), ('courses', 'tee_sets'), ('game_matches', 'side_a'),
     ('game_matches', 'side_b'), ('game_recredits', 'before'), ('game_recredits', 'after'), ('game_type_templates', 'config'),
     ('game_type_templates', 'config_schema'), ('game_type_templates', 'scorecard_schema'), ('games', 'config'), ('games', 'modifiers'),
     ('games', 'bracket_config'), ('games', 'points_distribution'), ('games', 'scorecard_schema'), ('games', 'credited_roster'),
     ('ideas', 'proposed_dates'), ('logistics_items', 'image_urls'), ('news_posts', 'blocks'), ('schedule_items', 'tee_times'),
     ('score_entries', 'annotations'), ('users', 'notification_prefs'))
 ORDER BY 1, 2, 3;
