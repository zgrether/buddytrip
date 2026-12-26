-- P1-27: a settings field holds no id. A person, team or group id written inside one has no foreign key, so
-- removing, merging or moving them would leave it pointing at nothing, unseen. An id belongs in a column.
--
-- What is refused: a UUID, or v1's placeholder form ("ghost-..."), as a key or a value, at any depth.
-- The fields: games.config, games.modifiers, games.bracket_config and competition_stages.config. None of them
-- holds a course or tee id: a game's course is games.course_id and games.back_course_id.
-- src/__tests__/db/settingsIds.guard.test.ts lists every JSON column, so a new one has to be decided there.

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_config_no_ids;
ALTER TABLE public.games ADD CONSTRAINT games_config_no_ids
  CHECK (config::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ghost-');

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_modifiers_no_ids;
ALTER TABLE public.games ADD CONSTRAINT games_modifiers_no_ids
  CHECK (modifiers::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ghost-');

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_bracket_config_no_ids;
ALTER TABLE public.games ADD CONSTRAINT games_bracket_config_no_ids
  CHECK (bracket_config::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ghost-');

ALTER TABLE public.competition_stages DROP CONSTRAINT IF EXISTS competition_stages_config_no_ids;
ALTER TABLE public.competition_stages ADD CONSTRAINT competition_stages_config_no_ids
  CHECK (config::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ghost-');
