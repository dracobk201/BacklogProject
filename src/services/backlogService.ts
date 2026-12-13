import { supabase } from '../lib/supabase';
import type {
    BacklogItem,
    UserScoringWeights,
    UserPreferences
} from '../types/database.types';

/**
 * Normalizes raw database rows from Supabase to ensure numeric fields
 * (such as PostgreSQL numeric(2,1) excitement) are typed as JavaScript numbers.
 */
const normalizeBacklogItem = (raw: BacklogItem): BacklogItem => ({
    ...raw,
    excitement:
        raw.excitement !== null && raw.excitement !== undefined
            ? Number(raw.excitement)
            : 3
});

/**
 * Fetches all backlog games for the currently authenticated user.
 * Paginates in chunks of 1,000 rows to avoid Supabase PostgREST's default max-rows cap.
 *
 * @returns Complete list of non-deleted BacklogItem records
 */
export const getBacklog = async (): Promise<BacklogItem[]> => {
    const pageSize = 1000;
    const allItems: BacklogItem[] = [];
    let from = 0;
    let hasMore = true;

    while (hasMore) {
        const to = from + pageSize - 1;
        const { data, error } = await supabase
            .from('backlog')
            .select('*')
            .is('deleted_at', null)
            .order('id', { ascending: true })
            .range(from, to);

        if (error) {
            throw new Error(error.message);
        }

        const pageItems = ((data ?? []) as BacklogItem[]).map(
            normalizeBacklogItem
        );
        allItems.push(...pageItems);

        if (pageItems.length < pageSize) {
            hasMore = false;
        } else {
            from += pageSize;
        }
    }

    return allItems;
};

/**
 * Retrieves the scoring weights for the currently authenticated user.
 */
export const getUserScoringWeights =
    async (): Promise<UserScoringWeights | null> => {
        const {
            data: { user },
            error: userError
        } = await supabase.auth.getUser();
        if (userError || !user) throw new Error('User not authenticated');

        const { data, error } = await supabase
            .from('user_scoring_weights')
            .select('*')
            .eq('user_id', user.id)
            .single();

        // PGRST116 is the error code when no rows are returned, which is fine if preferences aren't set yet.
        if (error && error.code !== 'PGRST116') {
            throw new Error(error.message);
        }

        return data as UserScoringWeights | null;
    };

/**
 * Updates or creates the scoring weights for the currently authenticated user.
 */
export const updateUserScoringWeights = async (
    prefs: Partial<UserScoringWeights>
): Promise<UserScoringWeights> => {
    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('User not authenticated');

    const { data, error } = await supabase
        .from('user_scoring_weights')
        .upsert({ user_id: user.id, ...prefs })
        .select()
        .single();

    if (error) {
        throw new Error(error.message);
    }

    return data as UserScoringWeights;
};

/**
 * Retrieves the general user preferences (language, theme) for the currently authenticated user.
 */
export const getGeneralUserPreferences =
    async (): Promise<UserPreferences | null> => {
        const {
            data: { user },
            error: userError
        } = await supabase.auth.getUser();
        if (userError || !user) throw new Error('User not authenticated');

        const { data, error } = await supabase
            .from('user_preferences')
            .select('*')
            .eq('user_id', user.id)
            .single();

        if (error && error.code !== 'PGRST116') {
            throw new Error(error.message);
        }

        return data as UserPreferences | null;
    };

/**
 * Updates or creates the general user preferences for the currently authenticated user.
 * Gracefully falls back if onboarding_completed column has not yet been migrated.
 */
export const updateGeneralUserPreferences = async (
    prefs: Partial<UserPreferences>
): Promise<UserPreferences> => {
    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('User not authenticated');

    const { data, error } = await supabase
        .from('user_preferences')
        .upsert({ user_id: user.id, ...prefs })
        .select()
        .single();

    if (error) {
        if (
            'onboarding_completed' in prefs &&
            error.message.includes('onboarding_completed')
        ) {
            const fallbackPrefs = { ...prefs };
            delete fallbackPrefs.onboarding_completed;
            if (Object.keys(fallbackPrefs).length === 0) {
                return {
                    user_id: user.id,
                    language: 'en',
                    theme: 'dark',
                    onboarding_completed: prefs.onboarding_completed
                };
            }
            const retry = await supabase
                .from('user_preferences')
                .upsert({ user_id: user.id, ...fallbackPrefs })
                .select()
                .single();
            if (retry.error) throw new Error(retry.error.message);
            return retry.data as UserPreferences;
        }
        throw new Error(error.message);
    }

    return data as UserPreferences;
};

/**
 * Adds a new game to the authenticated user's backlog.
 */
export const addGameToBacklog = async (
    game: Omit<BacklogItem, 'id' | 'user_id'>
): Promise<BacklogItem> => {
    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('User not authenticated');

    const { data, error } = await supabase
        .from('backlog')
        .insert([{ ...game, user_id: user.id }])
        .select()
        .single();

    if (error) {
        if (
            'import_source' in game &&
            error.message.includes('import_source')
        ) {
            const fallbackGame = { ...game };
            delete fallbackGame.import_source;
            const retry = await supabase
                .from('backlog')
                .insert([{ ...fallbackGame, user_id: user.id }])
                .select()
                .single();
            if (retry.error) throw new Error(retry.error.message);
            return normalizeBacklogItem(retry.data as BacklogItem);
        }
        throw new Error(error.message);
    }

    return normalizeBacklogItem(data as BacklogItem);
};

/**
 * Adds multiple games to the authenticated user's backlog in batches.
 * Inserts in chunks of 50 to maintain stability and prevent payload size limits.
 *
 * @param games - List of games to add without user_id or id
 * @returns Array of inserted BacklogItem records
 */
export const addGamesBatch = async (
    games: Omit<BacklogItem, 'id' | 'user_id'>[]
): Promise<BacklogItem[]> => {
    if (games.length === 0) return [];

    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('User not authenticated');

    const insertedItems: BacklogItem[] = [];
    const chunkSize = 50;

    for (let i = 0; i < games.length; i += chunkSize) {
        const chunk = games.slice(i, i + chunkSize).map((game) => ({
            ...game,
            user_id: user.id
        }));

        const { data, error } = await supabase
            .from('backlog')
            .insert(chunk)
            .select();

        if (error) {
            if (error.message.includes('import_source')) {
                const fallbackChunk = chunk.map((row) => {
                    const copy = { ...row };
                    delete copy.import_source;
                    return copy;
                });
                const retry = await supabase
                    .from('backlog')
                    .insert(fallbackChunk)
                    .select();
                if (retry.error) throw new Error(retry.error.message);
                if (retry.data) {
                    insertedItems.push(
                        ...(retry.data as BacklogItem[]).map(
                            normalizeBacklogItem
                        )
                    );
                }
                continue;
            }
            throw new Error(error.message);
        }

        if (data) {
            insertedItems.push(
                ...(data as BacklogItem[]).map(normalizeBacklogItem)
            );
        }
    }

    return insertedItems;
};

/**
 * Updates the status and/or notes of a specific game in the backlog.
 */
export const updateGameStatus = async (
    id: string,
    status?: BacklogItem['status'],
    notes?: string
): Promise<BacklogItem> => {
    const updates: Partial<Pick<BacklogItem, 'status' | 'notes'>> = {};
    if (status !== undefined) updates.status = status;
    if (notes !== undefined) updates.notes = notes;

    const { data, error } = await supabase
        .from('backlog')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

    if (error) {
        throw new Error(error.message);
    }

    return data as BacklogItem;
};

/**
 * Retrieves a specific game by its ID.
 */
export const getGameById = async (id: string): Promise<BacklogItem | null> => {
    const { data, error } = await supabase
        .from('backlog')
        .select('*')
        .eq('id', id)
        .is('deleted_at', null)
        .single();

    if (error) {
        if (error.code === 'PGRST116') return null;
        throw new Error(error.message);
    }

    return normalizeBacklogItem(data as BacklogItem);
};

/**
 * Fully updates a game's info.
 */
export const updateGameInfo = async (
    id: string,
    gameData: Partial<BacklogItem>
): Promise<BacklogItem> => {
    const { data, error } = await supabase
        .from('backlog')
        .update(gameData)
        .eq('id', id)
        .select()
        .single();

    if (error) {
        if (
            'import_source' in gameData &&
            error.message.includes('import_source')
        ) {
            const fallback = { ...gameData };
            delete fallback.import_source;
            const retry = await supabase
                .from('backlog')
                .update(fallback)
                .eq('id', id)
                .select()
                .single();
            if (retry.error) throw new Error(retry.error.message);
            return normalizeBacklogItem(retry.data as BacklogItem);
        }
        throw new Error(error.message);
    }

    return normalizeBacklogItem(data as BacklogItem);
};

/**
 * Performs a soft delete by setting the deleted_at timestamp.
 */
export const softDeleteGame = async (id: string): Promise<BacklogItem> => {
    const { data, error } = await supabase
        .from('backlog')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();

    if (error) {
        throw new Error(error.message);
    }

    return data as BacklogItem;
};
