import type { BacklogItem } from '../types/database.types';

export interface GameReviewStatus {
    needsReview: boolean;
    reasons: string[];
}

/**
 * Checks whether a backlog game requires user review on essential fields
 * (e.g., game classification for algorithm weighting, unassigned platform,
 * missing status dates, or tagged from bulk imports).
 *
 * @param game - The backlog game item to evaluate
 * @returns GameReviewStatus indicating whether review is needed and reasons why
 */
export const checkGameNeedsReview = (game: BacklogItem): GameReviewStatus => {
    const reasons: string[] = [];

    // 1. Tagged explicitly from bulk imports
    if (game.notes && game.notes.includes('[Needs Review]')) {
        reasons.push('imported_tag');
    }

    // 2. Game type (Indie, AA, AAA) is missing (vital for triangle algorithm weighting)
    if (!game.game_type) {
        reasons.push('game_type');
    }

    // 3. Platform is missing
    if (!game.platform) {
        reasons.push('platform');
    }

    // 4. Inconsistent status dates
    if (game.status?.toLowerCase() === 'completed' && !game.completion_date) {
        reasons.push('completion_date');
    }
    if (game.status?.toLowerCase() === 'playing' && !game.start_date) {
        reasons.push('start_date');
    }

    // 5. Unset excitement (must be between 1 and 5)
    if (
        game.excitement === null ||
        game.excitement === undefined ||
        game.excitement === 0
    ) {
        reasons.push('excitement');
    }

    return {
        needsReview: reasons.length > 0,
        reasons
    };
};
