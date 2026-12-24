-- The baseline (P1-08): the whole schema on an empty database.
--
-- Designed in docs/specs/CREWS_FOUNDATION.md; the design's own copy, block by block, is
-- CREWS_FOUNDATION_SCHEMA.md ("B1" to "B14" below are its blocks). THIS file is the schema now: later changes
-- are new migrations, and the design copy is not kept in step. v1's 228 migrations are in _archive/v1, for
-- reading only.
--
-- Every stored-name CHECK is held equal to src/lib/storedNames.ts by a test. The rules it enforces are tested
-- in src/__tests__/db, each with a mutation that must turn its test red.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
-- A new function is executable by nobody until a GRANT names who. Two defaults stand in the way, and both go:
-- PostgreSQL's own (EXECUTE to PUBLIC, which only the form without IN SCHEMA can take away), and Supabase's
-- (EXECUTE on every new public function to anon, authenticated and service_role; v1's migration 066 met it).
-- These defaults are a first line only. B14 ends by revoking EXECUTE on every function in both schemas and
-- granting back by name, so the result does not depend on a default or on the order of this file.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated, service_role;
-- Tables and sequences too. PMDF gives each new table TRUNCATE, REFERENCES, TRIGGER and MAINTAIN to anon,
-- authenticated and service_role, and row level security does not stop a TRUNCATE. A table's grants are what
-- its own migration says, and nothing else.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;

-- ── Signals: how one of our own functions tells a trigger "this statement is mine" ──
-- Three triggers let through, for one statement, something they otherwise refuse: a competition's delete
-- moving its games out (and turning its names into the games' own), a detach taking games off the trip, and
-- the database (or the re-credit function) setting a result's credited team. The signal is a ROW in this
-- table, keyed by the transaction. Drafts 4 to 8 used a transaction setting (set_config); two things were
-- wrong with that. A setting never set on a connection reads NULL, and one comparison written without that
-- in mind switched a check off on every fresh connection (the review of draft 8). And every login may
-- execute pg_catalog.set_config: only PostgREST not exposing it stood between a client and the signal.
-- No client can read or write this table, a missing signal is simply no row, and a row can't outlive its
-- transaction's meaning because a transaction id never comes round again.
CREATE TABLE private.signals (
  txid      bigint NOT NULL,
  kind      text   NOT NULL CHECK (kind IN ('deleting_competition', 'detaching_competition', 'crediting_game')),
  object_id uuid   NOT NULL,
  PRIMARY KEY (txid, kind, object_id)
);
ALTER TABLE private.signals ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to any client role
REVOKE ALL ON TABLE private.signals FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.signal_on(p_kind text, p_object_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO private.signals (txid, kind, object_id) VALUES (txid_current(), p_kind, p_object_id)
  ON CONFLICT DO NOTHING;
$$;
CREATE FUNCTION private.signal_off(p_kind text, p_object_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM private.signals WHERE txid = txid_current() AND kind = p_kind AND object_id = p_object_id;
$$;
CREATE FUNCTION private.signaled(p_kind text, p_object_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_object_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.signals WHERE txid = txid_current() AND kind = p_kind AND object_id = p_object_id);
$$;
-- One row per login. Readable by people who share a crew with it: a name and a face, nothing else.
CREATE TABLE public.accounts (
  id           uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  avatar_mark  text CHECK (avatar_mark IN (
                'alien', 'anchor', 'axe', 'ball-american-football', 'ball-baseball',
                'ball-basketball', 'ball-bowling', 'ball-football', 'ball-tennis',
                'ball-volleyball', 'barbell', 'beer', 'bike', 'bolt', 'brain', 'burger', 'cake',
                'campfire', 'candy', 'chef-hat', 'chess-king', 'chess-knight', 'chess-queen',
                'cloud', 'cloud-fog', 'cloud-rain', 'cloud-storm', 'comet', 'compass', 'confetti',
                'crown', 'diamond', 'droplet', 'dumbbell', 'egg', 'eye-off', 'feather', 'fish',
                'flag-2', 'flame', 'flower', 'ghost', 'glass-cocktail', 'hand-two-fingers',
                'horse-toy', 'ice-cream', 'karate', 'leaf', 'leaf-maple', 'mask', 'medal',
                'mood-crazy-happy', 'mood-happy', 'mood-kid', 'mood-sad', 'mood-smile',
                'mood-surprised', 'mood-tongue', 'mood-wink', 'moon', 'mountain', 'moustache',
                'mushroom', 'pizza', 'plant', 'rainbow', 'robot', 'robot-face', 'rocket', 'run',
                'sailboat', 'shield', 'skull', 'snowflake', 'star', 'stars', 'sun', 'sunglasses',
                'sunrise', 'sunset', 'sword', 'swords', 'target', 'thumb-down', 'thumb-up',
                'toilet-paper', 'tornado', 'tree', 'trees', 'trophy', 'volcano', 'wave-sine', 'wind')),
  avatar_url   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.accounts TO authenticated;
GRANT UPDATE (display_name, avatar_mark, avatar_url) ON TABLE public.accounts TO authenticated;
GRANT ALL ON TABLE public.accounts TO service_role;

-- Private to its owner.
CREATE TABLE public.account_settings (
  account_id         uuid PRIMARY KEY REFERENCES public.accounts (id) ON DELETE CASCADE,
  notification_prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE (notification_prefs) ON TABLE public.account_settings TO authenticated;
GRANT ALL ON TABLE public.account_settings TO service_role;

-- The app-admin flag (X9) is a row, so no account can write its own. Set by hand for one account.
CREATE TABLE public.app_admins (
  account_id uuid PRIMARY KEY REFERENCES public.accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.app_admins TO authenticated;
GRANT ALL ON TABLE public.app_admins TO service_role;
CREATE TABLE public.crews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (btrim(name) <> ''),
  color       text NOT NULL DEFAULT 'default'
              CHECK (color IN ('red','orange','ochre','lime','green','blue','purple','pink','default')),
  mark        text NOT NULL DEFAULT 'pmdf'
              CHECK (mark IN ('pmdf',
                'cards','spade','heart','diamond','dice-5','golf','flag-2','ball-bowling','chess-knight','puzzle','bike','barbell',
                'trophy','crown','star','bolt','flame','sparkles',
                'home','beer','glass-full','mug','pizza','bowl','campfire','confetti','microphone','caravan','car','paw',
                'mountain','sun','moon','leaf','flower','clover','cactus','butterfly','umbrella','christmas-tree','compass','map-pin')),
  join_policy text NOT NULL DEFAULT 'invite_only' CHECK (join_policy IN ('invite_only','open')),  -- D14: stored, not shown
  archived_at timestamptz,
  deleted_at  timestamptz,                         -- soft delete; purged 30 days later (D16, D27 (7))
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crews ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.crews TO authenticated;
GRANT UPDATE (name, color, mark, archived_at, deleted_at) ON TABLE public.crews TO authenticated;
GRANT ALL ON TABLE public.crews TO service_role;

-- One row per person per crew, and a person in a crew has an email (D46): a member (signed up), or an
-- invited person ('pending': a name and an email in person_contacts, not signed up). There is no name-only
-- person. 'former' is someone who left, was removed or deleted their login: kept by name on their old
-- results, with no login and no email. It is history, never something anyone creates.
CREATE TABLE public.people (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id      uuid NOT NULL REFERENCES public.crews (id) ON DELETE CASCADE,       -- D22
  account_id   uuid REFERENCES public.accounts (id) ON DELETE SET NULL,            -- D20 corrected
  name         text NOT NULL CHECK (btrim(name) <> ''),                            -- the name in this crew
  state        text NOT NULL CHECK (state IN ('member','pending','suggested','former')),
  role         text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  suggested_by uuid REFERENCES public.people (id) ON DELETE SET NULL,
  invited_at   timestamptz,          -- null: "pending invite"; set: "invited Dec 17" (D37)
  invite_count integer NOT NULL DEFAULT 0,
  left_at      timestamptz,          -- left or was removed; kept for the crew's history (D16)
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, crew_id),
  CONSTRAINT people_member_has_account   CHECK (state <> 'member' OR account_id IS NOT NULL),
  CONSTRAINT people_invited_no_account   CHECK (state NOT IN ('pending','former') OR account_id IS NULL),
  CONSTRAINT people_admin_is_member      CHECK (role <> 'admin' OR state = 'member'),
  CONSTRAINT people_former_iff_left      CHECK ((left_at IS NOT NULL) = (state = 'former'))
);
CREATE UNIQUE INDEX people_one_per_account ON public.people (crew_id, account_id) WHERE account_id IS NOT NULL;
CREATE INDEX people_by_account ON public.people (account_id) WHERE account_id IS NOT NULL;
CREATE INDEX people_by_crew ON public.people (crew_id, state, name, id);     -- the paged Members list
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.people TO authenticated;
-- No client INSERT: a person arrives through add_person, suggest_person, create_crew or the crew link (B14),
-- each of which writes the email or the login with the row.
GRANT UPDATE (name, role) ON TABLE public.people TO authenticated;
GRANT ALL ON TABLE public.people TO service_role;

-- An invited person's email (and a Suggested one's, until an admin decides). Admins of the crew only; no other
-- member can select it (D16). An admin can correct it before the person joins (D46 (6)); nobody deletes it
-- on its own, because an invited person without an email is not a person (keep_email, B12).
CREATE TABLE public.person_contacts (
  person_id  uuid PRIMARY KEY,
  crew_id    uuid NOT NULL,
  email      text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  is_suggestion boolean NOT NULL DEFAULT false,     -- a member's suggestion, until an admin approves it
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (person_id, crew_id) REFERENCES public.people (id, crew_id) ON DELETE CASCADE
);
-- One invited person per address in a crew. A SUGGESTION is outside this rule on purpose: if suggesting an
-- address that is already here were refused, any member could test whether an address belongs to someone
-- (D16: members never see emails). The duplicate is found when an admin approves, and the admin is told.
CREATE UNIQUE INDEX person_contacts_one_per_email ON public.person_contacts (crew_id, email) WHERE NOT is_suggestion;
ALTER TABLE public.person_contacts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE (email) ON TABLE public.person_contacts TO authenticated;
GRANT ALL ON TABLE public.person_contacts TO service_role;
CREATE TABLE public.trips (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id      uuid NOT NULL REFERENCES public.crews (id) ON DELETE CASCADE,   -- D4
  name         text NOT NULL CHECK (btrim(name) <> ''),
  destination  text,
  start_date   date,
  end_date     date,
  entry_policy text NOT NULL DEFAULT 'locked' CHECK (entry_policy IN ('locked','open')),  -- D28 (6)
  created_by   uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, crew_id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX trips_by_crew ON public.trips (crew_id, start_date DESC, id);
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.trips TO authenticated;        -- made and deleted by functions (B14)
GRANT UPDATE (name, destination, start_date, end_date, entry_policy) ON TABLE public.trips TO authenticated;
GRANT ALL ON TABLE public.trips TO service_role;

-- crew_id repeats here so two composite keys can hold "everyone on a trip is a person of its crew".
CREATE TABLE public.trip_people (
  trip_id    uuid NOT NULL,
  person_id  uuid NOT NULL,
  crew_id    uuid NOT NULL,
  invited_at timestamptz,      -- null: a draft, who can't see the trip yet (D27 (5))
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, person_id),
  FOREIGN KEY (trip_id, crew_id)   REFERENCES public.trips  (id, crew_id) ON DELETE CASCADE,
  FOREIGN KEY (person_id, crew_id) REFERENCES public.people (id, crew_id) ON DELETE CASCADE
);
CREATE INDEX trip_people_by_person ON public.trip_people (person_id);
ALTER TABLE public.trip_people ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (invited_at), DELETE ON TABLE public.trip_people TO authenticated;
GRANT ALL ON TABLE public.trip_people TO service_role;

-- An organizer is someone on the trip: the key makes the row go when they come off it (#30).
CREATE TABLE public.trip_organizers (
  trip_id    uuid NOT NULL,
  person_id  uuid NOT NULL,
  granted_by uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, person_id),
  FOREIGN KEY (trip_id, person_id) REFERENCES public.trip_people (trip_id, person_id) ON DELETE CASCADE
);
CREATE INDEX trip_organizers_by_person ON public.trip_organizers (person_id);
ALTER TABLE public.trip_organizers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.trip_organizers TO authenticated;
GRANT ALL ON TABLE public.trip_organizers TO service_role;
CREATE TABLE public.competitions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id       uuid NOT NULL REFERENCES public.crews (id) ON DELETE CASCADE,   -- D29 (1)
  trip_id       uuid,                                                           -- D41: the one nullable link
  name          text NOT NULL CHECK (btrim(name) <> ''),
  short_name    text,
  tagline       text,
  kind          text NOT NULL CHECK (kind IN ('cup','series','bracket')),       -- bracket: in the set, not offered
  status        text NOT NULL DEFAULT 'upcoming'
                CHECK (status IN ('upcoming','active','completed','canceled')), -- D10
  opened_at     timestamptz,        -- null: In planning (D36 (2))
  starts_on     date,
  ends_on       date,
  entry_policy  text NOT NULL DEFAULT 'locked' CHECK (entry_policy IN ('locked','open')),
  starting_point text CHECK (starting_point IS NULL
                OR starting_point IN ('team_cup_weekend','golf_week','bar_night_bracket')),
  tiebreak_order text[],
  defending_team_id         uuid,   -- FKs added after teams
  clinch_notified_team_id   uuid,
  clinch_notified_person_id uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_by    uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, crew_id),
  FOREIGN KEY (trip_id, crew_id) REFERENCES public.trips (id, crew_id) ON DELETE CASCADE,
  CONSTRAINT competitions_clinch_notified_one_unit
    CHECK (num_nonnulls(clinch_notified_team_id, clinch_notified_person_id) <= 1),
  CONSTRAINT competitions_no_series_on_trip CHECK (trip_id IS NULL OR kind <> 'series')   -- D34 (4), D35 (8)
);
CREATE UNIQUE INDEX competitions_one_per_trip ON public.competitions (trip_id) WHERE trip_id IS NOT NULL;
CREATE INDEX competitions_by_crew ON public.competitions (crew_id, status, starts_on DESC, id);
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.competitions TO authenticated;      -- made and deleted by functions (B14)
GRANT UPDATE (trip_id, name, short_name, tagline, status, opened_at, starts_on, ends_on, entry_policy,
              tiebreak_order, defending_team_id) ON TABLE public.competitions TO authenticated;
GRANT ALL ON TABLE public.competitions TO service_role;

-- Ordered stages from day one (D25). Launch writes one; nothing here stops a second.
CREATE TABLE public.competition_stages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,
  position       integer NOT NULL DEFAULT 1 CHECK (position >= 1),
  kind           text NOT NULL CHECK (kind IN ('head_to_head','standings','bracket','series')),
  config         jsonb NOT NULL DEFAULT '{}'::jsonb,     -- no person, team or group ids (P1-27)
  standings_computed_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, competition_id),
  UNIQUE (competition_id, position) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE public.competition_stages ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (position, kind, config), DELETE ON TABLE public.competition_stages TO authenticated;
GRANT ALL ON TABLE public.competition_stages TO service_role;

-- Who's in (D36) is these two tables: crew people, and names (D46 (4)).
-- People: for a competition outside a trip. A trip's competition takes the trip's people.
CREATE TABLE public.competition_people (
  competition_id uuid NOT NULL,
  person_id      uuid NOT NULL,
  crew_id        uuid NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (competition_id, person_id),
  FOREIGN KEY (competition_id, crew_id) REFERENCES public.competitions (id, crew_id) ON DELETE CASCADE,
  FOREIGN KEY (person_id, crew_id)      REFERENCES public.people (id, crew_id) ON DELETE CASCADE
);
CREATE INDEX competition_people_by_person ON public.competition_people (person_id);
ALTER TABLE public.competition_people ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.competition_people TO authenticated;
GRANT ALL ON TABLE public.competition_people TO service_role;

-- A name in one competition: someone with no email who plays in it ("Guy in Green Shirt", someone's
-- 12-year-old). It is not a person: no login, no crew, no trip, nothing outside this competition. Only the
-- competition's organizers add one, at any time, play included; once here, any game organizer can seat it in
-- any of this competition's games, and it can go on a team. A trip's competition has them too.
--   Renamed: by the organizers (the name is unique in the competition, whatever the case).
--   Removed: by the organizers, while it has no seat in any game; its team row goes with it.
CREATE TABLE public.competition_names (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (btrim(name) <> ''),
  created_by     uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, competition_id)
);
CREATE UNIQUE INDEX competition_names_unique ON public.competition_names (competition_id, lower(btrim(name)));
ALTER TABLE public.competition_names ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT (id, competition_id, name), UPDATE (name), DELETE ON TABLE public.competition_names TO authenticated;
GRANT ALL ON TABLE public.competition_names TO service_role;

CREATE TABLE public.competition_organizers (
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,
  person_id      uuid NOT NULL REFERENCES public.people (id) ON DELETE CASCADE,
  granted_by     uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (competition_id, person_id)
);
CREATE INDEX competition_organizers_by_person ON public.competition_organizers (person_id);
ALTER TABLE public.competition_organizers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.competition_organizers TO authenticated;
GRANT ALL ON TABLE public.competition_organizers TO service_role;

CREATE TABLE public.teams (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,   -- D23
  name           text NOT NULL CHECK (btrim(name) <> ''),
  short_name     text NOT NULL CHECK (char_length(short_name) BETWEEN 1 AND 4),
  color          text NOT NULL CHECK (color IN ('red','orange','yellow','lime','green','blue','purple','pink')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, competition_id),
  UNIQUE (competition_id, color)
);
CREATE UNIQUE INDEX teams_name_unique ON public.teams (competition_id, lower(btrim(name)));
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (name, short_name, color), DELETE ON TABLE public.teams TO authenticated;
GRANT ALL ON TABLE public.teams TO service_role;

ALTER TABLE public.competitions
  ADD FOREIGN KEY (defending_team_id)       REFERENCES public.teams (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (clinch_notified_team_id) REFERENCES public.teams (id) ON DELETE SET NULL;

-- A team is picked from Who's in: a person, or a name.
CREATE TABLE public.team_members (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid NOT NULL,
  person_id           uuid REFERENCES public.people (id) ON DELETE CASCADE,
  competition_name_id uuid,
  team_id             uuid NOT NULL,
  is_captain          boolean NOT NULL DEFAULT false,
  sort_order          integer NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (team_id, competition_id) REFERENCES public.teams (id, competition_id) ON DELETE CASCADE,
  FOREIGN KEY (competition_name_id, competition_id)
    REFERENCES public.competition_names (id, competition_id) ON DELETE CASCADE,
  UNIQUE (competition_id, person_id),              -- one team each
  UNIQUE (competition_id, competition_name_id),
  CONSTRAINT team_members_person_or_name CHECK (num_nonnulls(person_id, competition_name_id) = 1),
  CONSTRAINT team_members_captain_is_person CHECK (NOT is_captain OR person_id IS NOT NULL)
);
CREATE INDEX team_members_by_person ON public.team_members (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX team_members_by_team ON public.team_members (team_id, sort_order);
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.team_members TO authenticated;
GRANT UPDATE (competition_id, person_id, competition_name_id, team_id, is_captain, sort_order)       -- for the upsert;
  ON TABLE public.team_members TO authenticated;                                                     -- keep_keys (B12)
GRANT ALL ON TABLE public.team_members TO service_role;

-- Stored standings (P1-18): one row per team, person or name per stage. Written by the worker only (B12).
CREATE TABLE public.competition_standings (
  stage_id         uuid NOT NULL,
  competition_id   uuid NOT NULL,
  team_id          uuid REFERENCES public.teams (id) ON DELETE CASCADE,
  person_id        uuid REFERENCES public.people (id) ON DELETE CASCADE,
  competition_name_id uuid REFERENCES public.competition_names (id) ON DELETE CASCADE,
  position         integer,
  tied             boolean NOT NULL DEFAULT false,
  points           numeric NOT NULL DEFAULT 0,
  projected_points numeric,          -- null: nothing live to project
  detail           jsonb NOT NULL DEFAULT '{}'::jsonb,   -- what the board draws; no person, team or group ids
  FOREIGN KEY (stage_id, competition_id) REFERENCES public.competition_stages (id, competition_id) ON DELETE CASCADE,
  CONSTRAINT competition_standings_one_unit CHECK (num_nonnulls(team_id, person_id, competition_name_id) = 1)
);
CREATE UNIQUE INDEX competition_standings_team   ON public.competition_standings (stage_id, team_id)   WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX competition_standings_person ON public.competition_standings (stage_id, person_id) WHERE person_id IS NOT NULL;
CREATE UNIQUE INDEX competition_standings_name   ON public.competition_standings (stage_id, competition_name_id) WHERE competition_name_id IS NOT NULL;
CREATE INDEX competition_standings_by_competition ON public.competition_standings (competition_id);
ALTER TABLE public.competition_standings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.competition_standings TO authenticated;
GRANT ALL ON TABLE public.competition_standings TO service_role;
-- Global facts, as today. Editing and its history are Phase 4 (X8): no UPDATE policy until then.
CREATE TABLE public.courses (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL,
  location         text,
  hole_count       integer NOT NULL DEFAULT 18,
  par              jsonb NOT NULL,
  handicap_index   jsonb NOT NULL,
  tee_sets         jsonb NOT NULL DEFAULT '[]'::jsonb,
  has_stroke_index boolean NOT NULL DEFAULT true,
  source           text NOT NULL,
  provider_id      text,
  created_at       timestamptz NOT NULL DEFAULT now()      -- no created_by: every login reads every course
);
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON TABLE public.courses TO authenticated;
GRANT ALL ON TABLE public.courses TO service_role;
CREATE TABLE public.games (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Home (D3, D41): no crew (owner_account_id), a crew, a trip of that crew, a competition of that crew.
  crew_id          uuid REFERENCES public.crews (id) ON DELETE CASCADE,
  trip_id          uuid,
  competition_id   uuid,
  stage_id         uuid,
  owner_account_id uuid REFERENCES public.accounts (id) ON DELETE CASCADE,   -- a no-crew game belongs to one login
  created_by       uuid REFERENCES public.people (id) ON DELETE SET NULL,
  game_type_id     text CHECK (game_type_id IS NULL OR game_type_id IN (
                     'gtt_stroke_play','gtt_scramble','gtt_skins','gtt_match_play','gtt_rack_n_stack',
                     'gtt_generic_card','gtt_generic_yard','gtt_pickem','gtt_generic_bar','gtt_manual')),
                   -- null: "Not sure yet" in a competition (D34 (1))
  name             text,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','complete','canceled')),
  scoring_enabled  boolean NOT NULL DEFAULT false,
  corrections_open boolean NOT NULL DEFAULT false,
  pairings_published_at timestamptz,
  started_at       timestamptz,     -- P1-16: set by the first result of any shape, cleared by a reset
  finished_at      timestamptz,
  credited_at      timestamptz,     -- null: never credited; set with no roster rows: credited with nobody
  entry_mode       text NOT NULL DEFAULT 'score' CHECK (entry_mode IN ('score','outcome')),
  competition_format text CHECK (competition_format IS NULL
                   OR competition_format IN ('head_to_head','matches','bracket')),
  config           jsonb NOT NULL DEFAULT '{}'::jsonb,
  modifiers        jsonb NOT NULL DEFAULT '{}'::jsonb,
  bracket_config   jsonb NOT NULL DEFAULT '{}'::jsonb,
  scorecard_schema jsonb,
  points_distribution jsonb,
  points_total     numeric,
  rules_for_today  text,
  scheduled_at     timestamptz,
  tee_time         text,
  display_order    integer,
  course_id        uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  back_course_id   uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, crew_id),
  UNIQUE (id, competition_id),
  FOREIGN KEY (trip_id, crew_id)        REFERENCES public.trips (id, crew_id) ON DELETE CASCADE,
  -- CASCADE is the default that never widens who sees a game; delete_competition (B11) keeps a trip's games.
  FOREIGN KEY (competition_id, crew_id) REFERENCES public.competitions (id, crew_id) ON DELETE CASCADE,
  FOREIGN KEY (stage_id, competition_id) REFERENCES public.competition_stages (id, competition_id),
  CONSTRAINT games_home_one_owner  CHECK ((crew_id IS NULL) = (owner_account_id IS NOT NULL)),
  CONSTRAINT games_trip_has_crew   CHECK (trip_id IS NULL OR crew_id IS NOT NULL),
  CONSTRAINT games_comp_has_crew   CHECK (competition_id IS NULL OR crew_id IS NOT NULL),
  CONSTRAINT games_stage_iff_comp  CHECK ((competition_id IS NULL) = (stage_id IS NULL)),
  CONSTRAINT games_scoring_requires_started_or_published                       -- CLAUDE.md #25, carried
    CHECK (NOT (scoring_enabled AND pairings_published_at IS NULL AND status = 'pending'))
);
-- One index per arm of the visibility answer (B9), then the paged lists.
CREATE INDEX games_crew_arm  ON public.games (crew_id) WHERE trip_id IS NULL AND competition_id IS NULL AND crew_id IS NOT NULL;
CREATE INDEX games_trip_arm  ON public.games (trip_id) WHERE competition_id IS NULL AND trip_id IS NOT NULL;
CREATE INDEX games_comp_arm  ON public.games (competition_id) WHERE competition_id IS NOT NULL;
CREATE INDEX games_owner_arm ON public.games (owner_account_id) WHERE owner_account_id IS NOT NULL;
CREATE INDEX games_crew_list ON public.games (crew_id, status, created_at DESC, id) WHERE trip_id IS NULL AND competition_id IS NULL;
CREATE INDEX games_trip_list ON public.games (trip_id, display_order, id) WHERE trip_id IS NOT NULL;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.games TO authenticated;        -- deleted by delete_game (B14)
-- Not writable by a client: id, crew_id and owner_account_id after the insert (a no-crew game gets its crew
-- through Phase 2's function, D32), created_by, started_at, finished_at, credited_at, created_at, updated_at.
GRANT INSERT (id, crew_id, trip_id, competition_id, stage_id, owner_account_id, game_type_id, name, entry_mode,
              competition_format, config, modifiers, bracket_config, scorecard_schema, points_distribution,
              points_total, rules_for_today, scheduled_at, tee_time, display_order, course_id, back_course_id)
  ON TABLE public.games TO authenticated;
GRANT UPDATE (competition_id, stage_id, game_type_id, name, status, scoring_enabled, corrections_open,
              pairings_published_at, entry_mode, competition_format, config, modifiers,
              bracket_config, scorecard_schema, points_distribution, points_total, rules_for_today,
              scheduled_at, tee_time, display_order, course_id, back_course_id)
  ON TABLE public.games TO authenticated;
GRANT ALL ON TABLE public.games TO service_role;

CREATE TABLE public.play_groups (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id          uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  display_name     text,
  tee_time         text,
  handicap_strokes integer,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, game_id)
);
CREATE INDEX play_groups_by_game ON public.play_groups (game_id);
ALTER TABLE public.play_groups ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.play_groups TO authenticated;      -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.play_groups TO service_role;

-- A seat. Outside a competition: a person of the game's crew, or a name typed on this game only (D37). In a
-- competition: a Who's-in entry, a person or one of the competition's names, and never a typed name (D46 (4)).
-- Scores point here.
CREATE TABLE public.game_players (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id          uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  person_id        uuid REFERENCES public.people (id) DEFERRABLE INITIALLY DEFERRED,
                   -- a person with games is never deleted alone; checked at commit, so deleting a whole crew works
  competition_name_id uuid REFERENCES public.competition_names (id) DEFERRABLE INITIALLY DEFERRED,
  name             text CHECK (name IS NULL OR btrim(name) <> ''),
  account_id       uuid REFERENCES public.accounts (id) ON DELETE SET NULL,   -- a no-crew game's own player
  play_group_id    uuid,
  team_id          uuid REFERENCES public.teams (id) ON DELETE SET NULL,
  handicap_strokes integer,
  seat             integer,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, game_id),
  UNIQUE (game_id, person_id),
  FOREIGN KEY (play_group_id, game_id) REFERENCES public.play_groups (id, game_id) ON DELETE SET NULL (play_group_id),
  UNIQUE (game_id, competition_name_id),
  CONSTRAINT game_players_one_kind CHECK (num_nonnulls(person_id, competition_name_id, name) = 1),
  CONSTRAINT game_players_account_is_name_only CHECK (account_id IS NULL OR person_id IS NULL)
);
CREATE INDEX game_players_by_person ON public.game_players (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX game_players_by_group  ON public.game_players (play_group_id) WHERE play_group_id IS NOT NULL;
ALTER TABLE public.game_players ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.game_players TO authenticated;
CREATE INDEX game_players_by_name ON public.game_players (competition_name_id) WHERE competition_name_id IS NOT NULL;
GRANT UPDATE (name, play_group_id, team_id, handicap_strokes, seat) ON TABLE public.game_players TO authenticated;
GRANT ALL ON TABLE public.game_players TO service_role;

-- v1's game_delegates (D21).
CREATE TABLE public.game_organizers (
  game_id    uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  person_id  uuid NOT NULL REFERENCES public.people (id) ON DELETE CASCADE,
  granted_by uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, person_id)
);
CREATE INDEX game_organizers_by_person ON public.game_organizers (person_id);
ALTER TABLE public.game_organizers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.game_organizers TO authenticated;
GRANT ALL ON TABLE public.game_organizers TO service_role;

CREATE TABLE public.game_matches (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id          uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  play_group_id    uuid,
  match_number     integer,
  display_order    integer NOT NULL DEFAULT 0,
  side_a_player_id uuid,
  side_a_group_id  uuid,
  side_b_player_id uuid,
  side_b_group_id  uuid,
  point_value      numeric,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','complete')),
  result           text CHECK (result IN ('a_win','b_win','halve')),
  margin           text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, game_id),
  FOREIGN KEY (play_group_id, game_id)    REFERENCES public.play_groups (id, game_id)  ON DELETE SET NULL (play_group_id),
  FOREIGN KEY (side_a_player_id, game_id) REFERENCES public.game_players (id, game_id) ON DELETE SET NULL (side_a_player_id),
  FOREIGN KEY (side_b_player_id, game_id) REFERENCES public.game_players (id, game_id) ON DELETE SET NULL (side_b_player_id),
  FOREIGN KEY (side_a_group_id, game_id)  REFERENCES public.play_groups (id, game_id)  ON DELETE SET NULL (side_a_group_id),
  FOREIGN KEY (side_b_group_id, game_id)  REFERENCES public.play_groups (id, game_id)  ON DELETE SET NULL (side_b_group_id),
  CONSTRAINT game_matches_side_a_one CHECK (num_nonnulls(side_a_player_id, side_a_group_id) <= 1),
  CONSTRAINT game_matches_side_b_one CHECK (num_nonnulls(side_b_player_id, side_b_group_id) <= 1)
);
CREATE INDEX game_matches_by_game ON public.game_matches (game_id, display_order, id);   -- a total order for configHash (#16)
ALTER TABLE public.game_matches ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.game_matches TO authenticated;     -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.game_matches TO service_role;

-- v1's games.credited_roster map, as rows (ruling 15; migration 203): who was on which team, person or name.
CREATE TABLE public.game_credited_roster (
  game_id   uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  person_id uuid REFERENCES public.people (id) DEFERRABLE INITIALLY DEFERRED,
  competition_name_id uuid REFERENCES public.competition_names (id) DEFERRABLE INITIALLY DEFERRED,
  team_id   uuid NOT NULL REFERENCES public.teams (id) ON DELETE CASCADE,
  CONSTRAINT game_credited_roster_person_or_name CHECK (num_nonnulls(person_id, competition_name_id) = 1)
);
CREATE UNIQUE INDEX game_credited_roster_person ON public.game_credited_roster (game_id, person_id) WHERE person_id IS NOT NULL;
CREATE UNIQUE INDEX game_credited_roster_name   ON public.game_credited_roster (game_id, competition_name_id) WHERE competition_name_id IS NOT NULL;
ALTER TABLE public.game_credited_roster ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.game_credited_roster TO authenticated;      -- written by the database at finalize (B12)
GRANT ALL ON TABLE public.game_credited_roster TO service_role;
-- Shape one of two (CLAUDE.md #27): a value per unit, for a player or for a group.
CREATE TABLE public.score_entries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id       uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  player_id     uuid,
  play_group_id uuid,
  unit_label    text NOT NULL,
  value         integer,
  annotations   jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_by  uuid REFERENCES public.people (id) ON DELETE SET NULL,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (player_id, game_id)     REFERENCES public.game_players (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (play_group_id, game_id) REFERENCES public.play_groups (id, game_id)  ON DELETE CASCADE,
  -- Whole constraints, not partial indexes: PostgREST's upsert can't name a partial one (42P10). A NULL never
  -- equals a NULL here, so each binds only the rows of its own shape. The same on game_results and team_members.
  UNIQUE (game_id, player_id, unit_label),
  UNIQUE (game_id, play_group_id, unit_label),
  CONSTRAINT score_entries_one_unit CHECK (num_nonnulls(player_id, play_group_id) = 1)
);
CREATE INDEX score_entries_by_submitter ON public.score_entries (submitted_by) WHERE submitted_by IS NOT NULL;
ALTER TABLE public.score_entries ENABLE ROW LEVEL SECURITY;
-- The same columns for INSERT and UPDATE, because PostgREST's upsert names every sent column in its
-- DO UPDATE SET. keep_keys (B12) refuses a change to the key columns; submitted_by and submitted_at are
-- not in either list, and a trigger sets them from the caller.
GRANT SELECT, DELETE ON TABLE public.score_entries TO authenticated;
GRANT INSERT (id, game_id, player_id, play_group_id, unit_label, value, annotations),
      UPDATE (game_id, player_id, play_group_id, unit_label, value, annotations)
  ON TABLE public.score_entries TO authenticated;
GRANT ALL ON TABLE public.score_entries TO service_role;

-- Shape two: who won the hole.
CREATE TABLE public.match_hole_outcomes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id      uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  match_id     uuid NOT NULL,
  hole_number  integer NOT NULL,
  result       text NOT NULL CHECK (result IN ('side_a','side_b','halved')),
  submitted_by uuid REFERENCES public.people (id) ON DELETE SET NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id, game_id) REFERENCES public.game_matches (id, game_id) ON DELETE CASCADE,
  UNIQUE (match_id, hole_number)
);
CREATE INDEX match_hole_outcomes_by_game ON public.match_hole_outcomes (game_id);
CREATE INDEX match_hole_outcomes_by_submitter ON public.match_hole_outcomes (submitted_by) WHERE submitted_by IS NOT NULL;
ALTER TABLE public.match_hole_outcomes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON TABLE public.match_hole_outcomes TO authenticated;
GRANT INSERT (id, game_id, match_id, hole_number, result), UPDATE (game_id, match_id, hole_number, result)
  ON TABLE public.match_hole_outcomes TO authenticated;
GRANT ALL ON TABLE public.match_hole_outcomes TO service_role;

CREATE TABLE public.skins_hole_outcomes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id          uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  grouping_id      uuid NOT NULL,
  hole_number      integer NOT NULL,
  result           text NOT NULL CHECK (result IN ('won','tied')),
  winner_player_id uuid,
  submitted_by     uuid REFERENCES public.people (id) ON DELETE SET NULL,
  submitted_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (grouping_id, game_id)      REFERENCES public.play_groups (id, game_id)  ON DELETE CASCADE,
  FOREIGN KEY (winner_player_id, game_id) REFERENCES public.game_players (id, game_id) ON DELETE CASCADE,
  UNIQUE (grouping_id, hole_number),
  CONSTRAINT skins_hole_outcomes_result_shape
    CHECK ((result = 'won' AND winner_player_id IS NOT NULL) OR (result = 'tied' AND winner_player_id IS NULL))
);
CREATE INDEX skins_hole_outcomes_by_game ON public.skins_hole_outcomes (game_id);
CREATE INDEX skins_hole_outcomes_by_submitter ON public.skins_hole_outcomes (submitted_by) WHERE submitted_by IS NOT NULL;
ALTER TABLE public.skins_hole_outcomes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON TABLE public.skins_hole_outcomes TO authenticated;
GRANT INSERT (id, game_id, grouping_id, hole_number, result, winner_player_id),
      UPDATE (game_id, grouping_id, hole_number, result, winner_player_id)
  ON TABLE public.skins_hole_outcomes TO authenticated;
GRANT ALL ON TABLE public.skins_hole_outcomes TO service_role;

CREATE TABLE public.game_results (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id          uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  player_id        uuid,
  play_group_id    uuid,
  team_id          uuid REFERENCES public.teams (id) ON DELETE CASCADE,
  entrant_id       uuid,           -- FK added after bracket_entrants
  value_kind       text NOT NULL CHECK (value_kind IN ('rank','points')),
  raw_score        numeric,
  position         integer,
  points           numeric,
  competition_points_earned numeric,
  credited_team_id uuid REFERENCES public.teams (id) ON DELETE SET NULL,
  computed_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (player_id, game_id)     REFERENCES public.game_players (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (play_group_id, game_id) REFERENCES public.play_groups (id, game_id)  ON DELETE CASCADE,
  UNIQUE (game_id, player_id),
  UNIQUE (game_id, play_group_id),
  UNIQUE (game_id, team_id),
  UNIQUE (game_id, entrant_id),
  CONSTRAINT game_results_one_unit CHECK (num_nonnulls(player_id, play_group_id, team_id, entrant_id) = 1)
);
ALTER TABLE public.game_results ENABLE ROW LEVEL SECURITY;
-- credited_team_id is in neither list: a trigger sets it from the game's credited roster (B12), and only the
-- re-credit function changes it afterwards.
GRANT SELECT, DELETE ON TABLE public.game_results TO authenticated;
GRANT INSERT (id, game_id, player_id, play_group_id, team_id, entrant_id, value_kind, raw_score, position, points,
              competition_points_earned),
      UPDATE (game_id, player_id, play_group_id, team_id, entrant_id, value_kind, raw_score, position, points,
              competition_points_earned)
  ON TABLE public.game_results TO authenticated;
GRANT ALL ON TABLE public.game_results TO service_role;

CREATE TABLE public.game_recredits (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id       uuid NOT NULL,
  game_id        uuid NOT NULL,
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,
  person_id      uuid REFERENCES public.people (id) DEFERRABLE INITIALLY DEFERRED,
  competition_name_id uuid REFERENCES public.competition_names (id) DEFERRABLE INITIALLY DEFERRED,
  from_team_id   uuid REFERENCES public.teams (id) ON DELETE SET NULL,
  from_team_name text,
  to_team_id     uuid REFERENCES public.teams (id) ON DELETE SET NULL,
  to_team_name   text,
  recredited_by  uuid REFERENCES public.people (id) ON DELETE SET NULL,
  recredited_at  timestamptz NOT NULL DEFAULT now(),
  before         jsonb NOT NULL,
  after          jsonb NOT NULL,
  -- Whose credit moved: a person's, or a name's (as seats, teams and the roster all take either).
  CONSTRAINT game_recredits_person_or_name CHECK (num_nonnulls(person_id, competition_name_id) = 1),
  -- The game is in THAT competition: a re-credit can't name one competition and a game from another.
  FOREIGN KEY (game_id, competition_id) REFERENCES public.games (id, competition_id) ON DELETE CASCADE
);
CREATE INDEX game_recredits_by_game ON public.game_recredits (game_id);
ALTER TABLE public.game_recredits ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.game_recredits TO authenticated;      -- written by the carried re-credit function (Appendix C)
GRANT ALL ON TABLE public.game_recredits TO service_role;
-- Removing a person, a name, a team or a login looks for its rows in these tables, which grow with every game
-- played. Without an index each look reads the whole table.
CREATE INDEX games_by_creator ON public.games (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX game_players_by_account ON public.game_players (account_id) WHERE account_id IS NOT NULL;
CREATE INDEX game_players_by_team ON public.game_players (team_id) WHERE team_id IS NOT NULL;
CREATE INDEX game_credited_roster_by_person ON public.game_credited_roster (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX game_credited_roster_by_name ON public.game_credited_roster (competition_name_id) WHERE competition_name_id IS NOT NULL;
CREATE INDEX game_credited_roster_by_team ON public.game_credited_roster (team_id);
CREATE INDEX game_results_by_team ON public.game_results (team_id) WHERE team_id IS NOT NULL;
CREATE INDEX game_results_by_credited_team ON public.game_results (credited_team_id) WHERE credited_team_id IS NOT NULL;
CREATE INDEX game_recredits_by_person ON public.game_recredits (person_id) WHERE person_id IS NOT NULL;

-- ── Pick'em (Appendix C) ───────────────────────────────────────────────────
-- v1's migrations 146 to 180, by the carrying rules. A sheet belongs to a seat.
CREATE TABLE public.pickem_games (
  game_id         uuid PRIMARY KEY REFERENCES public.games (id) ON DELETE CASCADE,
  picks_opened_at timestamptz,
  picks_deadline  timestamptz,
  picks_locked_at timestamptz,
  roll_up         text NOT NULL DEFAULT 'team_totals' CHECK (roll_up IN ('team_totals','individual_matches')),
  use_confidence  boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pickem_games ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pickem_games TO authenticated;          -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.pickem_games TO service_role;

CREATE TABLE public.pickem_slate_games (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id       uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  display_order integer NOT NULL,
  away_team     text NOT NULL,
  home_team     text NOT NULL,
  spread        text,
  kickoff       text,
  note          text,
  multiplier    numeric NOT NULL DEFAULT 1 CHECK (multiplier > 0),
  espn_event_id text,
  result        text CHECK (result IN ('away','home','push','canceled')),
  away_score    integer CHECK (away_score >= 0),
  home_score    integer CHECK (home_score >= 0),
  status        text CHECK (status IN ('scheduled','in_progress','final')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, game_id),
  UNIQUE (game_id, espn_event_id)
);
CREATE INDEX pickem_slate_games_by_game ON public.pickem_slate_games (game_id, display_order, id);
ALTER TABLE public.pickem_slate_games ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pickem_slate_games TO authenticated;    -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.pickem_slate_games TO service_role;

CREATE TABLE public.pickem_picks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id       uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  slate_game_id uuid NOT NULL,
  player_id     uuid NOT NULL,
  pick          text NOT NULL CHECK (pick IN ('away','home')),
  confidence    integer CHECK (confidence >= 1),
  entered_by    uuid REFERENCES public.people (id) ON DELETE SET NULL,     -- set by a trigger from the caller
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (slate_game_id, game_id) REFERENCES public.pickem_slate_games (id, game_id) ON DELETE CASCADE,
  -- Not a cascade, unlike a score: v1 kept a sheet when its owner was left out of a pairing, because the picks
  -- can't be made again once they lock. A seat with picks is refused until its picks are deleted; deleting the
  -- game takes both, which is why it is checked at commit.
  FOREIGN KEY (player_id, game_id) REFERENCES public.game_players (id, game_id) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (slate_game_id, player_id),
  UNIQUE (game_id, player_id, confidence)
);
CREATE INDEX pickem_picks_by_enterer ON public.pickem_picks (entered_by) WHERE entered_by IS NOT NULL;
ALTER TABLE public.pickem_picks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON TABLE public.pickem_picks TO authenticated;
GRANT INSERT (id, game_id, slate_game_id, player_id, pick, confidence),
      UPDATE (game_id, slate_game_id, player_id, pick, confidence)
  ON TABLE public.pickem_picks TO authenticated;
GRANT ALL ON TABLE public.pickem_picks TO service_role;

-- ── Bracket (Appendix C): in the baseline, dormant ─────────────────────────
CREATE TABLE public.bracket_entrants (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id      uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  team_id      uuid REFERENCES public.teams (id) ON DELETE CASCADE,
  seed         integer NOT NULL,
  withdrawn_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, game_id),
  UNIQUE (game_id, seed)
);
CREATE INDEX bracket_entrants_by_team ON public.bracket_entrants (team_id) WHERE team_id IS NOT NULL;
ALTER TABLE public.bracket_entrants ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bracket_entrants TO authenticated;      -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.bracket_entrants TO service_role;

-- game_id repeats here so two composite keys hold "an entrant's players are seats in its game".
CREATE TABLE public.bracket_entrant_members (
  entrant_id uuid NOT NULL,
  player_id  uuid NOT NULL,
  game_id    uuid NOT NULL,
  PRIMARY KEY (entrant_id, player_id),
  FOREIGN KEY (entrant_id, game_id) REFERENCES public.bracket_entrants (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (player_id, game_id)  REFERENCES public.game_players (id, game_id)     ON DELETE CASCADE
);
CREATE INDEX bracket_entrant_members_by_player ON public.bracket_entrant_members (player_id);
CREATE INDEX bracket_entrant_members_by_game ON public.bracket_entrant_members (game_id);
ALTER TABLE public.bracket_entrant_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON TABLE public.bracket_entrant_members TO authenticated;
GRANT ALL ON TABLE public.bracket_entrant_members TO service_role;

CREATE TABLE public.bracket_matches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id           uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  bracket           text NOT NULL DEFAULT 'main' CHECK (bracket IN ('main','lower','final','consolation')),
  round             integer NOT NULL,
  slot              integer NOT NULL,
  entrant_a_id      uuid,
  entrant_b_id      uuid,
  winner_entrant_id uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (entrant_a_id, game_id)      REFERENCES public.bracket_entrants (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (entrant_b_id, game_id)      REFERENCES public.bracket_entrants (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (winner_entrant_id, game_id) REFERENCES public.bracket_entrants (id, game_id) ON DELETE SET NULL (winner_entrant_id),
  UNIQUE (game_id, bracket, round, slot)
);
ALTER TABLE public.bracket_matches ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bracket_matches TO authenticated;       -- keys held by keep_keys (B12)
GRANT ALL ON TABLE public.bracket_matches TO service_role;

ALTER TABLE public.game_results
  ADD FOREIGN KEY (entrant_id, game_id) REFERENCES public.bracket_entrants (id, game_id) ON DELETE CASCADE;

-- ── Logs (Appendix C) ──────────────────────────────────────────────────────
-- Every push send ATTEMPT, written by the send helpers (v1's migrations 105 and 106). Ids and counts only,
-- never what the push said. No foreign keys, on purpose: it is the record of what was sent, and deleting the
-- game it was about must not take it. trigger and outcome are labels the helpers own, so a new kind of push
-- never waits for a migration.
CREATE TABLE public.push_send_log (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at             timestamptz NOT NULL DEFAULT now(),
  trigger                text NOT NULL,
  type_key               text NOT NULL,
  trip_id                uuid,
  game_id                uuid,
  competition_id         uuid,
  actor_person_id        uuid,
  recipients             integer NOT NULL DEFAULT 0,
  skipped_preference_off integer NOT NULL DEFAULT 0,
  subscriptions_found    integer NOT NULL DEFAULT 0,
  sent                   integer NOT NULL DEFAULT 0,
  failed                 integer NOT NULL DEFAULT 0,
  removed_dead           integer NOT NULL DEFAULT 0,
  not_configured         boolean NOT NULL DEFAULT false,
  outcome                text,
  error                  text
);
CREATE INDEX push_send_log_by_time ON public.push_send_log (created_at DESC);
CREATE INDEX push_send_log_by_game ON public.push_send_log (game_id) WHERE game_id IS NOT NULL;
ALTER TABLE public.push_send_log ENABLE ROW LEVEL SECURITY;      -- no policy: the service role only
GRANT ALL ON TABLE public.push_send_log TO service_role;

-- The golf course service's daily call count: the limit and the usage figure in one row (v1's migration 060).
CREATE TABLE public.api_usage_daily (
  provider   text NOT NULL,
  usage_date date NOT NULL,          -- the UTC day
  count      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, usage_date)
);
ALTER TABLE public.api_usage_daily ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.api_usage_daily TO authenticated;   -- written by record_api_call (B14)
GRANT ALL ON TABLE public.api_usage_daily TO service_role;

-- An invite is to the crew, and to nothing inside it (D45 (4), revising D38's trip invite): you join the crew
-- first, then a trip's organizer adds and invites you inside the app. So no trip_id or competition_id here.
-- A person invite is addressed to its person (D28 (8)); a crew link asks to join (D28 (4), 14 Dec).
CREATE TABLE public.invites (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token          uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN ('person','crew_link')),
  crew_id        uuid NOT NULL REFERENCES public.crews (id) ON DELETE CASCADE,
  person_id      uuid,
  max_uses       integer CHECK (max_uses IS NULL OR max_uses >= 1),
  uses           integer NOT NULL DEFAULT 0,
  expires_at     timestamptz,
  revoked_at     timestamptz,
  created_by     uuid REFERENCES public.people (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (person_id, crew_id)      REFERENCES public.people (id, crew_id)       ON DELETE CASCADE,
  CONSTRAINT invites_person_iff_kind CHECK ((kind = 'person') = (person_id IS NOT NULL))
);
CREATE UNIQUE INDEX invites_one_live_crew_link ON public.invites (crew_id) WHERE kind = 'crew_link' AND revoked_at IS NULL;
CREATE INDEX invites_by_person ON public.invites (person_id) WHERE person_id IS NOT NULL;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (revoked_at, expires_at, max_uses), DELETE ON TABLE public.invites TO authenticated;
GRANT ALL ON TABLE public.invites TO service_role;

-- P1-19. One row per account per thing it is IN that belongs on Home. The section (Current, Coming up,
-- Recent) is worked out when read, from state and the dates, so a trip starting today needs no write.
CREATE TABLE public.home_items (
  account_id     uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('game','competition','trip')),
  game_id        uuid REFERENCES public.games (id) ON DELETE CASCADE,
  competition_id uuid REFERENCES public.competitions (id) ON DELETE CASCADE,
  trip_id        uuid REFERENCES public.trips (id) ON DELETE CASCADE,
  crew_id        uuid REFERENCES public.crews (id) ON DELETE CASCADE,
  title          text,
  state          text NOT NULL,       -- the thing's own status name
  locked         boolean NOT NULL DEFAULT false,   -- a competition still In planning (D36 (2))
  starts_on      date,
  ends_on        date,
  sort_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT home_items_one_thing CHECK (
    (kind = 'game' AND game_id IS NOT NULL AND competition_id IS NULL AND trip_id IS NULL) OR
    (kind = 'competition' AND competition_id IS NOT NULL AND game_id IS NULL AND trip_id IS NULL) OR
    (kind = 'trip' AND trip_id IS NOT NULL AND game_id IS NULL AND competition_id IS NULL))
);
CREATE UNIQUE INDEX home_items_game        ON public.home_items (account_id, game_id)        WHERE game_id IS NOT NULL;
CREATE UNIQUE INDEX home_items_competition ON public.home_items (account_id, competition_id) WHERE competition_id IS NOT NULL;
CREATE UNIQUE INDEX home_items_trip        ON public.home_items (account_id, trip_id)        WHERE trip_id IS NOT NULL;
CREATE INDEX home_items_read ON public.home_items (account_id, state, sort_at DESC);
-- home_sync finds a thing's rows by the thing, not by the account.
CREATE INDEX home_items_by_game        ON public.home_items (game_id)        WHERE game_id IS NOT NULL;
CREATE INDEX home_items_by_competition ON public.home_items (competition_id) WHERE competition_id IS NOT NULL;
CREATE INDEX home_items_by_trip        ON public.home_items (trip_id)        WHERE trip_id IS NOT NULL;
ALTER TABLE public.home_items ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.home_items TO authenticated;
GRANT ALL ON TABLE public.home_items TO service_role;

-- P1-21. Recorded by the database in the transaction of the write that caused it; sent by the worker.
CREATE TABLE public.events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('standings_compute','push_send','email_send','crew_purge')),
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','claimed','done','dead')),
  attempts   integer NOT NULL DEFAULT 0,
  run_after  timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX events_one_queued ON public.events (kind, dedupe_key) WHERE status = 'queued' AND dedupe_key IS NOT NULL;
CREATE INDEX events_due ON public.events (run_after, id) WHERE status = 'queued';
CREATE INDEX events_claimed ON public.events (claimed_at) WHERE status = 'claimed';
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;      -- no policy: the worker's service role only
GRANT ALL ON TABLE public.events TO service_role;
GRANT USAGE ON SEQUENCE public.events_id_seq TO service_role;

-- An endpoint is a browser, and a browser has one login at a time: register_push (B14) moves the row to
-- whoever is signed in now, so the last login's pushes never reach the next one.
CREATE TABLE public.push_subscriptions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_by_account ON public.push_subscriptions (account_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
-- THE membership answer: my person row in each crew I am a member of. Every other helper starts here, so
-- "a current member" has one definition. Leaving a crew takes the login off the row, so every relationship
-- row that points at a person stops granting in the same write (CLAUDE.md #30).
CREATE FUNCTION private.my_people()
RETURNS TABLE (person_id uuid, crew_id uuid, is_admin boolean, crew_archived boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT p.id, p.crew_id, p.role = 'admin', c.archived_at IS NOT NULL
    FROM public.people p JOIN public.crews c ON c.id = p.crew_id
   WHERE p.account_id = (SELECT auth.uid()) AND p.state = 'member' AND c.deleted_at IS NULL;
END; $$;

CREATE FUNCTION private.my_person_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT m.person_id FROM private.my_people() m;
END; $$;

CREATE FUNCTION private.my_crew_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT m.crew_id FROM private.my_people() m;
END; $$;

-- Crews I may start something in: not archived (D16).
CREATE FUNCTION private.my_active_crew_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT m.crew_id FROM private.my_people() m WHERE NOT m.crew_archived;
END; $$;

CREATE FUNCTION private.my_admin_crew_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT m.crew_id FROM private.my_people() m WHERE m.is_admin;
END; $$;

-- Reads people only, so an admin can still reach a deleted crew to bring it back (D27 (7)).
CREATE FUNCTION private.is_crew_admin(p_crew_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.people p
                 WHERE p.crew_id = p_crew_id AND p.account_id = (SELECT auth.uid())
                   AND p.state = 'member' AND p.role = 'admin');
$$;

-- Trips I can see (D44): on it and invited, or organizing it. Being an admin of the crew is NOT a way in
-- (the Teams model, ruled 20 Dec: a crew is a team, a trip or competition a private channel). An admin who
-- isn't on a trip sees it only in crew_events (B14), and can delete it there.
CREATE FUNCTION private.my_trip_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT tp.trip_id FROM public.trip_people tp
   WHERE tp.person_id IN (SELECT private.my_person_ids()) AND tp.invited_at IS NOT NULL
  UNION
  SELECT o.trip_id FROM public.trip_organizers o
   WHERE o.person_id IN (SELECT private.my_person_ids());
END; $$;

-- Competitions whose tile I can see (D36): in its people, or on its trip. Not by being an admin.
CREATE FUNCTION private.my_competition_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  SELECT cp.competition_id FROM public.competition_people cp
    JOIN public.competitions c ON c.id = cp.competition_id
   WHERE cp.person_id IN (SELECT private.my_person_ids()) AND c.trip_id IS NULL
  UNION
  SELECT c.id FROM public.competitions c WHERE c.trip_id IN (SELECT private.my_trip_ids());
END; $$;

-- Competitions I can open: opened ones I can see, and unopened ones I have a job in (D36 (2)).
-- A job counts only while I am still one of its people (#30). An admin's say counts the same way: only in a
-- competition they are one of the people of.
CREATE FUNCTION private.my_open_competition_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
BEGIN RETURN QUERY
  WITH mine AS (SELECT private.my_competition_ids() AS id),
       me   AS (SELECT private.my_person_ids() AS id)
  SELECT c.id FROM public.competitions c
   WHERE c.id IN (SELECT id FROM mine)
     AND (c.opened_at IS NOT NULL
       OR c.crew_id IN (SELECT private.my_admin_crew_ids())
       OR EXISTS (SELECT 1 FROM public.competition_organizers o
                   WHERE o.competition_id = c.id AND o.person_id IN (SELECT id FROM me))
       OR EXISTS (SELECT 1 FROM public.team_members tm
                   WHERE tm.competition_id = c.id AND tm.is_captain AND tm.person_id IN (SELECT id FROM me))
       OR EXISTS (SELECT 1 FROM public.game_organizers go JOIN public.games g ON g.id = go.game_id
                   WHERE g.competition_id = c.id AND go.person_id IN (SELECT id FROM me)));
END; $$;

-- THE visibility answer (section 6). One definition, used by games and by every game-scoped table.
-- Four arms that cannot overlap, each driven from my own membership rows through one index on games.
CREATE FUNCTION private.visible_game_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 500 AS $$
BEGIN RETURN QUERY
  SELECT g.id FROM public.games g                    -- a competition's games: its people, once it is open
   WHERE g.competition_id = ANY (ARRAY(SELECT private.my_open_competition_ids()))
  UNION ALL
  SELECT g.id FROM public.games g                    -- a trip's Just for fun games: the trip's people
   WHERE g.competition_id IS NULL AND g.trip_id = ANY (ARRAY(SELECT private.my_trip_ids()))
  UNION ALL
  SELECT g.id FROM public.games g                    -- a crew game: the crew (D13)
   WHERE g.trip_id IS NULL AND g.competition_id IS NULL
     AND g.crew_id = ANY (ARRAY(SELECT private.my_crew_ids()))
  UNION ALL
  SELECT g.id FROM public.games g                    -- a no-crew game: the login it belongs to
   WHERE g.owner_account_id = (SELECT auth.uid());
END; $$;

-- ── Point checks ───────────────────────────────────────────────────────────
-- The set functions above answer a read: "which of these may I see", once per statement. A write policy is
-- evaluated for each row it touches, so it must not enumerate: run per row, visible_game_ids() made a
-- 288-score delete take 921 ms in a 5,003-game crew (the review's measurement). The functions below answer
-- about ONE thing, by primary key. They state the same rule a second time, so section 16 holds the two forms
-- equal (row 33) and mutates each.

-- My person row in this crew, if I am a current member of it.
CREATE FUNCTION private.me_in(p_crew_id uuid, OUT person_id uuid, OUT is_admin boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT m.person_id, m.is_admin FROM private.my_people() m WHERE m.crew_id = p_crew_id;
$$;

-- Is this person one of the competition's people: on its trip and invited (or organizing the trip), or in
-- Who's in.
CREATE FUNCTION private.in_competition_pool(p_competition_id uuid, p_trip_id uuid, p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN p_trip_id IS NOT NULL
    THEN EXISTS (SELECT 1 FROM public.trip_people tp
                  WHERE tp.trip_id = p_trip_id AND tp.person_id = p_person_id AND tp.invited_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.trip_organizers o
                  WHERE o.trip_id = p_trip_id AND o.person_id = p_person_id)
    ELSE EXISTS (SELECT 1 FROM public.competition_people cp
                  WHERE cp.competition_id = p_competition_id AND cp.person_id = p_person_id) END;
$$;

CREATE FUNCTION private.can_manage_trip(p_trip_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid; me record;
BEGIN
  SELECT t.crew_id INTO v_crew FROM public.trips t WHERE t.id = p_trip_id;
  IF v_crew IS NULL THEN RETURN false; END IF;
  SELECT * INTO me FROM private.me_in(v_crew);
  IF me.person_id IS NULL THEN RETURN false; END IF;
  -- An organizer; or an admin who is on the trip (D21). An admin who is not on it runs nothing in it.
  RETURN EXISTS (SELECT 1 FROM public.trip_organizers o WHERE o.trip_id = p_trip_id AND o.person_id = me.person_id)
      OR (me.is_admin AND EXISTS (SELECT 1 FROM public.trip_people tp
                                   WHERE tp.trip_id = p_trip_id AND tp.person_id = me.person_id
                                     AND tp.invited_at IS NOT NULL));
END; $$;

CREATE FUNCTION private.can_manage_competition(p_competition_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record; me record;
BEGIN
  SELECT x.crew_id, x.trip_id INTO c FROM public.competitions x WHERE x.id = p_competition_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO me FROM private.me_in(c.crew_id);
  IF me.person_id IS NULL THEN RETURN false; END IF;
  -- One of its people, and either its organizer or an admin of the crew.
  RETURN private.in_competition_pool(p_competition_id, c.trip_id, me.person_id)
     AND (me.is_admin
       OR EXISTS (SELECT 1 FROM public.competition_organizers o
                   WHERE o.competition_id = p_competition_id AND o.person_id = me.person_id));
END; $$;

-- May I see inside this competition: one of its people once it is open, or with a job in it before (D36 (2)).
CREATE FUNCTION private.can_open_competition(p_competition_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record; me record;
BEGIN
  SELECT x.crew_id, x.trip_id, x.opened_at INTO c FROM public.competitions x WHERE x.id = p_competition_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO me FROM private.me_in(c.crew_id);
  IF me.person_id IS NULL THEN RETURN false; END IF;
  IF NOT private.in_competition_pool(p_competition_id, c.trip_id, me.person_id) THEN RETURN false; END IF;
  RETURN c.opened_at IS NOT NULL
      OR me.is_admin
      OR EXISTS (SELECT 1 FROM public.competition_organizers o
                  WHERE o.competition_id = p_competition_id AND o.person_id = me.person_id)
      OR EXISTS (SELECT 1 FROM public.team_members tm
                  WHERE tm.competition_id = p_competition_id AND tm.is_captain AND tm.person_id = me.person_id)
      OR EXISTS (SELECT 1 FROM public.game_organizers go JOIN public.games g ON g.id = go.game_id
                  WHERE g.competition_id = p_competition_id AND go.person_id = me.person_id);
END; $$;

-- May I see this game: the row's own columns in, so it can be asked of a row being written.
CREATE FUNCTION private.can_see_game_row(p_crew_id uuid, p_trip_id uuid, p_competition_id uuid, p_owner uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE me record;
BEGIN
  IF p_crew_id IS NULL THEN RETURN p_owner IS NOT NULL AND p_owner = (SELECT auth.uid()); END IF;
  SELECT * INTO me FROM private.me_in(p_crew_id);
  IF me.person_id IS NULL THEN RETURN false; END IF;
  IF p_competition_id IS NOT NULL THEN RETURN private.can_open_competition(p_competition_id); END IF;
  IF p_trip_id IS NOT NULL THEN
    RETURN EXISTS (SELECT 1 FROM public.trip_people tp
                    WHERE tp.trip_id = p_trip_id AND tp.person_id = me.person_id AND tp.invited_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.trip_organizers o
                    WHERE o.trip_id = p_trip_id AND o.person_id = me.person_id);
  END IF;
  RETURN true;                                         -- a crew game: the crew (D13)
END; $$;

CREATE FUNCTION private.can_see_game(p_game_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT private.can_see_game_row(g.crew_id, g.trip_id, g.competition_id, g.owner_account_id)
                     FROM public.games g WHERE g.id = p_game_id), false);
$$;

-- Takes the row's own columns, so a WITH CHECK asks about the row being written. A helper that looked the
-- game up by id would read the row as it was before the UPDATE.
CREATE FUNCTION private.can_manage_game_row(p_game_id uuid, p_crew_id uuid, p_trip_id uuid,
                                            p_competition_id uuid, p_owner uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE me record;
BEGIN
  IF p_crew_id IS NULL THEN RETURN p_owner IS NOT NULL AND p_owner = (SELECT auth.uid()); END IF;
  SELECT * INTO me FROM private.me_in(p_crew_id);
  IF me.person_id IS NULL THEN RETURN false; END IF;
  IF me.is_admin AND private.can_see_game_row(p_crew_id, p_trip_id, p_competition_id, p_owner) THEN RETURN true; END IF;
  IF p_competition_id IS NOT NULL AND private.can_manage_competition(p_competition_id) THEN RETURN true; END IF;
  -- The game's own organizer, while they can still see it (#30).
  RETURN EXISTS (SELECT 1 FROM public.game_organizers o
                  WHERE o.game_id = p_game_id AND o.person_id = me.person_id)
     AND private.can_see_game_row(p_crew_id, p_trip_id, p_competition_id, p_owner);
END; $$;

CREATE FUNCTION private.can_manage_game(p_game_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT private.can_manage_game_row(g.id, g.crew_id, g.trip_id, g.competition_id, g.owner_account_id)
                     FROM public.games g WHERE g.id = p_game_id), false);
$$;

CREATE FUNCTION private.is_team_captain(p_team_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record; me record;
BEGIN
  SELECT x.id, x.crew_id, x.trip_id INTO c
    FROM public.teams t JOIN public.competitions x ON x.id = t.competition_id WHERE t.id = p_team_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO me FROM private.me_in(c.crew_id);
  RETURN me.person_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.team_members tm
                  WHERE tm.team_id = p_team_id AND tm.is_captain AND tm.person_id = me.person_id)
     AND private.in_competition_pool(c.id, c.trip_id, me.person_id);
END; $$;

-- "May I enter a score on this game at all", and how: 'no', 'any' (I run it, or entry is Open, D28 (6)), or
-- 'own' (Locked: my own unit, decided by the caller below). Closed once the game is complete, unless
-- corrections are open.
CREATE FUNCTION private.score_access(p_game_id uuid, OUT access text, OUT person_id uuid, OUT game_type_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE g record; v_open boolean;
BEGIN
  access := 'no';
  SELECT gm.id, gm.crew_id, gm.trip_id, gm.competition_id, gm.owner_account_id, gm.game_type_id,
         gm.scoring_enabled, gm.status, gm.corrections_open
    INTO g FROM public.games gm WHERE gm.id = p_game_id;
  IF NOT FOUND OR NOT g.scoring_enabled OR g.status = 'canceled'
     OR (g.status = 'complete' AND NOT g.corrections_open) THEN RETURN; END IF;
  IF NOT private.can_see_game_row(g.crew_id, g.trip_id, g.competition_id, g.owner_account_id) THEN RETURN; END IF;
  game_type_id := g.game_type_id;
  IF private.can_manage_game_row(g.id, g.crew_id, g.trip_id, g.competition_id, g.owner_account_id) THEN
    access := 'any'; RETURN;
  END IF;
  SELECT CASE WHEN g.competition_id IS NOT NULL
              THEN (SELECT c.entry_policy = 'open' FROM public.competitions c WHERE c.id = g.competition_id)
              WHEN g.trip_id IS NOT NULL
              THEN (SELECT t.entry_policy = 'open' FROM public.trips t WHERE t.id = g.trip_id)
              ELSE false END INTO v_open;
  IF v_open THEN access := 'any'; RETURN; END IF;
  SELECT m.person_id INTO person_id FROM private.me_in(g.crew_id) m;
  IF person_id IS NOT NULL THEN access := 'own'; END IF;
END; $$;

-- "May I enter this score?" Asked on a write, one row at a time, by key (P1-15). v1's can_score_unit, on
-- players.
CREATE FUNCTION private.can_score(p_game_id uuid, p_player_id uuid, p_play_group_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM private.score_access(p_game_id);
  IF a.access = 'any' THEN RETURN true; END IF;
  IF a.access <> 'own' THEN RETURN false; END IF;

  IF p_play_group_id IS NOT NULL THEN
    IF a.game_type_id = 'gtt_scramble' THEN
      RETURN EXISTS (SELECT 1 FROM public.game_players me
                      WHERE me.game_id = p_game_id AND me.play_group_id = p_play_group_id
                        AND me.person_id = a.person_id);
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.game_matches m JOIN public.game_players me ON me.game_id = m.game_id
                    WHERE m.game_id = p_game_id
                      AND p_play_group_id IN (m.side_a_group_id, m.side_b_group_id)
                      AND me.play_group_id IN (m.side_a_group_id, m.side_b_group_id)
                      AND me.person_id = a.person_id);
  END IF;

  IF EXISTS (SELECT 1 FROM public.game_matches m
              WHERE m.game_id = p_game_id AND p_player_id IN (m.side_a_player_id, m.side_b_player_id)) THEN
    RETURN EXISTS (SELECT 1 FROM public.game_matches m JOIN public.game_players me ON me.game_id = m.game_id
                    WHERE m.game_id = p_game_id
                      AND p_player_id IN (m.side_a_player_id, m.side_b_player_id)
                      AND me.id IN (m.side_a_player_id, m.side_b_player_id)
                      AND me.person_id = a.person_id);
  END IF;

  IF a.game_type_id = 'gtt_rack_n_stack' THEN
    RETURN EXISTS (SELECT 1 FROM public.game_players target JOIN public.game_players me
                       ON me.game_id = target.game_id AND me.play_group_id = target.play_group_id
                    WHERE target.id = p_player_id AND target.game_id = p_game_id
                      AND me.person_id = a.person_id);
  END IF;

  RETURN EXISTS (SELECT 1 FROM public.game_players me
                  WHERE me.id = p_player_id AND me.game_id = p_game_id AND me.person_id = a.person_id);
END; $$;

CREATE FUNCTION private.can_score_match(p_game_id uuid, p_match_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT private.can_score(p_game_id, COALESCE(m.side_a_player_id, m.side_b_player_id),
                                         COALESCE(m.side_a_group_id,  m.side_b_group_id))
      FROM public.game_matches m WHERE m.id = p_match_id AND m.game_id = p_game_id), false);
$$;

CREATE FUNCTION private.can_score_grouping(p_game_id uuid, p_grouping_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM private.score_access(p_game_id);
  IF a.access = 'any' THEN RETURN true; END IF;
  RETURN a.access = 'own'
     AND EXISTS (SELECT 1 FROM public.game_players me
                  WHERE me.game_id = p_game_id AND me.play_group_id = p_grouping_id
                    AND me.person_id = a.person_id);
END; $$;

-- ── Pick'em: who sees a sheet, and who fills one in (v1's migrations 146, 147, 163) ──
-- Picks are open: the game's sheets can be written now, and I can see the game.
CREATE FUNCTION private.pickem_picks_open(p_game_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.can_see_game(p_game_id) AND EXISTS (
    SELECT 1 FROM public.pickem_games pg
     WHERE pg.game_id = p_game_id AND pg.picks_opened_at IS NOT NULL AND pg.picks_locked_at IS NULL
       AND (pg.picks_deadline IS NULL OR now() <= pg.picks_deadline));
$$;

-- Games I can see whose picks have closed, so everyone's are shown. Asked once per read, as a set.
CREATE FUNCTION private.revealed_pickem_game_ids() RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 20 AS $$
BEGIN RETURN QUERY
  SELECT pg.game_id FROM public.pickem_games pg
   WHERE pg.picks_opened_at IS NOT NULL
     AND (pg.picks_locked_at IS NOT NULL OR now() > pg.picks_deadline)
     AND pg.game_id IN (SELECT private.visible_game_ids());
END; $$;

-- May I fill in this seat's sheet: it is mine, I run the game, or I am the captain of the team they are on.
CREATE FUNCTION private.can_pick_for(p_game_id uuid, p_player_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE s record;
BEGIN
  SELECT gp.person_id, gp.competition_name_id, g.competition_id, m.person_id AS me INTO s
    FROM public.game_players gp JOIN public.games g ON g.id = gp.game_id
    LEFT JOIN LATERAL private.me_in(g.crew_id) m ON true
   WHERE gp.id = p_player_id AND gp.game_id = p_game_id;
  IF NOT FOUND OR NOT private.can_see_game(p_game_id) THEN RETURN false; END IF;
  RETURN COALESCE(s.person_id = s.me, false)
      OR private.can_manage_game(p_game_id)
      OR EXISTS (SELECT 1 FROM public.team_members tm
                  WHERE tm.competition_id = s.competition_id
                    AND (tm.person_id = s.person_id OR tm.competition_name_id = s.competition_name_id)
                    AND private.is_team_captain(tm.team_id));
END; $$;

-- Which private topic may I listen to (section 9). The topic is the scope and its id.
CREATE FUNCTION private.can_listen(p_topic text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_scope text := split_part(p_topic, ':', 1);
  v_raw   text := split_part(p_topic, ':', 2);
  v_id    uuid;
BEGIN
  IF v_raw !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  v_id := v_raw::uuid;
  RETURN CASE v_scope
    WHEN 'game'        THEN private.can_see_game(v_id)
    WHEN 'competition' THEN private.can_open_competition(v_id)
    WHEN 'crew'        THEN v_id IN (SELECT private.my_crew_ids())
    WHEN 'account'     THEN v_id = (SELECT auth.uid())
    ELSE false END;
END;
$$;

-- accounts: mine, and the accounts of people in my crews.
CREATE POLICY accounts_select ON public.accounts FOR SELECT TO authenticated USING (
  id = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.people p
              WHERE p.account_id = accounts.id AND p.crew_id IN (SELECT private.my_crew_ids())));
CREATE POLICY accounts_update ON public.accounts FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY account_settings_select ON public.account_settings FOR SELECT TO authenticated
  USING (account_id = (SELECT auth.uid()));
CREATE POLICY account_settings_update ON public.account_settings FOR UPDATE TO authenticated
  USING (account_id = (SELECT auth.uid())) WITH CHECK (account_id = (SELECT auth.uid()));

CREATE POLICY app_admins_select ON public.app_admins FOR SELECT TO authenticated
  USING (account_id = (SELECT auth.uid()));

-- crews: members; a deleted crew only to its admins. Made by create_crew (B14); never deleted by a client.
-- The admin arm has no "deleted_at IS NOT NULL" in it on purpose: an UPDATE's new row must pass this policy
-- too (#26), and with that condition the row that brings a crew back was refused (found by a check, B15).
CREATE POLICY crews_select ON public.crews FOR SELECT TO authenticated USING (
  id IN (SELECT private.my_crew_ids()) OR private.is_crew_admin(id));
CREATE POLICY crews_update ON public.crews FOR UPDATE TO authenticated
  USING (private.is_crew_admin(id)) WITH CHECK (private.is_crew_admin(id));

-- people: the crew sees its people. Admins add name-only people; a member suggests (D21).
CREATE POLICY people_select ON public.people FOR SELECT TO authenticated USING (
  crew_id IN (SELECT private.my_crew_ids()) OR account_id = (SELECT auth.uid()));
CREATE POLICY people_update ON public.people FOR UPDATE TO authenticated
  USING (private.is_crew_admin(crew_id)) WITH CHECK (private.is_crew_admin(crew_id));
-- Your own name in the crew (ruled 20 Dec). The grant is (name, role); people_role_guard (B12) keeps role
-- to admins, so on your own row this policy lets you change the name and nothing else.
CREATE POLICY people_update_self ON public.people FOR UPDATE TO authenticated
  USING (account_id = (SELECT auth.uid()) AND state = 'member')
  WITH CHECK (account_id = (SELECT auth.uid()) AND state = 'member');

CREATE POLICY person_contacts_select ON public.person_contacts FOR SELECT TO authenticated
  USING (private.is_crew_admin(crew_id));
CREATE POLICY person_contacts_update ON public.person_contacts FOR UPDATE TO authenticated
  USING (private.is_crew_admin(crew_id)) WITH CHECK (private.is_crew_admin(crew_id));

-- trips: the trip's people (D44). Made only by create_trip (B14), which makes the row, its first person and
-- its first organizer together; there is no INSERT grant.
CREATE POLICY trips_select ON public.trips FOR SELECT TO authenticated
  USING (id IN (SELECT private.my_trip_ids()));
CREATE POLICY trips_update ON public.trips FOR UPDATE TO authenticated
  USING (private.can_manage_trip(id)) WITH CHECK (private.can_manage_trip(id));

CREATE POLICY trip_people_select ON public.trip_people FOR SELECT TO authenticated
  USING (trip_id IN (SELECT private.my_trip_ids()));
CREATE POLICY trip_people_insert ON public.trip_people FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_trip(trip_id));
CREATE POLICY trip_people_update ON public.trip_people FOR UPDATE TO authenticated
  USING (private.can_manage_trip(trip_id)) WITH CHECK (private.can_manage_trip(trip_id));
CREATE POLICY trip_people_delete ON public.trip_people FOR DELETE TO authenticated USING (
  private.can_manage_trip(trip_id) OR person_id IN (SELECT private.my_person_ids()));   -- or take yourself off

CREATE POLICY trip_organizers_select ON public.trip_organizers FOR SELECT TO authenticated
  USING (trip_id IN (SELECT private.my_trip_ids()));
CREATE POLICY trip_organizers_insert ON public.trip_organizers FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_trip(trip_id));
CREATE POLICY trip_organizers_delete ON public.trip_organizers FOR DELETE TO authenticated
  USING (private.can_manage_trip(trip_id));

-- competitions: the tile to its people; what is inside once it is open, or to anyone with a job in it.
-- Made only by create_competition (B14); there is no INSERT grant.
CREATE POLICY competitions_select ON public.competitions FOR SELECT TO authenticated
  USING (id IN (SELECT private.my_competition_ids()));
CREATE POLICY competitions_update ON public.competitions FOR UPDATE TO authenticated
  USING (private.can_manage_competition(id)) WITH CHECK (private.can_manage_competition(id));

CREATE POLICY competition_stages_select ON public.competition_stages FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY competition_stages_insert ON public.competition_stages FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_stages_update ON public.competition_stages FOR UPDATE TO authenticated
  USING (private.can_manage_competition(competition_id)) WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_stages_delete ON public.competition_stages FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

CREATE POLICY competition_people_select ON public.competition_people FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY competition_people_insert ON public.competition_people FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_people_delete ON public.competition_people FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

-- Names in Who's in: seen with the inside of the competition; written by its organizers only. A name that is
-- seated in a game, or was on a team when a game finished, can't be removed: name_in_use (B12) says so, and
-- says what to do, where a policy could only return nothing.
CREATE POLICY competition_names_select ON public.competition_names FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY competition_names_insert ON public.competition_names FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_names_update ON public.competition_names FOR UPDATE TO authenticated
  USING (private.can_manage_competition(competition_id)) WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_names_delete ON public.competition_names FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

CREATE POLICY competition_organizers_select ON public.competition_organizers FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY competition_organizers_insert ON public.competition_organizers FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY competition_organizers_delete ON public.competition_organizers FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

CREATE POLICY teams_select ON public.teams FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY teams_insert ON public.teams FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY teams_update ON public.teams FOR UPDATE TO authenticated
  USING (private.can_manage_competition(competition_id)) WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY teams_delete ON public.teams FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

CREATE POLICY team_members_select ON public.team_members FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));
CREATE POLICY team_members_insert ON public.team_members FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY team_members_update ON public.team_members FOR UPDATE TO authenticated
  USING (private.can_manage_competition(competition_id)) WITH CHECK (private.can_manage_competition(competition_id));
CREATE POLICY team_members_delete ON public.team_members FOR DELETE TO authenticated
  USING (private.can_manage_competition(competition_id));

CREATE POLICY competition_standings_select ON public.competition_standings FOR SELECT TO authenticated
  USING (competition_id IN (SELECT private.my_open_competition_ids()));

-- courses: global facts. USING (true) gets no help from #26's coupling, so there is no UPDATE policy at all.
CREATE POLICY courses_select ON public.courses FOR SELECT TO authenticated USING (true);
CREATE POLICY courses_insert ON public.courses FOR INSERT TO authenticated WITH CHECK (true);

-- games: the one visibility answer. Who may add one depends on its home, and the crew must not be archived.
-- INSERT … RETURNING fails here for a client (CLAUDE.md #4): the new row's id is not in visible_game_ids()
-- until the statement ends. The client sends the id (it is in the INSERT grant), inserts with no RETURNING
-- (`Prefer: return=minimal`), then selects. The same holds for every table whose SELECT policy reads a set.
CREATE POLICY games_select ON public.games FOR SELECT TO authenticated
  USING (id IN (SELECT private.visible_game_ids()));
CREATE POLICY games_insert ON public.games FOR INSERT TO authenticated WITH CHECK (
  (crew_id IS NULL AND owner_account_id = (SELECT auth.uid()))
  OR (crew_id IN (SELECT private.my_active_crew_ids()) AND (
        (competition_id IS NOT NULL AND private.can_manage_competition(competition_id))
     OR (competition_id IS NULL AND trip_id IS NOT NULL AND trip_id IN (SELECT private.my_trip_ids()))  -- anyone on the trip (ruled 20 Dec)
     OR (competition_id IS NULL AND trip_id IS NULL))));
CREATE POLICY games_update ON public.games FOR UPDATE TO authenticated
  USING (private.can_manage_game_row(id, crew_id, trip_id, competition_id, owner_account_id))
  WITH CHECK (private.can_manage_game_row(id, crew_id, trip_id, competition_id, owner_account_id));
-- Set up by whoever runs the game.
CREATE POLICY play_groups_select ON public.play_groups FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY play_groups_insert ON public.play_groups FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY play_groups_update ON public.play_groups FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY play_groups_delete ON public.play_groups FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY game_players_select ON public.game_players FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY game_players_insert ON public.game_players FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_players_update ON public.game_players FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_players_delete ON public.game_players FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY game_organizers_select ON public.game_organizers FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY game_organizers_insert ON public.game_organizers FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_organizers_delete ON public.game_organizers FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY game_matches_select ON public.game_matches FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY game_matches_insert ON public.game_matches FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_matches_update ON public.game_matches FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_matches_delete ON public.game_matches FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY game_credited_roster_select ON public.game_credited_roster FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));

CREATE POLICY game_results_select ON public.game_results FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY game_results_insert ON public.game_results FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_results_update ON public.game_results FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY game_results_delete ON public.game_results FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY game_recredits_select ON public.game_recredits FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));

-- Scored by whoever may enter that unit.
CREATE POLICY score_entries_select ON public.score_entries FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY score_entries_insert ON public.score_entries FOR INSERT TO authenticated
  WITH CHECK (private.can_score(game_id, player_id, play_group_id));
CREATE POLICY score_entries_update ON public.score_entries FOR UPDATE TO authenticated
  USING (private.can_score(game_id, player_id, play_group_id))
  WITH CHECK (private.can_score(game_id, player_id, play_group_id));
CREATE POLICY score_entries_delete ON public.score_entries FOR DELETE TO authenticated
  USING (private.can_score(game_id, player_id, play_group_id));

CREATE POLICY match_hole_outcomes_select ON public.match_hole_outcomes FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY match_hole_outcomes_insert ON public.match_hole_outcomes FOR INSERT TO authenticated
  WITH CHECK (private.can_score_match(game_id, match_id));
CREATE POLICY match_hole_outcomes_update ON public.match_hole_outcomes FOR UPDATE TO authenticated
  USING (private.can_score_match(game_id, match_id)) WITH CHECK (private.can_score_match(game_id, match_id));
CREATE POLICY match_hole_outcomes_delete ON public.match_hole_outcomes FOR DELETE TO authenticated
  USING (private.can_score_match(game_id, match_id));

CREATE POLICY skins_hole_outcomes_select ON public.skins_hole_outcomes FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY skins_hole_outcomes_insert ON public.skins_hole_outcomes FOR INSERT TO authenticated
  WITH CHECK (private.can_score_grouping(game_id, grouping_id));
CREATE POLICY skins_hole_outcomes_update ON public.skins_hole_outcomes FOR UPDATE TO authenticated
  USING (private.can_score_grouping(game_id, grouping_id)) WITH CHECK (private.can_score_grouping(game_id, grouping_id));
CREATE POLICY skins_hole_outcomes_delete ON public.skins_hole_outcomes FOR DELETE TO authenticated
  USING (private.can_score_grouping(game_id, grouping_id));

-- pick'em and bracket: set up and run by whoever runs the game.
CREATE POLICY pickem_games_select ON public.pickem_games FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY pickem_games_insert ON public.pickem_games FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY pickem_games_update ON public.pickem_games FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY pickem_games_delete ON public.pickem_games FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

-- The slate is hidden from players until picks open, as in v1 (migration 146).
CREATE POLICY pickem_slate_games_select ON public.pickem_slate_games FOR SELECT TO authenticated USING (
  game_id IN (SELECT private.visible_game_ids())
  AND (game_id IN (SELECT pg.game_id FROM public.pickem_games pg WHERE pg.picks_opened_at IS NOT NULL)
       OR private.can_manage_game(game_id)));
CREATE POLICY pickem_slate_games_insert ON public.pickem_slate_games FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY pickem_slate_games_update ON public.pickem_slate_games FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY pickem_slate_games_delete ON public.pickem_slate_games FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

-- A sheet: whoever may fill it in, and everyone once picks have closed. Written only while they are open.
CREATE POLICY pickem_picks_select ON public.pickem_picks FOR SELECT TO authenticated USING (
  game_id IN (SELECT private.visible_game_ids())
  AND (game_id IN (SELECT private.revealed_pickem_game_ids()) OR private.can_pick_for(game_id, player_id)));
CREATE POLICY pickem_picks_insert ON public.pickem_picks FOR INSERT TO authenticated
  WITH CHECK (private.pickem_picks_open(game_id) AND private.can_pick_for(game_id, player_id));
CREATE POLICY pickem_picks_update ON public.pickem_picks FOR UPDATE TO authenticated
  USING (private.pickem_picks_open(game_id) AND private.can_pick_for(game_id, player_id))
  WITH CHECK (private.pickem_picks_open(game_id) AND private.can_pick_for(game_id, player_id));
CREATE POLICY pickem_picks_delete ON public.pickem_picks FOR DELETE TO authenticated
  USING (private.pickem_picks_open(game_id) AND private.can_pick_for(game_id, player_id));

CREATE POLICY bracket_entrants_select ON public.bracket_entrants FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY bracket_entrants_insert ON public.bracket_entrants FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY bracket_entrants_update ON public.bracket_entrants FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY bracket_entrants_delete ON public.bracket_entrants FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY bracket_entrant_members_select ON public.bracket_entrant_members FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY bracket_entrant_members_insert ON public.bracket_entrant_members FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY bracket_entrant_members_delete ON public.bracket_entrant_members FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

CREATE POLICY bracket_matches_select ON public.bracket_matches FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));
CREATE POLICY bracket_matches_insert ON public.bracket_matches FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY bracket_matches_update ON public.bracket_matches FOR UPDATE TO authenticated
  USING (private.can_manage_game(game_id)) WITH CHECK (private.can_manage_game(game_id));
CREATE POLICY bracket_matches_delete ON public.bracket_matches FOR DELETE TO authenticated
  USING (private.can_manage_game(game_id));

-- How many calls are left today; every login may see it, as in v1.
CREATE POLICY api_usage_daily_select ON public.api_usage_daily FOR SELECT TO authenticated USING (true);

-- invites: admins of the crew. The invite page reads one through invite_preview (B14), by token.
CREATE POLICY invites_select ON public.invites FOR SELECT TO authenticated USING (private.is_crew_admin(crew_id));
-- Only admins invite, and only to the crew (D45 (4)).
CREATE POLICY invites_insert ON public.invites FOR INSERT TO authenticated WITH CHECK (private.is_crew_admin(crew_id));
CREATE POLICY invites_update ON public.invites FOR UPDATE TO authenticated
  USING (private.is_crew_admin(crew_id)) WITH CHECK (private.is_crew_admin(crew_id));
CREATE POLICY invites_delete ON public.invites FOR DELETE TO authenticated USING (private.is_crew_admin(crew_id));

CREATE POLICY home_items_select ON public.home_items FOR SELECT TO authenticated
  USING (account_id = (SELECT auth.uid()));

CREATE POLICY push_subscriptions_select ON public.push_subscriptions FOR SELECT TO authenticated
  USING (account_id = (SELECT auth.uid()));
CREATE POLICY push_subscriptions_delete ON public.push_subscriptions FOR DELETE TO authenticated
  USING (account_id = (SELECT auth.uid()));
-- ── updated_at ─────────────────────────────────────────────────────────────
CREATE FUNCTION private.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
CREATE TRIGGER touch BEFORE UPDATE ON public.accounts     FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON public.crews        FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON public.people       FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON public.trips        FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON public.competitions FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON public.games        FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

-- ── accounts ───────────────────────────────────────────────────────────────
-- A new login gets its account row and nothing else. Nothing is linked by email (D38): a pending person
-- becomes a member only through accept_invite.
CREATE FUNCTION private.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.accounts (id, display_name)
  VALUES (NEW.id, COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
                           NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), 'Player'));
  INSERT INTO public.account_settings (account_id) VALUES (NEW.id);
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();

-- Deleting a login leaves each of its people in place, by name (D20 corrected; v1's migration 132).
CREATE FUNCTION private.detach_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.people
     SET account_id = NULL, state = 'former', role = 'member', left_at = now()
   WHERE account_id = OLD.id;
  RETURN OLD;
END; $$;
CREATE TRIGGER detach_people BEFORE DELETE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION private.detach_account();

-- ── people ─────────────────────────────────────────────────────────────────
-- The last admin can't leave (D16). Checked at commit, so "promote, then demote" works in one transaction,
-- and it binds the service role and fixtures too.
CREATE FUNCTION private.keep_one_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid := COALESCE(OLD.crew_id, NEW.crew_id);
BEGIN
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = v_crew)
     AND EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = v_crew AND p.state = 'member')
     AND NOT EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = v_crew AND p.state = 'member' AND p.role = 'admin')
  THEN
    RAISE EXCEPTION 'crew % would have no admin', v_crew USING ERRCODE = '55000', HINT = 'last_admin';
  END IF;
  RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER keep_one_admin AFTER UPDATE OF role, state, account_id OR DELETE ON public.people
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.keep_one_admin();

-- Only an admin changes a role. (A policy can't tell which column changed; with people_update_self beside
-- the admins' policy, a member could otherwise make themselves admin.)
CREATE FUNCTION private.people_role_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND (SELECT auth.uid()) IS NOT NULL
     AND NOT private.is_crew_admin(OLD.crew_id) THEN
    RAISE EXCEPTION 'only an admin changes a role' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER role_guard BEFORE UPDATE OF role ON public.people
  FOR EACH ROW EXECUTE FUNCTION private.people_role_guard();

-- A person in a crew has an email (D46): an invited person, and a Suggested one with no login, always has a
-- person_contacts row. Checked at commit, so the functions that write both rows, or swap an email for a
-- login, can do it in either order.
CREATE FUNCTION private.keep_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid;
BEGIN
  IF TG_TABLE_NAME = 'people' THEN v_person := NEW.id; ELSE v_person := OLD.person_id; END IF;
  IF EXISTS (SELECT 1 FROM public.people p
              WHERE p.id = v_person
                AND (p.state = 'pending' OR (p.state = 'suggested' AND p.account_id IS NULL))
                AND NOT EXISTS (SELECT 1 FROM public.person_contacts c WHERE c.person_id = p.id)) THEN
    RAISE EXCEPTION 'a person in a crew has an email' USING ERRCODE = '55000', HINT = 'person_needs_email';
  END IF;
  RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER keep_email AFTER INSERT OR UPDATE OF state, account_id ON public.people
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.keep_email();
CREATE CONSTRAINT TRIGGER keep_email AFTER DELETE ON public.person_contacts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.keep_email();

-- An email is stored trimmed and lower-cased, and a bad one is refused in words, not as a CHECK violation
-- that prints the row (the CHECK stays as the backstop).
-- Is this address already someone in the crew: an invited person's, or a member's sign-in address? Members
-- have no person_contacts row (their email is on auth.users), so both places are read. Called only by the
-- admin's functions below; granted to nobody, because it answers about an address, not about the caller.
CREATE FUNCTION private.email_in_crew(p_crew_id uuid, p_email text, p_except_person uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.person_contacts c
                  WHERE c.crew_id = p_crew_id AND c.email = lower(btrim(p_email)) AND NOT c.is_suggestion
                    AND c.person_id IS DISTINCT FROM p_except_person)
      OR EXISTS (SELECT 1 FROM public.people p JOIN auth.users u ON u.id = p.account_id
                  WHERE p.crew_id = p_crew_id AND lower(u.email) = lower(btrim(p_email))
                    AND p.id IS DISTINCT FROM p_except_person);
$$;

-- An email is stored trimmed and lower-cased. A bad one, and one that is already someone in the crew, are
-- refused in words that say what to do, not as a CHECK or key violation that prints the row (those stay as
-- the backstop). This is the one place an admin's add, an admin's correction and an approval all pass.
-- A suggestion is not checked for "already here" (see person_contacts).
CREATE FUNCTION private.contact_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.email := lower(btrim(NEW.email));
  IF NEW.email IS NULL OR NEW.email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' THEN
    RAISE EXCEPTION 'that is not an email address; check it and enter it again'
      USING ERRCODE = '55000', HINT = 'email_invalid';
  END IF;
  IF NOT NEW.is_suggestion AND private.email_in_crew(NEW.crew_id, NEW.email, NEW.person_id) THEN
    RAISE EXCEPTION 'someone in this crew already has that email; use a different one, or remove (or decline) one of the two'
      USING ERRCODE = '55000', HINT = 'email_in_crew';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER contact_email BEFORE INSERT OR UPDATE OF email, is_suggestion ON public.person_contacts
  FOR EACH ROW EXECUTE FUNCTION private.contact_email();

-- A name that has played stays (D46 (4)). The organizer is told why, and what to do instead.
CREATE FUNCTION private.name_in_use() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RETURN OLD; END IF;       -- a purge takes everything
  IF EXISTS (SELECT 1 FROM public.game_players gp WHERE gp.competition_name_id = OLD.id) THEN
    RAISE EXCEPTION 'this name is seated in a game; take it out of the game first, or rename it'
      USING ERRCODE = '55000', HINT = 'name_seated';
  END IF;
  IF EXISTS (SELECT 1 FROM public.game_credited_roster r WHERE r.competition_name_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.game_recredits r WHERE r.competition_name_id = OLD.id) THEN
    RAISE EXCEPTION 'this name was on a team when a game finished; it stays for that result. Rename it instead'
      USING ERRCODE = '55000', HINT = 'name_has_results';
  END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER name_in_use BEFORE DELETE ON public.competition_names
  FOR EACH ROW EXECUTE FUNCTION private.name_in_use();

-- A crew that loses its last member is deleted: the same soft delete, purged 30 days later (ruled, D46).
CREATE FUNCTION private.crew_last_member() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.state = 'member' AND NOT EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = OLD.crew_id AND p.state = 'member') THEN
    UPDATE public.crews SET deleted_at = now() WHERE id = OLD.crew_id AND deleted_at IS NULL;
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER last_member AFTER UPDATE OF state, account_id OR DELETE ON public.people
  FOR EACH ROW EXECUTE FUNCTION private.crew_last_member();

-- ── competitions ───────────────────────────────────────────────────────────
-- crew_id never changes. trip_id is set when the row is made and can only be nulled (D41). Nulling it copies
-- the trip's invited people into competition_people and takes the competition's games off the trip, so the same
-- people see the same things and nothing else has to be written.
CREATE FUNCTION private.competition_home_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.crew_id IS DISTINCT FROM OLD.crew_id THEN
    RAISE EXCEPTION 'a competition does not change crew' USING ERRCODE = '55000';
  END IF;
  IF NEW.trip_id IS DISTINCT FROM OLD.trip_id THEN
    IF NEW.trip_id IS NOT NULL THEN
      RAISE EXCEPTION 'a competition is linked to a trip only when it is made' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.competition_people (competition_id, person_id, crew_id)
    SELECT OLD.id, tp.person_id, tp.crew_id
      FROM public.trip_people tp JOIN public.people p ON p.id = tp.person_id
     WHERE tp.trip_id = OLD.trip_id AND tp.invited_at IS NOT NULL       -- a draft stays out (D27 (5))
       AND p.left_at IS NULL AND p.state <> 'suggested'                 -- whoever person_fits would refuse: a past
    ON CONFLICT DO NOTHING;                                             -- trip has people who have since left
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER home_guard BEFORE UPDATE OF crew_id, trip_id ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION private.competition_home_guard();

CREATE FUNCTION private.competition_detach_games() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.signal_on('detaching_competition', NEW.id);
  UPDATE public.games SET trip_id = NULL WHERE competition_id = NEW.id AND trip_id IS NOT NULL;
  PERFORM private.signal_off('detaching_competition', NEW.id);
  RETURN NULL;
END; $$;
CREATE TRIGGER detach_games AFTER UPDATE OF trip_id ON public.competitions
  FOR EACH ROW WHEN (OLD.trip_id IS NOT NULL AND NEW.trip_id IS NULL)
  EXECUTE FUNCTION private.competition_detach_games();

-- Who's in is for a competition outside a trip.
CREATE FUNCTION private.competition_people_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT c.trip_id FROM public.competitions c WHERE c.id = NEW.competition_id) IS NOT NULL
     AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'a trip''s competition takes the trip''s people' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER pool_guard BEFORE INSERT ON public.competition_people
  FOR EACH ROW EXECUTE FUNCTION private.competition_people_guard();

-- A stage's kind fits its competition's (D29 (6), D34 (4)): a series is one series stage, a bracket is bracket
-- stages, a cup starts head to head or on standings. And it holds once a game in the stage has a result.
CREATE FUNCTION private.stage_kind_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_kind text; v_fits boolean;
BEGIN
  SELECT c.kind INTO v_kind FROM public.competitions c WHERE c.id = NEW.competition_id;
  v_fits := (CASE v_kind WHEN 'series'  THEN NEW.kind = 'series'
                         WHEN 'bracket' THEN NEW.kind = 'bracket'
                         ELSE NEW.kind IN ('head_to_head', 'standings')
                              OR (NEW.kind = 'bracket' AND NEW."position" > 1) END);
  IF NOT v_fits THEN
    RAISE EXCEPTION 'a % has no % stage here', v_kind, NEW.kind USING ERRCODE = '55000', HINT = 'stage_kind';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.kind IS DISTINCT FROM OLD.kind
     AND EXISTS (SELECT 1 FROM public.games g WHERE g.stage_id = OLD.id AND g.started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'how it is scored is set once a game has a score' USING ERRCODE = '55000', HINT = 'stage_started';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER kind_guard BEFORE INSERT OR UPDATE OF kind, position, competition_id ON public.competition_stages
  FOR EACH ROW EXECUTE FUNCTION private.stage_kind_guard();

-- A job or a seat goes to a person of the same crew who is in it now: a member or an invited person, not
-- Suggested, not someone who left.
-- (A trip may hold a Suggested person, D21; nothing else may.) The argument names the table's container.
CREATE FUNCTION private.person_fits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record; v_crew uuid; v_comp uuid; v_trip uuid;
BEGIN
  IF NEW.person_id IS NULL THEN RETURN NEW; END IF;       -- a team's name row: its key ties it to the competition
  SELECT x.crew_id, x.state, x.left_at INTO p FROM public.people x WHERE x.id = NEW.person_id;
  CASE TG_ARGV[0]
    WHEN 'trip'        THEN SELECT t.crew_id INTO v_crew FROM public.trips t WHERE t.id = NEW.trip_id;
    WHEN 'competition' THEN SELECT c.crew_id, c.id, c.trip_id INTO v_crew, v_comp, v_trip
                              FROM public.competitions c WHERE c.id = NEW.competition_id;
    WHEN 'game'        THEN SELECT g.crew_id INTO v_crew FROM public.games g WHERE g.id = NEW.game_id;
  END CASE;
  IF p.crew_id IS DISTINCT FROM v_crew THEN
    RAISE EXCEPTION 'that person is not in this crew' USING ERRCODE = '55000', HINT = 'person_other_crew';
  END IF;
  IF p.left_at IS NOT NULL OR (p.state = 'suggested' AND TG_TABLE_NAME <> 'trip_people') THEN
    RAISE EXCEPTION 'that person is not in the crew now' USING ERRCODE = '55000', HINT = 'person_not_current';
  END IF;
  -- A team is picked from the competition's people.
  IF TG_TABLE_NAME = 'team_members' AND NOT private.in_competition_pool(v_comp, v_trip, NEW.person_id)
     AND NOT EXISTS (SELECT 1 FROM public.trip_people tp WHERE tp.trip_id = v_trip AND tp.person_id = NEW.person_id) THEN
    RAISE EXCEPTION 'a team is picked from the competition''s people' USING ERRCODE = '55000', HINT = 'person_not_in_pool';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER person_fits BEFORE INSERT ON public.trip_people
  FOR EACH ROW EXECUTE FUNCTION private.person_fits('trip');
CREATE TRIGGER person_fits BEFORE INSERT ON public.competition_people
  FOR EACH ROW EXECUTE FUNCTION private.person_fits('competition');
CREATE TRIGGER person_fits BEFORE INSERT ON public.competition_organizers
  FOR EACH ROW EXECUTE FUNCTION private.person_fits('competition');
CREATE TRIGGER person_fits BEFORE INSERT OR UPDATE OF person_id, team_id ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION private.person_fits('competition');
CREATE TRIGGER person_fits BEFORE INSERT ON public.game_organizers
  FOR EACH ROW EXECUTE FUNCTION private.person_fits('game');

-- ── games ──────────────────────────────────────────────────────────────────
-- The creator is the caller's own person, never a value the client sent.
CREATE FUNCTION private.game_set_creator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN
    NEW.created_by := (SELECT p.id FROM public.people p
                        WHERE p.crew_id = NEW.crew_id AND p.account_id = (SELECT auth.uid()) AND p.state = 'member');
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER set_creator BEFORE INSERT ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.game_set_creator();

-- Whoever starts a game organizes it (D21).
CREATE FUNCTION private.game_creator_organizes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.game_organizers (game_id, person_id, granted_by)
    VALUES (NEW.id, NEW.created_by, NEW.created_by) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER creator_organizes AFTER INSERT ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.game_creator_organizes();

-- A game's home. A trip's game is in the trip's competition or in none (D41). A crew or trip never changes;
-- a no-crew game can be given a crew once (D32); a game changes competition or stage only before it has a
-- result, only by that competition's organizers, and only if its players are the competition's people.
CREATE FUNCTION private.game_home_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_comp_trip uuid;
BEGIN
  IF NEW.competition_id IS NOT NULL THEN
    SELECT c.trip_id INTO v_comp_trip FROM public.competitions c WHERE c.id = NEW.competition_id;
    IF v_comp_trip IS DISTINCT FROM NEW.trip_id THEN
      RAISE EXCEPTION 'a game and its competition are on the same trip, or on none' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.crew_id IS NOT NULL AND NEW.crew_id IS DISTINCT FROM OLD.crew_id THEN
      RAISE EXCEPTION 'a game does not change crew' USING ERRCODE = '55000';
    END IF;
    IF NEW.trip_id IS DISTINCT FROM OLD.trip_id
       AND NOT private.signaled('detaching_competition', NEW.competition_id) THEN
      RAISE EXCEPTION 'a game does not change trip' USING ERRCODE = '55000';
    END IF;
    IF (NEW.competition_id, NEW.stage_id) IS DISTINCT FROM (OLD.competition_id, OLD.stage_id) THEN
      IF OLD.started_at IS NOT NULL THEN
        RAISE EXCEPTION 'a game with a result stays where it counts' USING ERRCODE = '55000', HINT = 'game_started';
      END IF;
      -- What a policy cannot say, because it sees one row at a time: whether and where a game counts is the
      -- competition's call, on the way out and on the way in. A game's own organizer is not enough.
      -- (delete_competition has already decided who may delete; it says so for its own statement.)
      IF (SELECT auth.uid()) IS NOT NULL
         AND NOT private.signaled('deleting_competition', OLD.competition_id)
         AND ((OLD.competition_id IS NOT NULL AND NOT private.can_manage_competition(OLD.competition_id))
           OR (NEW.competition_id IS NOT NULL AND NOT private.can_manage_competition(NEW.competition_id))) THEN
        RAISE EXCEPTION 'not an organizer of this competition' USING ERRCODE = '42501';
      END IF;
    END IF;
    -- A typed name can't come into a competition, and a competition's name can't leave with a game.
    IF NEW.competition_id IS DISTINCT FROM OLD.competition_id THEN
      IF NEW.competition_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.game_players gp WHERE gp.game_id = NEW.id AND gp.name IS NOT NULL) THEN
        RAISE EXCEPTION 'a typed name here must be added to the competition first'
          USING ERRCODE = '55000', HINT = 'typed_name_in_competition';
      END IF;
      IF OLD.competition_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.game_players gp WHERE gp.game_id = NEW.id AND gp.competition_name_id IS NOT NULL) THEN
        RAISE EXCEPTION 'a competition''s name is seated in this game' USING ERRCODE = '55000', HINT = 'name_other_competition';
      END IF;
    END IF;
    -- Moving in: every player must already be one of the competition's people (game_player_in_pool checks a
    -- player being added; this checks the players already there).
    IF NEW.competition_id IS NOT NULL AND NEW.competition_id IS DISTINCT FROM OLD.competition_id
       AND EXISTS (SELECT 1 FROM public.game_players gp
                    WHERE gp.game_id = NEW.id AND gp.person_id IS NOT NULL
                      AND NOT private.in_competition_pool(NEW.competition_id, v_comp_trip, gp.person_id)
                      AND NOT EXISTS (SELECT 1 FROM public.trip_people tp
                                       WHERE tp.trip_id = v_comp_trip AND tp.person_id = gp.person_id)) THEN
      RAISE EXCEPTION 'a player here is not in that competition' USING ERRCODE = '55000', HINT = 'person_not_in_pool';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER home_guard BEFORE INSERT OR UPDATE OF crew_id, trip_id, competition_id, stage_id ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.game_home_guard();

-- ── the credited roster (rulings 15 to 17; v1's migration 203) ─────────────
-- The competition's teams as they stand at a game's FIRST finalize. Two rules, and both matter:
--
--   STAMPED ONLY BY FINISHING. The roster is copied when status becomes 'complete', by this trigger, and by
--   nothing else. Writing a result row does not stamp (draft 4 did, and one throwaway row on a pending game
--   froze an empty roster). Results written before the game completes get their credited team at completion;
--   results written after it (a correction) get it when they are inserted.
--
--   UNDONE ONLY IF THE GAME WAS NEVER REALLY FINISHED. The stamp is cleared when, and only when, all three
--   hold: the game is not complete, corrections are not open, and it holds no score, outcome, match result
--   or result row at all (private.game_is_blank). A correction is none of those: v1's lifecycle keeps a
--   correcting game at status 'complete' with corrections_open true (gameLifecycle.ts), and it has scores. So
--   a trade followed by a correction re-finalizes through the ORIGINAL roster, which is what the roster is
--   for, while "complete, then straight back to pending" on an empty game leaves nothing behind.
CREATE FUNCTION private.game_is_blank(p_game_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.score_entries s       WHERE s.game_id = p_game_id)
     AND NOT EXISTS (SELECT 1 FROM public.match_hole_outcomes m WHERE m.game_id = p_game_id)
     AND NOT EXISTS (SELECT 1 FROM public.skins_hole_outcomes k WHERE k.game_id = p_game_id)
     AND NOT EXISTS (SELECT 1 FROM public.game_matches gm       WHERE gm.game_id = p_game_id AND gm.result IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.pickem_slate_games ps WHERE ps.game_id = p_game_id AND ps.result IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.bracket_matches bm    WHERE bm.game_id = p_game_id AND bm.winner_entrant_id IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.game_results r        WHERE r.game_id = p_game_id);
$$;

-- Finishing a game starts it, if nothing else had (v1's game_started, migration 215), and credits it.
-- Un-finishing a blank game undoes all three stamps.
CREATE FUNCTION private.game_finish_stamps() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'complete' AND OLD.status IS DISTINCT FROM 'complete' THEN
    NEW.started_at  := COALESCE(NEW.started_at, now());
    NEW.finished_at := COALESCE(NEW.finished_at, now());
    IF NEW.competition_id IS NOT NULL THEN
      IF NEW.credited_at IS NULL THEN
        INSERT INTO public.game_credited_roster (game_id, person_id, competition_name_id, team_id)
        SELECT NEW.id, tm.person_id, tm.competition_name_id, tm.team_id FROM public.team_members tm
         WHERE tm.competition_id = NEW.competition_id
        ON CONFLICT DO NOTHING;
        NEW.credited_at := now();
      END IF;
      -- Results written before this moment had no roster to read.
      PERFORM private.signal_on('crediting_game', NEW.id);
      UPDATE public.game_results r SET credited_team_id = cr.team_id
        FROM public.game_players gp
        JOIN public.game_credited_roster cr ON cr.game_id = gp.game_id
         AND (cr.person_id = gp.person_id OR cr.competition_name_id = gp.competition_name_id)
       WHERE r.game_id = NEW.id AND r.credited_team_id IS NULL AND gp.id = r.player_id;
      PERFORM private.signal_off('crediting_game', NEW.id);
    END IF;
  ELSIF NEW.status <> 'complete' THEN
    NEW.finished_at := NULL;
    -- Judged on the NEW row whatever the old status was, and on corrections_open changes too: taking a game
    -- out of complete with corrections open, then closing them, must not leave an empty game credited.
    IF NOT NEW.corrections_open AND (NEW.credited_at IS NOT NULL OR NEW.started_at IS NOT NULL)
       AND private.game_is_blank(NEW.id) THEN
      DELETE FROM public.game_credited_roster WHERE game_id = NEW.id;
      NEW.credited_at := NULL;
      NEW.started_at  := NULL;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER finish_stamps BEFORE UPDATE OF status, corrections_open ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.game_finish_stamps();

-- A seat fits its game (D37, D46 (4)).
--   Outside a competition: a current person of the crew (and of the trip, on a trip), or a typed name.
--   In a competition: a Who's-in entry, a person in the pool or one of THIS competition's names. Never a
--   typed name, so every format sees the same kind of seat.
-- A seat's team is one of the game's competition's teams.
CREATE FUNCTION private.game_player_in_pool() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g record;
BEGIN
  SELECT gm.crew_id, gm.trip_id, gm.competition_id INTO g FROM public.games gm WHERE gm.id = NEW.game_id;
  IF NEW.team_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.teams t WHERE t.id = NEW.team_id AND t.competition_id = g.competition_id) THEN
    RAISE EXCEPTION 'that team is not in this game''s competition' USING ERRCODE = '55000';
  END IF;
  IF g.competition_id IS NOT NULL THEN
    -- (delete_competition turns its names into the games' own typed names as it lets the games go.)
    IF NEW.name IS NOT NULL AND NOT private.signaled('deleting_competition', g.competition_id) THEN
      RAISE EXCEPTION 'a competition game seats people and the competition''s names, not a typed name'
        USING ERRCODE = '55000', HINT = 'typed_name_in_competition';
    END IF;
    IF NEW.competition_name_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.competition_names cn
          WHERE cn.id = NEW.competition_name_id AND cn.competition_id = g.competition_id) THEN
      RAISE EXCEPTION 'that name is not in this game''s competition' USING ERRCODE = '55000', HINT = 'name_other_competition';
    END IF;
  ELSIF NEW.competition_name_id IS NOT NULL THEN
    RAISE EXCEPTION 'a competition''s name plays only in that competition''s games'
      USING ERRCODE = '55000', HINT = 'name_other_competition';
  END IF;
  IF NEW.person_id IS NULL THEN
    IF NEW.account_id IS NOT NULL AND g.crew_id IS NOT NULL THEN
      RAISE EXCEPTION 'a crew game''s players are people, not logins' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.person_id IS NOT DISTINCT FROM OLD.person_id THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.people p
                  WHERE p.id = NEW.person_id AND p.crew_id = g.crew_id
                    AND p.state <> 'suggested' AND p.left_at IS NULL) THEN
    RAISE EXCEPTION 'a player is a current person of the game''s crew' USING ERRCODE = '55000', HINT = 'person_not_current';
  END IF;
  IF g.trip_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.trip_people tp WHERE tp.trip_id = g.trip_id AND tp.person_id = NEW.person_id) THEN
    RAISE EXCEPTION 'a trip game''s players are on the trip' USING ERRCODE = '55000', HINT = 'person_not_in_pool';
  END IF;
  IF g.trip_id IS NULL AND g.competition_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.competition_people cp
        WHERE cp.competition_id = g.competition_id AND cp.person_id = NEW.person_id) THEN
    RAISE EXCEPTION 'a competition game''s players are in the competition' USING ERRCODE = '55000', HINT = 'person_not_in_pool';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER in_pool BEFORE INSERT OR UPDATE OF person_id, account_id, team_id, competition_name_id, name ON public.game_players
  FOR EACH ROW EXECUTE FUNCTION private.game_player_in_pool();

-- ── keys and authorship on game-scoped rows ────────────────────────────────
-- The columns named in the arguments never change after the row is made. (A grant can't say this for the
-- score tables: PostgREST's upsert needs UPDATE on every column it sends.)
CREATE FUNCTION private.keep_keys() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c text; o jsonb := to_jsonb(OLD); n jsonb := to_jsonb(NEW);
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF (o -> c) IS DISTINCT FROM (n -> c) THEN
      RAISE EXCEPTION '% does not change on %', c, TG_TABLE_NAME USING ERRCODE = '55000', HINT = 'key_changed';
    END IF;
  END LOOP;
  RETURN NEW;
END; $$;
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.score_entries FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id', 'player_id', 'play_group_id', 'unit_label');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.match_hole_outcomes FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id', 'match_id', 'hole_number');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.skins_hole_outcomes FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id', 'grouping_id', 'hole_number');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.game_results FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id', 'player_id', 'play_group_id', 'team_id', 'entrant_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.play_groups FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.game_matches FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.team_members FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'competition_id', 'person_id', 'competition_name_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.pickem_games FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('game_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.pickem_slate_games FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.pickem_picks FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id', 'slate_game_id', 'player_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.bracket_entrants FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id');
CREATE TRIGGER keep_keys BEFORE UPDATE ON public.bracket_matches FOR EACH ROW
  EXECUTE FUNCTION private.keep_keys('id', 'game_id');

-- Who entered a score is the caller, never a value the client sent. (With no caller, the service role's
-- value stands: the move script writes history.)
CREATE FUNCTION private.set_submitter() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN
    NEW.submitted_by := (SELECT m.person_id FROM public.games g, private.me_in(g.crew_id) m WHERE g.id = NEW.game_id);
    NEW.submitted_at := now();
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER set_submitter BEFORE INSERT OR UPDATE ON public.score_entries
  FOR EACH ROW EXECUTE FUNCTION private.set_submitter();
CREATE TRIGGER set_submitter BEFORE INSERT OR UPDATE ON public.match_hole_outcomes
  FOR EACH ROW EXECUTE FUNCTION private.set_submitter();
CREATE TRIGGER set_submitter BEFORE INSERT OR UPDATE ON public.skins_hole_outcomes
  FOR EACH ROW EXECUTE FUNCTION private.set_submitter();

-- Who filled in a sheet: the same rule.
CREATE FUNCTION private.set_pick_enterer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN
    NEW.entered_by := (SELECT m.person_id FROM public.games g, private.me_in(g.crew_id) m WHERE g.id = NEW.game_id);
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER set_enterer BEFORE INSERT OR UPDATE ON public.pickem_picks
  FOR EACH ROW EXECUTE FUNCTION private.set_pick_enterer();

-- A result's credited team comes from the game's credited roster, never from the client. Afterwards only the
-- re-credit function changes it (it signals 'crediting_game' for its own statement, B1). Writing a result stamps
-- nothing: before the game completes there is no roster and the team stays null until completion fills it.
CREATE FUNCTION private.result_credit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.signaled('crediting_game', NEW.game_id) OR (SELECT auth.uid()) IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN NEW.credited_team_id := OLD.credited_team_id; RETURN NEW; END IF;
  NEW.credited_team_id := (SELECT r.team_id FROM public.game_players gp
                             JOIN public.game_credited_roster r ON r.game_id = gp.game_id
                              AND (r.person_id = gp.person_id OR r.competition_name_id = gp.competition_name_id)
                            WHERE gp.id = NEW.player_id);
  RETURN NEW;
END; $$;
CREATE TRIGGER result_credit BEFORE INSERT OR UPDATE ON public.game_results
  FOR EACH ROW EXECUTE FUNCTION private.result_credit();

-- ── started (P1-16) ────────────────────────────────────────────────────────
-- (= ANY (ARRAY(…)), here and in the triggers below, not a join: from about a hundred changed rows the planner
-- takes a join to need many games, and reads the whole games table to find the one.)
-- One statement, one UPDATE, however many rows it wrote. The first score also takes a pending game live
-- ("first score flips it"); v1 did that from the server with the service role, which a preview does not have.
CREATE FUNCTION private.mark_started() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.games g
     SET started_at = COALESCE(g.started_at, now()),
         status = CASE WHEN g.status = 'pending' THEN 'active' ELSE g.status END
   WHERE (g.started_at IS NULL OR g.status = 'pending') AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c));
  RETURN NULL;
END; $$;

-- When the last row that started a game is deleted and the game isn't complete, it is un-started. If it is
-- also not being corrected, its credit goes too: the same "never really finished" test as game_finish_stamps.
CREATE FUNCTION private.clear_started() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.game_credited_roster cr USING public.games g
   WHERE cr.game_id = g.id AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c))
     AND g.status <> 'complete' AND NOT g.corrections_open AND private.game_is_blank(g.id);
  UPDATE public.games g
     SET started_at = NULL,
         credited_at = CASE WHEN g.corrections_open THEN g.credited_at END
   WHERE (g.started_at IS NOT NULL OR g.credited_at IS NOT NULL) AND g.status <> 'complete'
     AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c))
     AND private.game_is_blank(g.id);
  RETURN NULL;
END; $$;

CREATE TRIGGER started AFTER INSERT ON public.score_entries
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started();
CREATE TRIGGER started AFTER INSERT ON public.match_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started();
CREATE TRIGGER started AFTER INSERT ON public.skins_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started();
CREATE TRIGGER unstarted AFTER DELETE ON public.score_entries
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted AFTER DELETE ON public.match_hole_outcomes
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted AFTER DELETE ON public.skins_hole_outcomes
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted AFTER DELETE ON public.game_results
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();

-- A match result entered by hand starts the game too. The argument names the column that holds the result.
CREATE FUNCTION private.mark_started_by_result() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.games g SET started_at = now()
   WHERE g.started_at IS NULL
     AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c WHERE (to_jsonb(c) ->> TG_ARGV[0]) IS NOT NULL));
  RETURN NULL;
END; $$;
CREATE TRIGGER started_ins AFTER INSERT ON public.game_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('result');
CREATE TRIGGER started_upd AFTER UPDATE ON public.game_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('result');
-- And clearing the last hand-entered result, or deleting the match, un-starts it.
CREATE TRIGGER unstarted_upd AFTER UPDATE ON public.game_matches
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted_del AFTER DELETE ON public.game_matches
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();

-- A slate result and a bracket winner start their games the same way (Appendix C, rule 7).
CREATE TRIGGER started_ins AFTER INSERT ON public.pickem_slate_games
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('result');
CREATE TRIGGER started_upd AFTER UPDATE ON public.pickem_slate_games
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('result');
CREATE TRIGGER unstarted_upd AFTER UPDATE ON public.pickem_slate_games
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted_del AFTER DELETE ON public.pickem_slate_games
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER started_ins AFTER INSERT ON public.bracket_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('winner_entrant_id');
CREATE TRIGGER started_upd AFTER UPDATE ON public.bracket_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.mark_started_by_result('winner_entrant_id');
CREATE TRIGGER unstarted_upd AFTER UPDATE ON public.bracket_matches
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();
CREATE TRIGGER unstarted_del AFTER DELETE ON public.bracket_matches
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.clear_started();

-- ── the event queue (P1-21) ────────────────────────────────────────────────
CREATE FUNCTION private.enqueue(p_kind text, p_payload jsonb, p_dedupe_key text DEFAULT NULL,
                                p_run_after timestamptz DEFAULT now()) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.events (kind, payload, dedupe_key, run_after)
  VALUES (p_kind, p_payload, p_dedupe_key, p_run_after)
  ON CONFLICT (kind, dedupe_key) WHERE status = 'queued' AND dedupe_key IS NOT NULL DO NOTHING;
$$;

-- The worker's claim: a bounded batch, skipping rows another worker holds; a claim older than five minutes
-- is taken again. Five attempts, then dead.
CREATE FUNCTION public.claim_events(p_limit integer DEFAULT 50) RETURNS SETOF public.events
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.events e
     SET status = CASE WHEN e.attempts >= 5 THEN 'dead' ELSE 'claimed' END,
         attempts = e.attempts + 1, claimed_at = now()
   WHERE e.id IN (SELECT x.id FROM public.events x
                   WHERE (x.status = 'queued' AND x.run_after <= now())
                      OR (x.status = 'claimed' AND x.claimed_at < now() - interval '5 minutes')
                   ORDER BY x.run_after, x.id LIMIT LEAST(p_limit, 200) FOR UPDATE SKIP LOCKED)
  RETURNING e.*;
$$;

-- Deleting a crew (D16, D27 (7)). The time is the database's: a client can set deleted_at or clear it, never
-- choose it, so nobody backdates a crew into an early purge. "Delete everything now" is delete_crew_now (B14).
CREATE FUNCTION private.crew_delete_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN NEW.deleted_at := COALESCE(OLD.deleted_at, now()); END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER delete_stamp BEFORE UPDATE OF deleted_at ON public.crews
  FOR EACH ROW EXECUTE FUNCTION private.crew_delete_stamp();

-- The purge is queued for 30 days later, keyed by the crew AND the moment it was deleted: delete, bring back,
-- delete again queues a second event, and the first finds nothing old enough and does nothing (purge_crew).
CREATE FUNCTION private.queue_crew_purge() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', NEW.id),
                          NEW.id::text || ':' || extract(epoch FROM NEW.deleted_at)::text,
                          NEW.deleted_at + interval '30 days');
  RETURN NULL;
END; $$;
CREATE TRIGGER queue_purge AFTER UPDATE OF deleted_at ON public.crews
  FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
  EXECUTE FUNCTION private.queue_crew_purge();

-- ── standings (P1-18) ──────────────────────────────────────────────────────
-- A change to a competition game's scores or results queues ONE compute per stage, however many rows and
-- however many scorers. The worker computes with the carried engine (never a second rollup in SQL) and
-- writes with write_standings (B14). Standings are stale exactly while a compute is queued or claimed.
CREATE FUNCTION private.queue_standings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('standings_compute',
                          jsonb_build_object('stageId', s.stage_id, 'competitionId', s.competition_id),
                          s.stage_id::text)
     FROM (SELECT DISTINCT g.stage_id, g.competition_id
             FROM public.games g
            WHERE g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c)) AND g.stage_id IS NOT NULL) s;
  RETURN NULL;
END; $$;

CREATE TRIGGER standings_ins AFTER INSERT ON public.score_entries
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.score_entries
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_del AFTER DELETE ON public.score_entries
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_ins AFTER INSERT ON public.match_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.match_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_del AFTER DELETE ON public.match_hole_outcomes
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_ins AFTER INSERT ON public.skins_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.skins_hole_outcomes
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_del AFTER DELETE ON public.skins_hole_outcomes
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_ins AFTER INSERT ON public.game_results
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.game_results
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_del AFTER DELETE ON public.game_results
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_ins AFTER INSERT ON public.game_recredits
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.pickem_slate_games
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_del AFTER DELETE ON public.pickem_slate_games
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.bracket_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings();

-- A game moving in or out of a stage, or changing status, changes the standings too.
CREATE FUNCTION private.queue_standings_for_game() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.stage_id IS NOT NULL THEN
    PERFORM private.enqueue('standings_compute',
      jsonb_build_object('stageId', OLD.stage_id, 'competitionId', OLD.competition_id), OLD.stage_id::text);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.stage_id IS NOT NULL THEN
    PERFORM private.enqueue('standings_compute',
      jsonb_build_object('stageId', NEW.stage_id, 'competitionId', NEW.competition_id), NEW.stage_id::text);
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER standings AFTER INSERT OR DELETE OR UPDATE OF stage_id, status, points_total, points_distribution
  ON public.games FOR EACH ROW EXECUTE FUNCTION private.queue_standings_for_game();

-- ── Home (P1-19) ───────────────────────────────────────────────────────────
-- Home lists what you are IN, so a change fans out to that thing's people, never to the crew.
-- Each sync rewrites one thing's rows and tells each account once.
CREATE FUNCTION private.home_notify(p_accounts uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a uuid;
BEGIN
  FOREACH a IN ARRAY COALESCE(p_accounts, '{}') LOOP
    PERFORM realtime.send(jsonb_build_object('kind', 'home'), 'changed', 'account:' || a, true);
  END LOOP;
EXCEPTION WHEN OTHERS THEN NULL;       -- a failed send never undoes the write
END; $$;

-- A game has a Home row only when it stands alone: in no competition and on no trip (D35 (5)).
CREATE FUNCTION private.home_sync_game(p_game_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_before uuid[]; v_after uuid[];
BEGIN
  IF p_game_id IS NULL THEN RETURN; END IF;
  WITH gone AS (DELETE FROM public.home_items WHERE game_id = p_game_id RETURNING account_id)
  SELECT array_agg(account_id) INTO v_before FROM gone;

  WITH put AS (
    INSERT INTO public.home_items (account_id, kind, game_id, crew_id, title, state, sort_at)
    SELECT DISTINCT who.account_id, 'game', g.id, g.crew_id, g.name, g.status,
           COALESCE(g.finished_at, g.started_at, g.created_at)
      FROM public.games g
      CROSS JOIN LATERAL (
        SELECT g.owner_account_id AS account_id WHERE g.owner_account_id IS NOT NULL
        UNION
        SELECT p.account_id FROM public.game_players gp JOIN public.people p ON p.id = gp.person_id
         WHERE gp.game_id = g.id AND p.state = 'member') who
     WHERE g.id = p_game_id AND g.trip_id IS NULL AND g.competition_id IS NULL AND g.status <> 'canceled'
    RETURNING account_id)
  SELECT array_agg(account_id) INTO v_after FROM put;

  PERFORM private.home_notify(ARRAY(SELECT DISTINCT unnest(COALESCE(v_before, '{}') || COALESCE(v_after, '{}'))));
END; $$;

-- A competition outside a trip: its people. On a trip, the trip's row stands for it.
CREATE FUNCTION private.home_sync_competition(p_competition_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_before uuid[]; v_after uuid[];
BEGIN
  IF p_competition_id IS NULL THEN RETURN; END IF;
  WITH gone AS (DELETE FROM public.home_items WHERE competition_id = p_competition_id RETURNING account_id)
  SELECT array_agg(account_id) INTO v_before FROM gone;

  WITH put AS (
    INSERT INTO public.home_items (account_id, kind, competition_id, crew_id, title, state, locked,
                                   starts_on, ends_on, sort_at)
    SELECT p.account_id, 'competition', c.id, c.crew_id, c.name, c.status, c.opened_at IS NULL,
           c.starts_on, c.ends_on, COALESCE(c.starts_on::timestamptz, c.created_at)
      FROM public.competitions c
      JOIN public.competition_people cp ON cp.competition_id = c.id
      JOIN public.people p ON p.id = cp.person_id AND p.state = 'member'
     WHERE c.id = p_competition_id AND c.trip_id IS NULL AND c.status <> 'canceled'
    RETURNING account_id)
  SELECT array_agg(account_id) INTO v_after FROM put;

  PERFORM private.home_notify(ARRAY(SELECT DISTINCT unnest(COALESCE(v_before, '{}') || COALESCE(v_after, '{}'))));
END; $$;

CREATE FUNCTION private.home_sync_trip(p_trip_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_before uuid[]; v_after uuid[];
BEGIN
  IF p_trip_id IS NULL THEN RETURN; END IF;
  WITH gone AS (DELETE FROM public.home_items WHERE trip_id = p_trip_id RETURNING account_id)
  SELECT array_agg(account_id) INTO v_before FROM gone;

  WITH put AS (
    INSERT INTO public.home_items (account_id, kind, trip_id, crew_id, title, state, starts_on, ends_on, sort_at)
    SELECT p.account_id, 'trip', t.id, t.crew_id, t.name,
           COALESCE((SELECT c.status FROM public.competitions c WHERE c.trip_id = t.id), 'trip'),
           t.start_date, t.end_date, COALESCE(t.start_date::timestamptz, t.created_at)
      FROM public.trips t
      JOIN public.trip_people tp ON tp.trip_id = t.id AND tp.invited_at IS NOT NULL
      JOIN public.people p ON p.id = tp.person_id AND p.state = 'member'
     WHERE t.id = p_trip_id
    RETURNING account_id)
  SELECT array_agg(account_id) INTO v_after FROM put;

  PERFORM private.home_notify(ARRAY(SELECT DISTINCT unnest(COALESCE(v_before, '{}') || COALESCE(v_after, '{}'))));
END; $$;

-- One trigger function; the argument says which thing the row belongs to.
CREATE FUNCTION private.home_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb := to_jsonb(COALESCE(NEW, OLD)); v_person uuid;
BEGIN
  CASE TG_ARGV[0]
    WHEN 'game'        THEN PERFORM private.home_sync_game((r ->> TG_ARGV[1])::uuid);
    WHEN 'competition' THEN PERFORM private.home_sync_competition((r ->> TG_ARGV[1])::uuid);
    WHEN 'trip'        THEN PERFORM private.home_sync_trip((r ->> TG_ARGV[1])::uuid);
    WHEN 'person'      THEN        -- joined, left, or the login changed: every thing this person is in
      v_person := (r ->> 'id')::uuid;
      PERFORM private.home_sync_game(gp.game_id) FROM public.game_players gp WHERE gp.person_id = v_person;
      PERFORM private.home_sync_competition(cp.competition_id) FROM public.competition_people cp WHERE cp.person_id = v_person;
      PERFORM private.home_sync_trip(tp.trip_id) FROM public.trip_people tp WHERE tp.person_id = v_person;
      IF TG_OP = 'UPDATE' AND OLD.account_id IS NOT NULL AND NEW.account_id IS DISTINCT FROM OLD.account_id THEN
        DELETE FROM public.home_items h WHERE h.account_id = OLD.account_id AND h.crew_id = OLD.crew_id;
        PERFORM private.home_notify(ARRAY[OLD.account_id]);
      END IF;
  END CASE;
  RETURN NULL;
END; $$;

CREATE TRIGGER home AFTER INSERT OR UPDATE OF status, name, trip_id, competition_id, crew_id, started_at, finished_at
  ON public.games FOR EACH ROW EXECUTE FUNCTION private.home_sync('game', 'id');
CREATE TRIGGER home AFTER INSERT OR DELETE OR UPDATE OF person_id ON public.game_players
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('game', 'game_id');
CREATE TRIGGER home AFTER INSERT OR UPDATE OF status, name, opened_at, starts_on, ends_on, trip_id
  ON public.competitions FOR EACH ROW EXECUTE FUNCTION private.home_sync('competition', 'id');
CREATE TRIGGER home AFTER INSERT OR DELETE ON public.competition_people
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('competition', 'competition_id');
CREATE TRIGGER home_trip AFTER INSERT OR DELETE OR UPDATE OF status ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('trip', 'trip_id');
CREATE TRIGGER home AFTER INSERT OR UPDATE OF name, start_date, end_date ON public.trips
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('trip', 'id');
CREATE TRIGGER home AFTER INSERT OR DELETE OR UPDATE OF invited_at ON public.trip_people
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('trip', 'trip_id');
CREATE TRIGGER home AFTER UPDATE OF account_id, state ON public.people
  FOR EACH ROW EXECUTE FUNCTION private.home_sync('person');
-- Who may join which topic. No INSERT policy exists, so no client can send on any of them.
CREATE POLICY pmdf_listen ON realtime.messages FOR SELECT TO authenticated
  USING (realtime.messages.extension = 'broadcast' AND (SELECT private.can_listen((SELECT realtime.topic()))));

-- Scores: one message per game per statement (P1-17). The cells themselves on a small write (D26).
CREATE FUNCTION private.broadcast_scores() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.game_id,
           CASE WHEN count(*) <= 40 THEN jsonb_agg(jsonb_build_object(
                  'playerId', c.player_id, 'playGroupId', c.play_group_id, 'unit', c.unit_label,
                  'value', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE c.value END)) END AS cells
      FROM changed c GROUP BY c.game_id
  LOOP
    PERFORM realtime.send(
      jsonb_build_object('gameId', r.game_id, 'kind', CASE WHEN r.cells IS NULL THEN 'refetch' ELSE 'scores' END,
                         'cells', r.cells),
      'changed', 'game:' || r.game_id, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;     -- a failed send never undoes the write
END; $$;
CREATE TRIGGER live_ins AFTER INSERT ON public.score_entries
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_scores();
CREATE TRIGGER live_upd AFTER UPDATE ON public.score_entries
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_scores();
CREATE TRIGGER live_del AFTER DELETE ON public.score_entries
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_scores();

-- Everything else on a game: one signal per game per statement, named by the trigger's argument.
-- 'outcomes' and 'results' are re-read through the one reconcile path; 'config' through configHash (#16).
CREATE FUNCTION private.broadcast_game_signal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid;
BEGIN
  FOR v_game IN SELECT DISTINCT c.game_id FROM changed c LOOP
    PERFORM realtime.send(jsonb_build_object('gameId', v_game, 'kind', TG_ARGV[0]),
                          'changed', 'game:' || v_game, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
      ('match_hole_outcomes', 'outcomes'), ('skins_hole_outcomes', 'outcomes'), ('game_results', 'results'),
      ('game_players', 'config'), ('play_groups', 'config'), ('game_organizers', 'config'),
      ('pickem_games', 'config'), ('pickem_slate_games', 'config'), ('bracket_entrants', 'config'),
      ('bracket_entrant_members', 'config'), ('bracket_matches', 'config')) AS v (tbl, kind)
  LOOP
    EXECUTE format('CREATE TRIGGER live_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal(%L)', t.tbl, t.kind);
    EXECUTE format('CREATE TRIGGER live_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal(%L)', t.tbl, t.kind);
    IF t.tbl NOT IN ('game_organizers', 'bracket_entrant_members',      -- never updated
                     'pickem_slate_games', 'bracket_matches') THEN      -- have their own, below
      EXECUTE format('CREATE TRIGGER live_upd AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
                      FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal(%L)', t.tbl, t.kind);
    END IF;
  END LOOP;
END $$;

-- Matches: a pairing changing is config; a result changing is data. Recomputing a match on every score must
-- not send every watcher off to check the config.
CREATE FUNCTION private.broadcast_matches() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.game_id,
           bool_or((to_jsonb(n) - 'status' - 'result' - 'margin') IS DISTINCT FROM
                   (to_jsonb(o) - 'status' - 'result' - 'margin')) AS config_changed,
           jsonb_agg(jsonb_build_object('matchId', n.id, 'status', n.status, 'result', n.result, 'margin', n.margin))
             FILTER (WHERE (n.status, n.result, n.margin) IS DISTINCT FROM (o.status, o.result, o.margin)) AS rows
      FROM changed n JOIN before o ON o.id = n.id GROUP BY n.game_id
  LOOP
    IF r.config_changed THEN
      PERFORM realtime.send(jsonb_build_object('gameId', r.game_id, 'kind', 'config'), 'changed', 'game:' || r.game_id, true);
    ELSIF r.rows IS NOT NULL THEN
      PERFORM realtime.send(jsonb_build_object('gameId', r.game_id, 'kind', 'matches', 'rows', r.rows),
                            'changed', 'game:' || r.game_id, true);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;
CREATE TRIGGER live_upd AFTER UPDATE ON public.game_matches
  REFERENCING OLD TABLE AS before NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_matches();
CREATE TRIGGER live_ins AFTER INSERT ON public.game_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal('config');
CREATE TRIGGER live_del AFTER DELETE ON public.game_matches
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal('config');

-- A slate row and a bracket match hold both: how the game is set up, and its results. The arguments name the
-- result columns; a change to one is 'outcomes', a change to anything else is 'config', and a statement that
-- did both sends both. Picks send nothing: before they are revealed, even "someone saved" is a hint.
CREATE FUNCTION private.broadcast_setup_or_outcome() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; v_results text[] := TG_ARGV;
BEGIN
  FOR r IN
    SELECT n.game_id,
           bool_or((to_jsonb(n) - v_results) IS DISTINCT FROM (to_jsonb(o) - v_results)) AS config,
           bool_or(EXISTS (SELECT 1 FROM unnest(v_results) c
                            WHERE (to_jsonb(n) -> c) IS DISTINCT FROM (to_jsonb(o) -> c))) AS outcomes
      FROM changed n JOIN before o ON o.id = n.id GROUP BY n.game_id
  LOOP
    IF r.config THEN
      PERFORM realtime.send(jsonb_build_object('gameId', r.game_id, 'kind', 'config'), 'changed', 'game:' || r.game_id, true);
    END IF;
    IF r.outcomes THEN
      PERFORM realtime.send(jsonb_build_object('gameId', r.game_id, 'kind', 'outcomes'), 'changed', 'game:' || r.game_id, true);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;
CREATE TRIGGER live_upd AFTER UPDATE ON public.pickem_slate_games
  REFERENCING OLD TABLE AS before NEW TABLE AS changed FOR EACH STATEMENT
  EXECUTE FUNCTION private.broadcast_setup_or_outcome('result', 'away_score', 'home_score', 'status');
CREATE TRIGGER live_upd AFTER UPDATE ON public.bracket_matches
  REFERENCING OLD TABLE AS before NEW TABLE AS changed FOR EACH STATEMENT
  EXECUTE FUNCTION private.broadcast_setup_or_outcome('winner_entrant_id', 'entrant_a_id', 'entrant_b_id');

-- The game row: lifecycle carries its values; any other change is a config signal. A change to started_at
-- alone sends nothing: the score message that caused it already went. (The first score of a pending game also
-- takes it live, which is a lifecycle message of its own: two facts, two messages, once per game.)
CREATE FUNCTION private.game_board_topic(g public.games) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN g.competition_id IS NOT NULL THEN 'competition:' || g.competition_id
              WHEN g.trip_id IS NULL AND g.crew_id IS NOT NULL THEN 'crew:' || g.crew_id END;
$$;

CREATE FUNCTION private.broadcast_game() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.games := COALESCE(NEW, OLD);
  v_payload jsonb;
  v_board text := private.game_board_topic(g);
  v_old_board text;
BEGIN
  v_payload := jsonb_build_object('gameId', g.id, 'kind', 'game',
    'status', g.status, 'scoringEnabled', g.scoring_enabled, 'correctionsOpen', g.corrections_open,
    'startedAt', g.started_at);

  IF TG_OP = 'UPDATE' THEN
    -- A game that moved (into or out of a competition, or off a trip with it) leaves one board and joins
    -- another: each board is told, with no more than its own listeners may read.
    v_old_board := private.game_board_topic(OLD);
    IF v_old_board IS DISTINCT FROM v_board THEN
      IF v_old_board IS NOT NULL THEN
        PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'game_removed'), 'changed', v_old_board, true);
      END IF;
      IF v_board IS NOT NULL THEN
        PERFORM realtime.send(v_payload || jsonb_build_object('kind', 'game_added'), 'changed', v_board, true);
      END IF;
      PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'config'), 'changed', 'game:' || g.id, true);
      RETURN NULL;
    END IF;
    IF NEW.status = OLD.status AND NEW.scoring_enabled = OLD.scoring_enabled
       AND NEW.corrections_open = OLD.corrections_open THEN
      IF (to_jsonb(NEW) - 'started_at' - 'updated_at' - 'finished_at')
         = (to_jsonb(OLD) - 'started_at' - 'updated_at' - 'finished_at') THEN
        RETURN NULL;
      END IF;
      PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'config'), 'changed', 'game:' || g.id, true);
      RETURN NULL;
    END IF;
  ELSE
    v_payload := v_payload || jsonb_build_object('kind', CASE TG_OP WHEN 'INSERT' THEN 'game_added' ELSE 'game_removed' END);
  END IF;

  PERFORM realtime.send(v_payload, 'changed', 'game:' || g.id, true);
  IF v_board IS NOT NULL THEN
    PERFORM realtime.send(v_payload, 'changed', v_board, true);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;
CREATE TRIGGER live AFTER INSERT OR UPDATE OR DELETE ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.broadcast_game();

-- Membership changed: a signal to the crew.
CREATE FUNCTION private.broadcast_people() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid;
BEGIN
  FOR v_crew IN SELECT DISTINCT c.crew_id FROM changed c LOOP
    PERFORM realtime.send(jsonb_build_object('crewId', v_crew, 'kind', 'people'), 'changed', 'crew:' || v_crew, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;
CREATE TRIGGER live_ins AFTER INSERT ON public.people
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_people();
CREATE TRIGGER live_upd AFTER UPDATE ON public.people
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_people();
CREATE TRIGGER live_del AFTER DELETE ON public.people
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_people();
-- A crew and its first admin, together.
CREATE FUNCTION public.create_crew(p_name text, p_color text DEFAULT 'default', p_mark text DEFAULT 'pmdf')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); v_crew uuid;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.crews (name, color, mark) VALUES (p_name, p_color, p_mark) RETURNING id INTO v_crew;
  INSERT INTO public.people (crew_id, account_id, name, state, role)
  SELECT v_crew, a.id, a.display_name, 'member', 'admin' FROM public.accounts a WHERE a.id = v_me;
  RETURN v_crew;
END; $$;

-- Anyone in a crew can start a trip, and organizes it (D21).
CREATE FUNCTION public.create_trip(p_crew_id uuid, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid; v_trip uuid;
BEGIN
  SELECT p.id INTO v_person FROM public.people p
   WHERE p.crew_id = p_crew_id AND p.id IN (SELECT private.my_person_ids())
     AND p_crew_id IN (SELECT private.my_active_crew_ids());
  IF v_person IS NULL THEN RAISE EXCEPTION 'not in this crew' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.trips (crew_id, name, created_by) VALUES (p_crew_id, p_name, v_person) RETURNING id INTO v_trip;
  INSERT INTO public.trip_people (trip_id, person_id, crew_id, invited_at) VALUES (v_trip, v_person, p_crew_id, now());
  INSERT INTO public.trip_organizers (trip_id, person_id, granted_by) VALUES (v_trip, v_person, v_person);
  RETURN v_trip;
END; $$;

-- A competition, its first stage, its maker as organizer and (outside a trip) as its first person.
CREATE FUNCTION public.create_competition(p_crew_id uuid, p_name text, p_kind text, p_stage_kind text,
                                          p_trip_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid; v_comp uuid;
BEGIN
  SELECT p.id INTO v_person FROM public.people p
   WHERE p.crew_id = p_crew_id AND p.id IN (SELECT private.my_person_ids())
     AND p_crew_id IN (SELECT private.my_active_crew_ids());
  IF v_person IS NULL THEN RAISE EXCEPTION 'not in this crew' USING ERRCODE = '42501'; END IF;
  IF p_trip_id IS NOT NULL AND NOT private.can_manage_trip(p_trip_id) THEN
    RAISE EXCEPTION 'not an organizer of this trip' USING ERRCODE = '42501';
  END IF;
  IF p_kind = 'bracket' THEN        -- in the set, not offered (Later-26)
    RAISE EXCEPTION 'brackets are not offered yet' USING ERRCODE = '55000', HINT = 'kind_not_offered';
  END IF;
  -- stage_kind_guard (B12) refuses a stage that does not fit the kind.
  INSERT INTO public.competitions (crew_id, trip_id, name, kind, created_by)
  VALUES (p_crew_id, p_trip_id, p_name, p_kind, v_person) RETURNING id INTO v_comp;
  INSERT INTO public.competition_stages (competition_id, position, kind) VALUES (v_comp, 1, p_stage_kind);
  INSERT INTO public.competition_organizers (competition_id, person_id, granted_by) VALUES (v_comp, v_person, v_person);
  IF p_trip_id IS NULL THEN
    INSERT INTO public.competition_people (competition_id, person_id, crew_id) VALUES (v_comp, v_person, p_crew_id);
  END IF;
  RETURN v_comp;
END; $$;

-- Deleting a competition. One with a result in it is canceled (status), never deleted, so no score goes with
-- it. A trip's competition leaves the trip its games, as Just for fun (D41); a crew competition's games go
-- with it through the foreign key, because left behind their audience would widen to the whole crew.
CREATE FUNCTION public.delete_competition(p_competition_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (private.can_manage_competition(p_competition_id)
          OR private.is_crew_admin((SELECT c.crew_id FROM public.competitions c WHERE c.id = p_competition_id))) THEN
    RAISE EXCEPTION 'not an organizer of this competition' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.games g WHERE g.competition_id = p_competition_id AND g.started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'a competition with a result is canceled, not deleted'
      USING ERRCODE = '55000', HINT = 'competition_started';
  END IF;
  -- An admin who is not in the competition may delete it (D45 (1)) and is not its organizer, so the guard on
  -- a game leaving a competition is told this statement is the delete.
  PERFORM private.signal_on('deleting_competition', p_competition_id);
  -- The trip keeps these games, so a name seated in one stays with that game as its own typed name.
  UPDATE public.game_players gp SET name = cn.name, competition_name_id = NULL, team_id = NULL
    FROM public.competition_names cn, public.games g
   WHERE cn.id = gp.competition_name_id AND g.id = gp.game_id
     AND g.competition_id = p_competition_id AND g.trip_id IS NOT NULL;
  UPDATE public.games SET competition_id = NULL, stage_id = NULL
   WHERE competition_id = p_competition_id AND trip_id IS NOT NULL;
  PERFORM private.signal_off('deleting_competition', p_competition_id);
  DELETE FROM public.competitions WHERE id = p_competition_id;
END; $$;

-- Deleting a trip or a game: the same rule as a competition. A result is never deleted by deleting what
-- holds it; the cascade on the keys is for a crew's purge only, and no client has DELETE on these tables.
CREATE FUNCTION public.delete_trip(p_trip_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (private.can_manage_trip(p_trip_id)        -- its organizers, or any admin of its crew (the Teams model)
          OR private.is_crew_admin((SELECT t.crew_id FROM public.trips t WHERE t.id = p_trip_id))) THEN
    RAISE EXCEPTION 'not an organizer of this trip' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.games g WHERE g.trip_id = p_trip_id AND g.started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'a trip with a played game is not deleted' USING ERRCODE = '55000', HINT = 'trip_started';
  END IF;
  DELETE FROM public.trips WHERE id = p_trip_id;
END; $$;

-- A game with no result: whoever runs it. A game with a result: outside a competition, whoever runs it
-- (Delete this game, on the finished game); inside one, the competition's organizers, since it changes the
-- standings.
CREATE FUNCTION public.delete_game(p_game_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g record;
BEGIN
  SELECT x.competition_id, x.started_at INTO g FROM public.games x WHERE x.id = p_game_id;
  IF NOT FOUND OR NOT private.can_manage_game(p_game_id) THEN
    RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501';
  END IF;
  IF g.started_at IS NOT NULL AND g.competition_id IS NOT NULL
     AND NOT private.can_manage_competition(g.competition_id) THEN
    RAISE EXCEPTION 'a played game in a competition is deleted by the competition''s organizers'
      USING ERRCODE = '42501', HINT = 'game_started';
  END IF;
  DELETE FROM public.games WHERE id = p_game_id;
END; $$;

-- "Delete everything now" (D27 (7)): an admin's explicit act, never a date typed into deleted_at.
CREATE FUNCTION public.delete_crew_now(p_crew_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.games WHERE crew_id = p_crew_id;
  DELETE FROM public.crews WHERE id = p_crew_id;
END; $$;

-- The worker's purge. It deletes only a crew that is deleted now and has been for 30 days, whatever event
-- brought it here. Games go first, then the crew and everything under it.
CREATE FUNCTION public.purge_crew(p_crew_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crews c
                  WHERE c.id = p_crew_id AND c.deleted_at <= now() - interval '30 days') THEN
    RETURN false;
  END IF;
  DELETE FROM public.games WHERE crew_id = p_crew_id;
  DELETE FROM public.crews WHERE id = p_crew_id;
  RETURN true;
END; $$;

-- A new person in the crew: a name and an email (D46). An admin adds them, invited-not-yet-joined; a member
-- suggests them and an admin approves (D21). There is no way to add a person with no email; someone with no
-- email plays as a name in one competition (competition_names) or one game.
CREATE FUNCTION public.add_person(p_crew_id uuid, p_name text, p_email text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid;
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) OR p_crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  -- contact_email (B12) refuses a bad address, and one that is already someone here: an invited person, or a
  -- member (whose address is their sign-in and has no row to collide with). It does not say who.
  INSERT INTO public.people (crew_id, name, state) VALUES (p_crew_id, btrim(p_name), 'pending') RETURNING id INTO v_person;
  INSERT INTO public.person_contacts (person_id, crew_id, email) VALUES (v_person, p_crew_id, p_email);
  RETURN v_person;
END; $$;

-- A member's suggestion always goes through, whatever the address: a refusal for "already here" would let a
-- member find out whose address is in the crew. The admin sees the duplicate on approving (review_suggested).
CREATE FUNCTION public.suggest_person(p_crew_id uuid, p_name text, p_email text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid; v_person uuid;
BEGIN
  SELECT m.person_id INTO v_me FROM private.me_in(p_crew_id) m;
  IF v_me IS NULL OR p_crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'not in this crew' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.people (crew_id, name, state, suggested_by)
  VALUES (p_crew_id, btrim(p_name), 'suggested', v_me) RETURNING id INTO v_person;
  INSERT INTO public.person_contacts (person_id, crew_id, email, is_suggestion) VALUES (v_person, p_crew_id, p_email, true);
  RETURN v_person;
END; $$;

-- This browser's push endpoint belongs to whoever is signed in on it now. Moving an endpoint that another
-- login holds takes proof that the request comes from the browser that subscribed: its two keys, which that
-- browser has and which no policy lets anyone read. Naming the endpoint alone moves nothing.
CREATE FUNCTION public.register_push(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); cur public.push_subscriptions;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO cur FROM public.push_subscriptions WHERE endpoint = p_endpoint FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.push_subscriptions (account_id, endpoint, p256dh, auth, user_agent)
    VALUES (v_me, p_endpoint, p_p256dh, p_auth, p_user_agent);
  ELSIF cur.account_id = v_me OR (cur.p256dh = p_p256dh AND cur.auth = p_auth) THEN
    UPDATE public.push_subscriptions
       SET account_id = v_me, p256dh = p_p256dh, auth = p_auth, user_agent = p_user_agent, last_seen_at = now()
     WHERE id = cur.id;
  ELSE
    RAISE EXCEPTION 'that subscription belongs to another browser' USING ERRCODE = '42501';
  END IF;
END; $$;

-- What an admin sees of the trips and competitions in their crew, whether or not they are in them: as a
-- Teams owner sees private channels under Manage team. A name, its kind, its dates and status, who organizes
-- it and who is in it, by name; nothing inside it. has_results says whether delete_trip /
-- delete_competition would refuse.
CREATE FUNCTION public.crew_events(p_crew_id uuid)
RETURNS TABLE (kind text, id uuid, name text, competition_kind text, status text, starts_on date, ends_on date,
               trip_id uuid, organizers text[], people text[], has_results boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT 'trip', t.id, t.name, NULL::text, NULL::text, t.start_date, t.end_date, NULL::uuid,
         ARRAY(SELECT p.name FROM public.trip_organizers o JOIN public.people p ON p.id = o.person_id
                WHERE o.trip_id = t.id ORDER BY p.name),
         ARRAY(SELECT p.name FROM public.trip_people tp JOIN public.people p ON p.id = tp.person_id
                WHERE tp.trip_id = t.id ORDER BY p.name),
         EXISTS (SELECT 1 FROM public.games g WHERE g.trip_id = t.id AND g.started_at IS NOT NULL)
    FROM public.trips t WHERE t.crew_id = p_crew_id
  UNION ALL
  SELECT 'competition', c.id, c.name, c.kind, c.status, c.starts_on, c.ends_on, c.trip_id,
         ARRAY(SELECT p.name FROM public.competition_organizers o JOIN public.people p ON p.id = o.person_id
                WHERE o.competition_id = c.id ORDER BY p.name),
         ARRAY(SELECT x.name FROM (
                  SELECT p.name FROM public.competition_people cp JOIN public.people p ON p.id = cp.person_id
                   WHERE cp.competition_id = c.id
                  UNION ALL
                  SELECT cn.name FROM public.competition_names cn WHERE cn.competition_id = c.id) x
                ORDER BY x.name),      -- on a trip: its names only; the trip's row lists its people
         EXISTS (SELECT 1 FROM public.games g WHERE g.competition_id = c.id AND g.started_at IS NOT NULL)
    FROM public.competitions c WHERE c.crew_id = p_crew_id;
END; $$;

-- What the invite page shows before anyone signs in. The token is the secret; it answers nothing else.
CREATE FUNCTION public.invite_preview(p_token uuid)
RETURNS TABLE (status text, kind text, crew_name text, crew_color text, crew_mark text, person_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN i.revoked_at IS NOT NULL OR c.deleted_at IS NOT NULL THEN 'not_valid'
              WHEN i.expires_at IS NOT NULL AND i.expires_at < now() THEN 'not_valid'
              WHEN i.max_uses IS NOT NULL AND i.uses >= i.max_uses THEN 'used'
              WHEN i.kind = 'person' AND p.account_id IS NOT NULL THEN 'used'
              WHEN i.kind = 'person' AND p.left_at IS NOT NULL THEN 'removed'
              ELSE 'ok' END,
         i.kind, c.name, c.color, c.mark, p.name
    FROM public.invites i
    JOIN public.crews c ON c.id = i.crew_id
    LEFT JOIN public.people p ON p.id = i.person_id
   WHERE i.token = p_token;
$$;

-- The Join tap (D38): the one way an account is attached to a person.
CREATE FUNCTION public.accept_invite(p_token uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); i public.invites; p public.people;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.invites WHERE token = p_token AND kind = 'person' FOR UPDATE;
  IF NOT FOUND OR i.revoked_at IS NOT NULL OR (i.expires_at IS NOT NULL AND i.expires_at < now())
     OR (i.max_uses IS NOT NULL AND i.uses >= i.max_uses) THEN
    RAISE EXCEPTION 'this invite is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = i.crew_id AND c.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this invite is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  SELECT * INTO p FROM public.people WHERE id = i.person_id FOR UPDATE;
  IF p.account_id IS NOT NULL OR p.left_at IS NOT NULL THEN
    RAISE EXCEPTION 'this invite was already used' USING ERRCODE = '55000', HINT = 'invite_used';
  END IF;
  IF EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = p.crew_id AND x.account_id = v_me) THEN
    RAISE EXCEPTION 'already in this crew' USING ERRCODE = '55000', HINT = 'already_in_crew';   -- D38 (4)
  END IF;
  DELETE FROM public.person_contacts WHERE person_id = p.id;
  UPDATE public.people SET account_id = v_me, state = 'member' WHERE id = p.id;
  -- Joining the crew invites them to no trip (D45 (4)): a draft trip row stays a draft until that trip's
  -- organizer invites them. Nothing here writes trip_people.
  UPDATE public.invites SET uses = uses + 1 WHERE id = i.id;
  RETURN p.crew_id;
END; $$;

-- The crew link asks to join (D28 (4), 14 Dec): a Suggested person an admin approves.
CREATE FUNCTION public.request_to_join(p_token uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); i public.invites; v_person uuid;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.invites WHERE token = p_token AND kind = 'crew_link' FOR UPDATE;
  IF NOT FOUND OR i.revoked_at IS NOT NULL OR (i.expires_at IS NOT NULL AND i.expires_at < now())
     OR (i.max_uses IS NOT NULL AND i.uses >= i.max_uses)
     OR EXISTS (SELECT 1 FROM public.crews c
                 WHERE c.id = i.crew_id AND (c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'this link is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  SELECT x.id INTO v_person FROM public.people x WHERE x.crew_id = i.crew_id AND x.account_id = v_me;
  IF v_person IS NULL THEN
    INSERT INTO public.people (crew_id, account_id, name, state)
    SELECT i.crew_id, a.id, a.display_name, 'suggested' FROM public.accounts a WHERE a.id = v_me
    RETURNING id INTO v_person;
    UPDATE public.invites SET uses = uses + 1 WHERE id = i.id;
  END IF;
  RETURN v_person;
END; $$;

-- An admin approves or declines a Suggested person (D21). Declined people drop off.
CREATE FUNCTION public.review_suggested(p_person_id uuid, p_approve boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id AND state = 'suggested' FOR UPDATE;
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF NOT p_approve THEN
    DELETE FROM public.people WHERE id = p_person_id;
  ELSE
    -- This is where a suggested address that is already someone here is found: contact_email (B12) refuses
    -- the next line, and the admin is told. Declining removes the suggestion.
    UPDATE public.person_contacts SET is_suggestion = false WHERE person_id = p.id;
    UPDATE public.people
       SET state = CASE WHEN p.account_id IS NOT NULL THEN 'member' ELSE 'pending' END
     WHERE id = p_person_id;        -- approving invites them to no trip (D27 (5))
  END IF;
END; $$;

-- Leave, or be removed by an admin (D16, D46 (2), (6)).
--   A member: the login comes off and they stay by name on their results ('former'). The crew's games leave
--   that login's history and every job they held stops granting. They come off trips that haven't ended.
--   An invited person with results: the same, by name, with the email gone.
--   An invited or Suggested person with no results: deleted. That is how an admin removes a wrong entry.
CREATE FUNCTION public.remove_person(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_has_results boolean;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;
  IF NOT FOUND OR p.state = 'former'
     OR NOT (private.is_crew_admin(p.crew_id) OR COALESCE(p.account_id = (SELECT auth.uid()), false)) THEN
    -- (COALESCE: a person with no login has a NULL account_id, and NOT (false OR NULL) is not true. Without it
    -- any member could remove any invited person; found by a check in draft 10.)
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  v_has_results := EXISTS (SELECT 1 FROM public.game_players x WHERE x.person_id = p.id)
                OR EXISTS (SELECT 1 FROM public.game_credited_roster x WHERE x.person_id = p.id)
                OR EXISTS (SELECT 1 FROM public.game_recredits x WHERE x.person_id = p.id);
  IF p.state <> 'member' AND NOT v_has_results THEN
    DELETE FROM public.people WHERE id = p.id;          -- everything that hangs off them goes by cascade
    RETURN;
  END IF;
  DELETE FROM public.trip_people tp USING public.trips t
   WHERE tp.person_id = p.id AND t.id = tp.trip_id AND (t.end_date IS NULL OR t.end_date >= current_date);
  DELETE FROM public.competition_organizers WHERE person_id = p.id;
  DELETE FROM public.game_organizers WHERE person_id = p.id;
  UPDATE public.team_members SET is_captain = false WHERE person_id = p.id;
  DELETE FROM public.person_contacts WHERE person_id = p.id;
  DELETE FROM public.invites WHERE person_id = p.id;
  UPDATE public.people
     SET account_id = NULL, state = 'former', role = 'member', left_at = now()
   WHERE id = p.id;                               -- keep_one_admin refuses this for the last admin, at commit
END; $$;

-- The worker's write (P1-18). The rows come from the carried engine. Service role only: a client that could
-- call this could write any standings it liked.
CREATE FUNCTION public.write_standings(p_stage_id uuid, p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_comp uuid;
BEGIN
  SELECT s.competition_id INTO v_comp FROM public.competition_stages s WHERE s.id = p_stage_id FOR UPDATE;
  IF v_comp IS NULL THEN RETURN; END IF;
  DELETE FROM public.competition_standings WHERE stage_id = p_stage_id;
  INSERT INTO public.competition_standings (stage_id, competition_id, team_id, person_id, competition_name_id,
                                            position, tied, points, projected_points, detail)
  SELECT p_stage_id, v_comp, r.team_id, r.person_id, r.competition_name_id, r.position, COALESCE(r.tied, false),
         COALESCE(r.points, 0), r.projected_points, COALESCE(r.detail, '{}'::jsonb)
    FROM jsonb_to_recordset(p_rows) AS r (team_id uuid, person_id uuid, competition_name_id uuid, position integer, tied boolean,
                                          points numeric, projected_points numeric, detail jsonb);
  UPDATE public.competition_stages SET standings_computed_at = now() WHERE id = p_stage_id;
  BEGIN
    PERFORM realtime.send(jsonb_build_object('competitionId', v_comp, 'stageId', p_stage_id,
                                             'kind', 'standings', 'rows', p_rows),
                          'changed', 'competition:' || v_comp, true);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END; $$;

-- ── Re-credit (rulings 15 to 18; v1's migration 204, with Appendix C's five changes) ──
-- Moves one person's (or one name's) credit, in finished games chosen one by one, to the team they are on now.
-- For a player put on the wrong team by mistake; a trade leaves its rounds with the team they were played for.

-- Only a result that did not depend on who was on which team. Mirrors `teamDependent: false` in gameTypes.ts.
CREATE FUNCTION private.recredit_eligible(p_game_type_id text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(p_game_type_id IN ('gtt_stroke_play', 'gtt_skins'), false);
$$;

-- What a preview saw: every result row and the credited roster. Row ids are left out, because finalizing
-- again makes new ones without changing anything.
CREATE FUNCTION private.credit_fingerprint(p_game_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(
    COALESCE((SELECT string_agg(concat_ws(':', r.player_id, r.play_group_id, r.team_id, r.entrant_id,
                                          COALESCE(r.position::text, '-'), COALESCE(r.raw_score::text, '-')), '|'
                       ORDER BY r.player_id, r.play_group_id, r.team_id, r.entrant_id)
                FROM public.game_results r WHERE r.game_id = p_game_id), '')
    || '#' ||
    COALESCE((SELECT string_agg(concat_ws(':', c.person_id, c.competition_name_id, c.team_id), '|'
                       ORDER BY c.person_id, c.competition_name_id)
                FROM public.game_credited_roster c WHERE c.game_id = p_game_id), ''));
$$;

CREATE FUNCTION public.recredit_fingerprints(p_competition_id uuid) RETURNS TABLE (game_id uuid, fingerprint text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can_manage_competition(p_competition_id) THEN
    RAISE EXCEPTION 'not an organizer of this competition' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT g.id, private.credit_fingerprint(g.id) FROM public.games g
   WHERE g.competition_id = p_competition_id AND g.status = 'complete' AND private.recredit_eligible(g.game_type_id);
END; $$;

-- p_items: [{ game_id, fingerprint, team_rows, before, after }]. team_rows are the game's team results as the
-- app's own rollup computes them with the credit moved (never a second rollup here): { team_id, value_kind,
-- raw_score, position, points, competition_points_earned }. Everything happens in this one transaction, so
-- there is never a recorded re-credit whose results did not move. Refusals are 55000, never 40001: PostgREST
-- retries 40001 until it times out.
CREATE FUNCTION public.recredit_games(p_competition_id uuid, p_person_id uuid, p_competition_name_id uuid,
                                      p_expected_team_id uuid, p_items jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_batch uuid := gen_random_uuid();
  v_me uuid; v_team uuid; v_item jsonb; g public.games; v_player uuid; v_from uuid; v_rows jsonb;
BEGIN
  IF NOT private.can_manage_competition(p_competition_id) THEN
    RAISE EXCEPTION 'not an organizer of this competition' USING ERRCODE = '42501';
  END IF;
  IF num_nonnulls(p_person_id, p_competition_name_id) <> 1 THEN
    RAISE EXCEPTION 'a re-credit is for one person or one name' USING ERRCODE = '55000', HINT = 'recredit_who';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'choose at least one game' USING ERRCODE = '55000', HINT = 'recredit_no_games';
  END IF;
  SELECT m.person_id INTO v_me FROM public.competitions c, private.me_in(c.crew_id) m WHERE c.id = p_competition_id;

  -- The team they are on NOW, and the preview must have seen the same one. Locked until this commits.
  SELECT tm.team_id INTO v_team FROM public.team_members tm
   WHERE tm.competition_id = p_competition_id
     AND (tm.person_id = p_person_id OR tm.competition_name_id = p_competition_name_id) FOR UPDATE;
  IF v_team IS DISTINCT FROM p_expected_team_id THEN
    RAISE EXCEPTION 'their team changed; review again' USING ERRCODE = '55000', HINT = 'recredit_roster_changed';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO g FROM public.games x
     WHERE x.id = (v_item ->> 'game_id')::uuid AND x.competition_id = p_competition_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'that game is not in this competition' USING ERRCODE = '55000', HINT = 'recredit_other_game';
    END IF;
    IF NOT private.recredit_eligible(g.game_type_id) THEN
      RAISE EXCEPTION 'this game''s result depended on the teams, so it stands' USING ERRCODE = '55000', HINT = 'recredit_team_dependent';
    END IF;
    IF g.status <> 'complete' OR g.credited_at IS NULL THEN
      RAISE EXCEPTION 'that game is not finished' USING ERRCODE = '55000', HINT = 'recredit_not_finished';
    END IF;
    IF g.corrections_open THEN
      RAISE EXCEPTION 'finish correcting that game first' USING ERRCODE = '55000', HINT = 'recredit_in_review';
    END IF;
    IF private.credit_fingerprint(g.id) IS DISTINCT FROM (v_item ->> 'fingerprint') THEN
      RAISE EXCEPTION 'that game''s results changed; review again' USING ERRCODE = '55000', HINT = 'recredit_results_changed';
    END IF;

    -- Their seat, and a result on it: someone with no result moved no credit.
    SELECT gp.id INTO v_player FROM public.game_players gp JOIN public.game_results r ON r.player_id = gp.id
     WHERE gp.game_id = g.id AND (gp.person_id = p_person_id OR gp.competition_name_id = p_competition_name_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'they have no result in that game' USING ERRCODE = '55000', HINT = 'recredit_no_result';
    END IF;
    SELECT c.team_id INTO v_from FROM public.game_credited_roster c
     WHERE c.game_id = g.id AND (c.person_id = p_person_id OR c.competition_name_id = p_competition_name_id);
    IF v_from IS NOT DISTINCT FROM v_team THEN
      RAISE EXCEPTION 'that game is already credited to their team' USING ERRCODE = '55000', HINT = 'recredit_already_there';
    END IF;

    v_rows := COALESCE(v_item -> 'team_rows', '[]'::jsonb);
    IF EXISTS (SELECT 1 FROM jsonb_to_recordset(v_rows) AS t (team_id uuid)
                WHERE NOT EXISTS (SELECT 1 FROM public.teams x WHERE x.id = t.team_id AND x.competition_id = p_competition_id)) THEN
      RAISE EXCEPTION 'a team result names a team outside this competition' USING ERRCODE = '55000', HINT = 'recredit_bad_team_row';
    END IF;

    -- The roster first: a later correction credits through it, so this is what makes the re-credit stick.
    DELETE FROM public.game_credited_roster c
     WHERE c.game_id = g.id AND (c.person_id = p_person_id OR c.competition_name_id = p_competition_name_id);
    IF v_team IS NOT NULL THEN
      INSERT INTO public.game_credited_roster (game_id, person_id, competition_name_id, team_id)
      VALUES (g.id, p_person_id, p_competition_name_id, v_team);
    END IF;
    PERFORM private.signal_on('crediting_game', g.id);
    UPDATE public.game_results SET credited_team_id = v_team WHERE game_id = g.id AND player_id = v_player;
    PERFORM private.signal_off('crediting_game', g.id);

    DELETE FROM public.game_results WHERE game_id = g.id AND team_id IS NOT NULL;
    INSERT INTO public.game_results (game_id, team_id, value_kind, raw_score, position, points, competition_points_earned)
    SELECT g.id, t.team_id, t.value_kind, t.raw_score, t.position, t.points, t.competition_points_earned
      FROM jsonb_to_recordset(v_rows) AS t (team_id uuid, value_kind text, raw_score numeric, position integer,
                                            points numeric, competition_points_earned numeric);

    INSERT INTO public.game_recredits (batch_id, game_id, competition_id, person_id, competition_name_id,
                                       from_team_id, from_team_name, to_team_id, to_team_name, recredited_by, before, after)
    VALUES (v_batch, g.id, p_competition_id, p_person_id, p_competition_name_id,
            v_from, (SELECT t.name FROM public.teams t WHERE t.id = v_from),
            v_team, (SELECT t.name FROM public.teams t WHERE t.id = v_team), v_me,
            COALESCE(v_item -> 'before', '{}'::jsonb), COALESCE(v_item -> 'after', '{}'::jsonb));
  END LOOP;
  RETURN v_batch;
END; $$;

-- One call to the golf course service: counts it if today's count is under the limit, else answers -1.
CREATE FUNCTION public.record_api_call(p_provider text, p_limit integer) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH put AS (
    INSERT INTO public.api_usage_daily AS u (provider, usage_date, count)
    VALUES (p_provider, (now() AT TIME ZONE 'utc')::date, 1)
    ON CONFLICT (provider, usage_date) DO UPDATE SET count = u.count + 1 WHERE u.count < p_limit
    RETURNING u.count)
  SELECT COALESCE((SELECT put.count FROM put), -1);
$$;

-- ── Who may execute what ───────────────────────────────────────────────────
-- Everything is taken away, then given back by name. The result is the same whatever defaults the project
-- has and whatever order the blocks above ran in.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname IN ('public', 'private')
              AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.sig);
  END LOOP;
END $$;

-- What a policy calls, as the caller. Every one answers about the caller (#28). in_competition_pool answers
-- about any person, so it is granted to nobody: only definer functions, running as the owner, call it.
GRANT EXECUTE ON FUNCTION
  private.my_people(), private.my_person_ids(), private.my_crew_ids(), private.my_active_crew_ids(),
  private.my_admin_crew_ids(), private.is_crew_admin(uuid), private.my_trip_ids(), private.my_competition_ids(),
  private.my_open_competition_ids(), private.visible_game_ids(), private.me_in(uuid),
  private.can_manage_trip(uuid),
  private.can_manage_competition(uuid), private.can_open_competition(uuid),
  private.can_see_game_row(uuid, uuid, uuid, uuid), private.can_see_game(uuid),
  private.can_manage_game_row(uuid, uuid, uuid, uuid, uuid), private.can_manage_game(uuid),
  private.is_team_captain(uuid), private.score_access(uuid), private.can_score(uuid, uuid, uuid),
  private.can_score_match(uuid, uuid), private.can_score_grouping(uuid, uuid), private.can_listen(text),
  private.pickem_picks_open(uuid), private.revealed_pickem_game_ids(), private.can_pick_for(uuid, uuid)
  TO authenticated, service_role;

-- What the app calls, signed in.
GRANT EXECUTE ON FUNCTION
  public.create_crew(text, text, text), public.create_trip(uuid, text),
  public.create_competition(uuid, text, text, text, uuid), public.delete_competition(uuid),
  public.delete_trip(uuid), public.delete_game(uuid), public.delete_crew_now(uuid),
  public.add_person(uuid, text, text), public.suggest_person(uuid, text, text),
  public.register_push(text, text, text, text), public.accept_invite(uuid), public.request_to_join(uuid),
  public.crew_events(uuid),
  public.review_suggested(uuid, boolean), public.remove_person(uuid),
  public.recredit_fingerprints(uuid), public.recredit_games(uuid, uuid, uuid, uuid, jsonb),
  public.record_api_call(text, integer)
  TO authenticated, service_role;

-- The one thing anyone may call: its argument is a secret.
GRANT EXECUTE ON FUNCTION public.invite_preview(uuid) TO anon, authenticated, service_role;

-- The worker's. No login can call these; a client that could would write any standings, drain the queue, or
-- purge a crew.
GRANT EXECUTE ON FUNCTION
  public.claim_events(integer), public.write_standings(uuid, jsonb), public.purge_crew(uuid),
  private.enqueue(text, jsonb, text, timestamptz)
  TO service_role;
