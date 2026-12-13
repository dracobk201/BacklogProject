import type { BacklogItem, ImportSource } from '../types/database.types';

export interface GameReviewStatus {
    needsReview: boolean;
    reasons: string[];
}

/**
 * Removes legacy system tags ([Needs Review], [Imported from ...]) from notes
 * so that the Notes field remains strictly reserved for user-written content.
 *
 * @param notes - Raw notes string from database
 * @returns Cleaned user notes string, or empty string if none remains
 */
export const stripLegacySystemTags = (
    notes: string | null | undefined
): string => {
    if (!notes) return '';
    return notes
        .replace(/\[Needs Review\]/gi, '')
        .replace(/\[Imported from [^\]]+\]/gi, '')
        .trim();
};

/**
 * Resolves the import source of a backlog item from its dedicated column
 * or falls back to legacy indicators for backward compatibility.
 *
 * @param game - The backlog game item
 * @returns ImportSource ('steam' | 'playnite' | 'csv' | null)
 */
export const resolveImportSource = (game: BacklogItem): ImportSource => {
    if (game.import_source) {
        return game.import_source;
    }
    if (game.notes) {
        if (/\[Imported from Steam\]/i.test(game.notes)) return 'steam';
        if (/\[Imported from CSV\]/i.test(game.notes)) return 'csv';
        if (/\[Imported from [^\]]+\]/i.test(game.notes)) return 'playnite';
    }
    if (game.game_id?.startsWith('imported-') && game.steam_app_id) {
        return 'steam';
    }
    return null;
};

/**
 * Checks whether a backlog game requires user review on essential fields
 * (e.g., missing game classification for algorithm weighting, unassigned platform,
 * missing status dates, or unset excitement).
 *
 * @param game - The backlog game item to evaluate
 * @returns GameReviewStatus indicating whether review is needed and reasons why
 */
export const checkGameNeedsReview = (game: BacklogItem): GameReviewStatus => {
    const reasons: string[] = [];

    // 1. Game type (Indie, AA, AAA) is missing (vital for triangle algorithm weighting)
    if (!game.game_type) {
        reasons.push('game_type');
    }

    // 2. Platform is missing
    if (!game.platform) {
        reasons.push('platform');
    }

    // 3. Inconsistent status dates
    if (game.status?.toLowerCase() === 'completed' && !game.completion_date) {
        reasons.push('completion_date');
    }
    if (game.status?.toLowerCase() === 'playing' && !game.start_date) {
        reasons.push('start_date');
    }

    // 4. Unset excitement (must be between 0.5 and 5)
    if (
        game.excitement === null ||
        game.excitement === undefined ||
        Number(game.excitement) < 0.5
    ) {
        reasons.push('excitement');
    }

    return {
        needsReview: reasons.length > 0,
        reasons
    };
};
