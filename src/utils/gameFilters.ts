export type TriStateFilter = 'all' | 'yes' | 'no';

export interface GameAdvancedFilters {
    searchQuery: string;
    platform: string;
    minPriority: string;
    maxPriority: string;
    minExcitement: string;
    maxExcitement: string;
    minHours: string;
    maxHours: string;
    minRating: string;
    maxRating: string;
    startDateFrom: string;
    startDateTo: string;
    endDateFrom: string;
    endDateTo: string;
    dropped: TriStateFilter;
    beatenBefore: TriStateFilter;
    recommended: TriStateFilter;
}

export const defaultGameAdvancedFilters: GameAdvancedFilters = {
    searchQuery: '',
    platform: 'all',
    minPriority: '',
    maxPriority: '',
    minExcitement: '',
    maxExcitement: '',
    minHours: '',
    maxHours: '',
    minRating: '',
    maxRating: '',
    startDateFrom: '',
    startDateTo: '',
    endDateFrom: '',
    endDateTo: '',
    dropped: 'all',
    beatenBefore: 'all',
    recommended: 'all'
};

/**
 * Counts how many non-search advanced filters are currently active.
 */
export const countActiveAdvancedFilters = (
    filters: GameAdvancedFilters
): number => {
    let count = 0;
    if (filters.platform !== 'all') count++;
    if (filters.minPriority !== '' || filters.maxPriority !== '') count++;
    if (filters.minExcitement !== '' || filters.maxExcitement !== '') count++;
    if (filters.minHours !== '' || filters.maxHours !== '') count++;
    if (filters.minRating !== '' || filters.maxRating !== '') count++;
    if (filters.startDateFrom !== '' || filters.startDateTo !== '') count++;
    if (filters.endDateFrom !== '' || filters.endDateTo !== '') count++;
    if (filters.dropped !== 'all') count++;
    if (filters.beatenBefore !== 'all') count++;
    if (filters.recommended !== 'all') count++;
    return count;
};
