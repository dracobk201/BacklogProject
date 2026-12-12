-- Migration: Backlog Priority v2 Enhancements
-- 1. Support half-star excitement ratings (0.5 to 5.0)
-- 2. Add dedicated import_source column and strip legacy system tags from user notes
-- 3. Add onboarding_completed JSONB map to user_preferences

BEGIN;

-- 1. Update excitement column in public.backlog to numeric(2,1)
DO $$
DECLARE
    constraint_rec RECORD;
BEGIN
    -- Drop any existing check constraints referencing excitement on public.backlog
    FOR constraint_rec IN
        SELECT con.conname
        FROM pg_constraint con
        INNER JOIN pg_class rel ON rel.oid = con.conrelid
        INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'backlog'
          AND con.contype = 'c'
          AND pg_get_constraintdef(con.oid) ILIKE '%excitement%'
    LOOP
        EXECUTE format('ALTER TABLE public.backlog DROP CONSTRAINT IF EXISTS %I', constraint_rec.conname);
    END LOOP;
END $$;

ALTER TABLE public.backlog
    ALTER COLUMN excitement TYPE numeric(2,1)
    USING ROUND(COALESCE(excitement, 3)::numeric * 2) / 2;

ALTER TABLE public.backlog
    ALTER COLUMN excitement SET DEFAULT 3.0;

ALTER TABLE public.backlog
    ADD CONSTRAINT backlog_excitement_half_star_check
    CHECK (excitement >= 0.5 AND excitement <= 5.0);

-- 2. Add import_source column to public.backlog and clean up legacy tags in notes
ALTER TABLE public.backlog
    ADD COLUMN IF NOT EXISTS import_source text DEFAULT NULL;

-- Backfill import_source from existing notes tags or imported game_id patterns
UPDATE public.backlog
SET import_source = CASE
    WHEN notes ILIKE '%[Imported from Steam]%' THEN 'steam'
    WHEN notes ILIKE '%[Imported from CSV]%' THEN 'csv'
    WHEN notes ILIKE '%[Imported from %' THEN 'playnite'
    WHEN game_id LIKE 'imported-%' AND steam_app_id IS NOT NULL THEN 'steam'
    ELSE import_source
END
WHERE import_source IS NULL
  AND (
      notes ILIKE '%[Imported from %'
      OR (game_id LIKE 'imported-%' AND steam_app_id IS NOT NULL)
  );

-- Strip [Needs Review] and [Imported from ...] system tags from user notes
UPDATE public.backlog
SET notes = NULLIF(
    BTRIM(
        REGEXP_REPLACE(
            REGEXP_REPLACE(notes, '\[Needs Review\]', '', 'gi'),
            '\[Imported from [^\]]+\]',
            '',
            'gi'
        )
    ),
    ''
)
WHERE notes ~* '\[(Needs Review|Imported from [^\]]+)\]';

-- 3. Add onboarding_completed JSONB state to public.user_preferences
ALTER TABLE public.user_preferences
    ADD COLUMN IF NOT EXISTS onboarding_completed jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
