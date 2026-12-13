import React, { useState, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import {
    Plus,
    Edit,
    Trash2,
    Gamepad2,
    AlertTriangle,
    Download,
    Search,
    X,
    RotateCcw
} from 'lucide-react';
import { motion } from 'motion/react';
import {
    getBacklog,
    getUserScoringWeights,
    softDeleteGame
} from '../../../services/backlogService';
import type { BacklogItem } from '../../../types/database.types';
import { getPlatformNameById } from '../../../data/platforms';
import { calculateCustomPriority } from '../../../utils/priorityCalculator';
import {
    checkGameNeedsReview,
    resolveImportSource
} from '../../../utils/gameReview';
import GameDetailsModal from '../components/GameDetailsModal';
import { GameFiltersDrawer } from '../components/GameFiltersDrawer';
import {
    defaultGameAdvancedFilters,
    countActiveAdvancedFilters,
    type GameAdvancedFilters
} from '../../../utils/gameFilters';
import { ScreenOnboarding } from '../../core/components/ScreenOnboarding';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';

export interface GamesPageProps {
    className?: string;
}

/**
 * All Games Page.
 * Displays user's backlog collection in a compact, zero-dead-space responsive poster grid
 * sorted by custom priority algorithm, with real-time search and advanced multi-criteria filtering.
 */
const GamesPage: React.FC<GamesPageProps> = ({ className = '' }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [selectedGame, setSelectedGame] = useState<BacklogItem | null>(null);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);
    const [gameToDelete, setGameToDelete] = useState<BacklogItem | null>(null);
    const [showCompleted, setShowCompleted] = useState(false);
    const [showOnlyNeedsReview, setShowOnlyNeedsReview] = useState(false);
    const [filters, setFilters] = useState<GameAdvancedFilters>(
        defaultGameAdvancedFilters
    );

    const { data: gamesFromBacklog = [], isLoading: loading } = useQuery({
        queryKey: ['backlog'],
        queryFn: getBacklog
    });

    const { data: weights, isLoading: isLoadingWeights } = useQuery({
        queryKey: ['user-scoring-weights'],
        queryFn: getUserScoringWeights
    });

    const needsReviewCount = useMemo(() => {
        return gamesFromBacklog.filter(
            (g) => checkGameNeedsReview(g).needsReview
        ).length;
    }, [gamesFromBacklog]);

    const activeAdvancedCount = useMemo(
        () => countActiveAdvancedFilters(filters),
        [filters]
    );

    const hasAnyFilter =
        filters.searchQuery.trim() !== '' ||
        activeAdvancedCount > 0 ||
        showOnlyNeedsReview;

    const processedGames = useMemo(() => {
        const hasCompletionDateFilter =
            filters.endDateFrom !== '' || filters.endDateTo !== '';
        const normalizedQuery = filters.searchQuery.trim().toLowerCase();

        const minPriority =
            filters.minPriority !== '' ? parseFloat(filters.minPriority) : null;
        const maxPriority =
            filters.maxPriority !== '' ? parseFloat(filters.maxPriority) : null;
        const minExcitement =
            filters.minExcitement !== ''
                ? parseFloat(filters.minExcitement)
                : null;
        const maxExcitement =
            filters.maxExcitement !== ''
                ? parseFloat(filters.maxExcitement)
                : null;
        const minHours =
            filters.minHours !== '' ? parseFloat(filters.minHours) : null;
        const maxHours =
            filters.maxHours !== '' ? parseFloat(filters.maxHours) : null;
        const minRating =
            filters.minRating !== '' ? parseFloat(filters.minRating) : null;
        const maxRating =
            filters.maxRating !== '' ? parseFloat(filters.maxRating) : null;

        const result = gamesFromBacklog.filter((game) => {
            // 1. Completed toggle (bypassed if explicitly filtering by completion date)
            if (!showCompleted && !hasCompletionDateFilter) {
                if (
                    game.completion_date ||
                    game.status?.toLowerCase() === 'completed'
                ) {
                    return false;
                }
            }

            // 2. Needs review toggle
            if (
                showOnlyNeedsReview &&
                !checkGameNeedsReview(game).needsReview
            ) {
                return false;
            }

            // 3. Name search (partial or complete)
            if (
                normalizedQuery &&
                !game.game_title.toLowerCase().includes(normalizedQuery)
            ) {
                return false;
            }

            // 4. Platform
            if (
                filters.platform !== 'all' &&
                game.platform !== filters.platform
            ) {
                return false;
            }

            // 5. Priority score range (0-10)
            if (minPriority !== null || maxPriority !== null) {
                const score = weights
                    ? calculateCustomPriority(game, weights)
                    : 5;
                if (minPriority !== null && score < minPriority) return false;
                if (maxPriority !== null && score > maxPriority) return false;
            }

            // 6. Excitement range (0.5-5)
            if (minExcitement !== null || maxExcitement !== null) {
                const exc = Number(game.excitement ?? 0);
                if (minExcitement !== null && exc < minExcitement) return false;
                if (maxExcitement !== null && exc > maxExcitement) return false;
            }

            // 7. Length hours range
            if (minHours !== null || maxHours !== null) {
                if (
                    game.length_hours === null ||
                    game.length_hours === undefined
                )
                    return false;
                if (minHours !== null && game.length_hours < minHours)
                    return false;
                if (maxHours !== null && game.length_hours > maxHours)
                    return false;
            }

            // 8. Critic / Steam rating range (0-100)
            if (minRating !== null || maxRating !== null) {
                const effectiveRating = game.rating ?? game.steam_rating;
                if (effectiveRating === null || effectiveRating === undefined)
                    return false;
                if (minRating !== null && effectiveRating < minRating)
                    return false;
                if (maxRating !== null && effectiveRating > maxRating)
                    return false;
            }

            // 9. Start Date range
            if (filters.startDateFrom || filters.startDateTo) {
                if (!game.start_date) return false;
                const startIso = game.start_date.substring(0, 10);
                if (filters.startDateFrom && startIso < filters.startDateFrom)
                    return false;
                if (filters.startDateTo && startIso > filters.startDateTo)
                    return false;
            }

            // 10. End Date (Completion Date) range
            if (filters.endDateFrom || filters.endDateTo) {
                if (!game.completion_date) return false;
                const endIso = game.completion_date.substring(0, 10);
                if (filters.endDateFrom && endIso < filters.endDateFrom)
                    return false;
                if (filters.endDateTo && endIso > filters.endDateTo)
                    return false;
            }

            // 11. Boolean flags
            if (filters.dropped === 'yes' && !game.dropped) return false;
            if (filters.dropped === 'no' && game.dropped) return false;

            if (filters.beatenBefore === 'yes' && !game.beaten_before)
                return false;
            if (filters.beatenBefore === 'no' && game.beaten_before)
                return false;

            if (filters.recommended === 'yes' && !game.recommended)
                return false;
            if (filters.recommended === 'no' && game.recommended) return false;

            return true;
        });

        // Sort by priority (highest to lowest)
        if (weights) {
            result.sort((a, b) => {
                const priorityA = calculateCustomPriority(a, weights);
                const priorityB = calculateCustomPriority(b, weights);
                return priorityB - priorityA;
            });
        }

        return result;
    }, [
        gamesFromBacklog,
        weights,
        showCompleted,
        showOnlyNeedsReview,
        filters
    ]);

    const unknownGameURL =
        'https://www.igdb.com/assets/no_cover_show-ef1e36c00e101c2fb23d15bb80edd9667bbf604a12fc0267a66033afea320c65.png';

    const handleEditGame = (gameId: string) => {
        setIsDetailsOpen(false);
        navigate({ to: `/games/edit-game/${gameId}` });
    };

    const handleResetAllFilters = () => {
        setFilters(defaultGameAdvancedFilters);
        setShowOnlyNeedsReview(false);
    };

    const deleteGameMutation = useMutation({
        mutationFn: softDeleteGame,
        onSuccess: () => {
            toast.success(t('games.toast.deleteSuccess'));
            queryClient.invalidateQueries({ queryKey: ['backlog'] });
            setGameToDelete(null);
        },
        onError: () => {
            toast.error(t('games.toast.errorDelete'));
            setGameToDelete(null);
        }
    });

    const confirmDelete = () => {
        if (gameToDelete) {
            deleteGameMutation.mutate(gameToDelete.id);
        }
    };

    return (
        <div className={`space-y-5 ${className}`}>
            {/* Header with Title and Actions */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-start justify-between lg:justify-start gap-2">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {t('appLayout.allMyGames')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            {t('games.subtitle')}
                        </p>
                    </div>
                    <ScreenOnboarding screen="games" />
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                    {/* Filter: Needs Review */}
                    <div className="flex items-center space-x-2 bg-muted/40 px-2.5 py-1.5 rounded-xl border border-border min-h-11">
                        <Switch
                            id="show-needs-review"
                            checked={showOnlyNeedsReview}
                            onCheckedChange={setShowOnlyNeedsReview}
                        />
                        <Label
                            htmlFor="show-needs-review"
                            className="text-xs sm:text-sm cursor-pointer flex items-center space-x-1.5"
                        >
                            <span>{t('games.filterNeedsReview')}</span>
                            {needsReviewCount > 0 && (
                                <Badge
                                    variant="outline"
                                    className="text-[10px] px-1.5 py-0 border-amber-500/40 text-amber-500 bg-amber-500/10 font-bold"
                                >
                                    {needsReviewCount}
                                </Badge>
                            )}
                        </Label>
                    </div>

                    {/* Filter: Completed */}
                    <div className="flex items-center space-x-2 bg-muted/40 px-2.5 py-1.5 rounded-xl border border-border min-h-11">
                        <Switch
                            id="show-completed"
                            checked={showCompleted}
                            onCheckedChange={setShowCompleted}
                        />
                        <Label
                            htmlFor="show-completed"
                            className="text-xs sm:text-sm cursor-pointer"
                        >
                            {t('games.showCompleted')}
                        </Label>
                    </div>

                    <Button
                        variant="outline"
                        onClick={() => navigate({ to: '/games/import' })}
                        className="h-11 min-h-11 text-xs sm:text-sm font-semibold active:scale-95 transition-transform"
                    >
                        <Download className="w-4 h-4 mr-1.5" />
                        {t('games.importGames')}
                    </Button>

                    <Button
                        onClick={() => navigate({ to: '/games/add-game' })}
                        className="h-11 min-h-11 text-xs sm:text-sm font-semibold active:scale-95 transition-transform"
                    >
                        <Plus className="w-4 h-4 mr-1.5" />
                        {t('games.addGame')}
                    </Button>
                </div>
            </div>

            {/* Search Bar & Advanced Filters Trigger (#8) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                    <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                        value={filters.searchQuery}
                        onChange={(e) =>
                            setFilters((prev) => ({
                                ...prev,
                                searchQuery: e.target.value
                            }))
                        }
                        placeholder={t('games.filters.searchPlaceholder')}
                        aria-label={t('games.filters.searchPlaceholder')}
                        className="pl-10 pr-9 min-h-11 text-sm"
                    />
                    {filters.searchQuery && (
                        <button
                            type="button"
                            onClick={() =>
                                setFilters((prev) => ({
                                    ...prev,
                                    searchQuery: ''
                                }))
                            }
                            aria-label={t('games.filters.clearSearch')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted-foreground hover:text-foreground"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <GameFiltersDrawer
                        filters={filters}
                        onChange={setFilters}
                        onReset={() => setFilters(defaultGameAdvancedFilters)}
                        matchingCount={processedGames.length}
                    />
                    {hasAnyFilter && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleResetAllFilters}
                            className="min-h-11 text-xs font-semibold text-muted-foreground hover:text-foreground shrink-0"
                        >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            {t('games.filters.clearAll')}
                        </Button>
                    )}
                </div>
            </div>

            {/* Loading Skeleton */}
            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {Array.from({ length: 12 }).map((_, index) => (
                        <div
                            key={index}
                            className="animate-pulse rounded-xl bg-muted/60 aspect-2/3 border border-border"
                        />
                    ))}
                </div>
            ) : processedGames.length === 0 ? (
                <div className="text-center py-14 space-y-3 bg-muted/20 rounded-2xl border border-dashed border-border p-6">
                    <Gamepad2 className="w-12 h-12 mx-auto text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">
                        {t('games.noGames')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        {hasAnyFilter && (
                            <Button
                                variant="outline"
                                onClick={handleResetAllFilters}
                                className="min-h-11"
                            >
                                <RotateCcw className="w-4 h-4 mr-2" />
                                {t('games.filters.clearAll')}
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            onClick={() => navigate({ to: '/games/add-game' })}
                            className="min-h-11"
                        >
                            <Plus className="w-4 h-4 mr-2" />
                            {t('games.addGame')}
                        </Button>
                    </div>
                </div>
            ) : (
                /* Compact Poster Cards Grid (#7) */
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
                    {processedGames.map((game: BacklogItem, index: number) => {
                        const priorityScore =
                            !isLoadingWeights && weights
                                ? calculateCustomPriority(
                                      game,
                                      weights
                                  ).toFixed(1)
                                : null;
                        const reviewStatus = checkGameNeedsReview(game);
                        const importSource = resolveImportSource(game);

                        return (
                            <motion.div
                                key={game.id}
                                initial={
                                    index < 18 ? { opacity: 0, y: 10 } : false
                                }
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                    duration: 0.2,
                                    delay: index < 18 ? index * 0.02 : 0
                                }}
                            >
                                <Card
                                    onClick={() => {
                                        setSelectedGame(game);
                                        setIsDetailsOpen(true);
                                    }}
                                    className="group relative overflow-hidden p-0 gap-0 rounded-xl border-border bg-card hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col active:scale-[0.98] touch-manipulation shadow-xs"
                                >
                                    {/* Cover Image flush to top with zero dead space */}
                                    <div className="relative aspect-2/3 w-full overflow-hidden bg-muted">
                                        <img
                                            src={
                                                game.cover_url || unknownGameURL
                                            }
                                            alt={game.game_title}
                                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                            loading="lazy"
                                            draggable={false}
                                        />

                                        {/* Priority Badge */}
                                        {priorityScore && (
                                            <div className="absolute top-1.5 left-1.5">
                                                <Badge
                                                    variant="secondary"
                                                    className="bg-background/90 backdrop-blur text-foreground font-bold text-[11px] shadow-xs px-1.5 py-0.5 border-border"
                                                >
                                                    ⭐ {priorityScore}
                                                </Badge>
                                            </div>
                                        )}

                                        {/* Bottom Overlays: Needs Review / Imported Badge */}
                                        {(reviewStatus.needsReview ||
                                            importSource === 'steam') && (
                                            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex flex-col gap-1">
                                                {importSource === 'steam' &&
                                                    !reviewStatus.needsReview && (
                                                        <Badge
                                                            variant="secondary"
                                                            className="self-start bg-background/85 backdrop-blur text-sky-600 dark:text-sky-400 border-sky-500/40 text-[9px] font-semibold px-1.5 py-0 shadow-xs"
                                                        >
                                                            Steam
                                                        </Badge>
                                                    )}
                                                {reviewStatus.needsReview && (
                                                    <Badge
                                                        variant="outline"
                                                        className="w-full justify-center bg-background/90 backdrop-blur border-amber-500/60 text-amber-600 dark:text-amber-400 text-[10px] font-bold py-0.5 shadow-xs"
                                                    >
                                                        <AlertTriangle className="w-3 h-3 mr-1 text-amber-500 shrink-0" />
                                                        <span className="truncate">
                                                            {t(
                                                                'games.needsReviewBadge'
                                                            )}
                                                        </span>
                                                    </Badge>
                                                )}
                                            </div>
                                        )}

                                        {/* Quick Actions */}
                                        <div className="absolute top-1.5 right-1.5 flex space-x-1">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleEditGame(game.id);
                                                }}
                                                aria-label={t('common.edit')}
                                                className="w-8 h-8 rounded-full bg-background/85 backdrop-blur hover:bg-background text-foreground flex items-center justify-center transition-all active:scale-95 shadow-xs"
                                            >
                                                <Edit className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setGameToDelete(game);
                                                }}
                                                aria-label={t('common.delete')}
                                                className="w-8 h-8 rounded-full bg-background/85 backdrop-blur hover:bg-destructive hover:text-destructive-foreground text-destructive flex items-center justify-center transition-all active:scale-95 shadow-xs"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Compact Footer: Title & Platform (#7) */}
                                    <CardContent className="px-2.5 py-2 flex flex-col justify-center">
                                        <h3
                                            className="font-bold text-xs leading-snug line-clamp-1 text-foreground"
                                            title={game.game_title}
                                        >
                                            {game.game_title}
                                        </h3>
                                        <p className="text-[11px] leading-tight text-muted-foreground truncate mt-0.5">
                                            {getPlatformNameById(
                                                game.platform,
                                                t('games.unknownPlatform')
                                            )}
                                        </p>
                                    </CardContent>
                                </Card>
                            </motion.div>
                        );
                    })}
                </div>
            )}

            {/* Game Details Modal */}
            <GameDetailsModal
                game={selectedGame}
                open={isDetailsOpen}
                onClose={() => setIsDetailsOpen(false)}
                onEdit={handleEditGame}
            />

            {/* Delete Confirmation Dialog */}
            <Dialog
                open={!!gameToDelete}
                onOpenChange={(isOpen) => !isOpen && setGameToDelete(null)}
            >
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-bold">
                            {t('games.modal.deleteTitle')}
                        </DialogTitle>
                        <DialogDescription className="text-sm pt-2">
                            {t('games.modal.deleteContent')}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex-col sm:flex-row gap-2 pt-4">
                        <Button
                            variant="outline"
                            onClick={() => setGameToDelete(null)}
                            className="w-full sm:w-auto h-11 sm:h-10 min-h-11"
                        >
                            {t('games.modal.cancelDelete')}
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={confirmDelete}
                            disabled={deleteGameMutation.isPending}
                            className="w-full sm:w-auto h-11 sm:h-10 min-h-11 font-semibold"
                        >
                            {t('games.modal.confirmDelete')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default GamesPage;
