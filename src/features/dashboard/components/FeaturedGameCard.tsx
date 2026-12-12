import React from 'react';
import { useTranslation } from 'react-i18next';
import {
    Clock,
    Calendar,
    ArrowRight,
    Edit,
    Award,
    ThumbsUp,
    AlertTriangle,
    Shuffle,
    Plus
} from 'lucide-react';
import { motion } from 'motion/react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getPlatformNameById } from '../../../data/platforms';
import { checkGameNeedsReview } from '../../../utils/gameReview';
import { StarRatingInput } from '../../auth/components/StarRatingInput';
import type { BacklogItem } from '../../../types/database.types';

export interface FeaturedGameCardProps {
    badgeText: string;
    badgeIcon: React.ReactNode;
    title: string;
    description: string;
    game: BacklogItem | null;
    priorityScore: number | null;
    accentVariant?: 'primary' | 'amber';
    onInspectGame: (game: BacklogItem) => void;
    onEditGame: (gameId: string) => void;
    onViewCatalog: () => void;
    onAddGame: () => void;
    onShuffle?: () => void;
    emptyText: string;
}

const fallbackCoverUrl =
    'https://www.igdb.com/assets/no_cover_show-ef1e36c00e101c2fb23d15bb80edd9667bbf604a12fc0267a66033afea320c65.png';

/**
 * Shared Hero Game Showcase Card.
 * Used for both "What to play next?" and "Game of the Day" on the Dashboard,
 * maximizing layout space with rich metadata, cover spotlight, priority score meter,
 * and direct action buttons.
 */
export const FeaturedGameCard: React.FC<FeaturedGameCardProps> = ({
    badgeText,
    badgeIcon,
    title,
    description,
    game,
    priorityScore,
    accentVariant = 'primary',
    onInspectGame,
    onEditGame,
    onViewCatalog,
    onAddGame,
    onShuffle,
    emptyText
}) => {
    const { t } = useTranslation();

    const reviewStatus = game ? checkGameNeedsReview(game) : null;
    const isAmber = accentVariant === 'amber';

    return (
        <Card
            className={`relative overflow-hidden p-0 gap-0 border ${
                isAmber
                    ? 'border-amber-500/30 bg-card/80'
                    : 'border-primary/35 bg-card/80'
            } backdrop-blur shadow-sm flex flex-col h-full`}
        >
            {/* Subtle blurred cover ambient backdrop */}
            {game?.cover_url && (
                <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-[0.08] dark:opacity-[0.12] pointer-events-none overflow-hidden"
                >
                    <img
                        src={game.cover_url}
                        alt=""
                        className="w-full h-full object-cover blur-2xl scale-110"
                    />
                </div>
            )}

            <CardHeader className="relative z-10 p-4 sm:p-5 pb-3">
                <div className="flex items-center justify-between gap-2">
                    <Badge
                        variant="secondary"
                        className={
                            isAmber
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25 text-xs'
                                : 'bg-primary/10 text-primary border-primary/20 text-xs'
                        }
                    >
                        {badgeIcon}
                        <span>{badgeText}</span>
                    </Badge>

                    {onShuffle && game && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={onShuffle}
                            className="h-8 min-h-9 px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                        >
                            <Shuffle className="w-3.5 h-3.5 mr-1.5" />
                            {t('dashboard.shuffleGameBtn')}
                        </Button>
                    )}
                </div>

                <CardTitle className="text-lg sm:text-xl font-bold mt-1.5">
                    {title}
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm leading-relaxed">
                    {description}
                </CardDescription>
            </CardHeader>

            <CardContent className="relative z-10 p-4 sm:p-5 pt-0 flex-1 flex flex-col justify-between">
                {game ? (
                    <motion.div
                        key={game.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22 }}
                        onClick={() => onInspectGame(game)}
                        className="group flex flex-col sm:flex-row gap-4 p-3.5 sm:p-4 rounded-2xl bg-muted/45 hover:bg-muted/65 border border-border/80 transition-colors cursor-pointer flex-1"
                    >
                        {/* Prominent Poster Artwork */}
                        <div className="relative w-28 sm:w-32 aspect-2/3 rounded-xl overflow-hidden shadow-md border border-border shrink-0 mx-auto sm:mx-0 bg-muted">
                            <img
                                src={game.cover_url || fallbackCoverUrl}
                                alt={game.game_title}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                loading="lazy"
                            />
                            {priorityScore !== null && (
                                <div className="absolute top-1.5 left-1.5">
                                    <Badge
                                        variant="secondary"
                                        className="bg-background/90 backdrop-blur text-foreground font-bold text-[11px] px-1.5 py-0.5 shadow-xs"
                                    >
                                        ⭐ {priorityScore.toFixed(1)}
                                    </Badge>
                                </div>
                            )}
                        </div>

                        {/* Rich Details & Space-Filling Stats */}
                        <div className="flex-1 flex flex-col justify-between min-w-0 space-y-3">
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-foreground line-clamp-2">
                                        {game.game_title}
                                    </h3>
                                </div>

                                {/* Primary Badges Row */}
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {game.platform && (
                                        <Badge
                                            variant="secondary"
                                            className="text-xs font-semibold"
                                        >
                                            {getPlatformNameById(
                                                game.platform,
                                                t('games.unknownPlatform')
                                            )}
                                        </Badge>
                                    )}
                                    {game.game_type && (
                                        <Badge
                                            variant="outline"
                                            className="text-xs font-medium"
                                        >
                                            {game.game_type}
                                        </Badge>
                                    )}
                                    {reviewStatus?.needsReview && (
                                        <Badge
                                            variant="outline"
                                            className="border-amber-500/50 text-amber-600 dark:text-amber-400 bg-amber-500/10 text-[11px]"
                                        >
                                            <AlertTriangle className="w-3 h-3 mr-1" />
                                            {t('games.needsReviewBadge')}
                                        </Badge>
                                    )}
                                </div>

                                {/* Metadata Chips Grid */}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground pt-0.5">
                                    {game.release_year && (
                                        <span className="inline-flex items-center">
                                            <Calendar className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                                            {game.release_year}
                                        </span>
                                    )}
                                    {game.length_hours && (
                                        <span className="inline-flex items-center">
                                            <Clock className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                                            {game.length_hours}h
                                        </span>
                                    )}
                                    {game.rating !== null && (
                                        <span className="inline-flex items-center font-semibold text-emerald-600 dark:text-emerald-400">
                                            <Award className="w-3.5 h-3.5 mr-1" />
                                            {game.rating}/100
                                        </span>
                                    )}
                                    {game.steam_rating !== null && (
                                        <span className="inline-flex items-center font-semibold text-sky-600 dark:text-sky-400">
                                            <ThumbsUp className="w-3.5 h-3.5 mr-1" />
                                            {game.steam_rating}%
                                        </span>
                                    )}
                                </div>

                                {/* Excitement + Priority Bar */}
                                <div className="space-y-1.5 pt-1">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-muted-foreground font-medium">
                                            {t('addGame.excitement')}:
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                            <StarRatingInput
                                                value={game.excitement}
                                                readOnly
                                                size="sm"
                                            />
                                            <span className="font-bold text-amber-500">
                                                {Number(game.excitement || 3)
                                                    .toFixed(1)
                                                    .replace(/\.0$/, '')}
                                                /5
                                            </span>
                                        </div>
                                    </div>

                                    {priorityScore !== null && (
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="text-muted-foreground font-medium">
                                                    {t(
                                                        'dashboard.priorityScore'
                                                    )}
                                                    :
                                                </span>
                                                <span
                                                    className={`font-bold ${
                                                        isAmber
                                                            ? 'text-amber-600 dark:text-amber-400'
                                                            : 'text-primary'
                                                    }`}
                                                >
                                                    {priorityScore.toFixed(1)} /
                                                    10
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-background/80 overflow-hidden border border-border/50">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${
                                                        isAmber
                                                            ? 'bg-amber-500'
                                                            : 'bg-primary'
                                                    }`}
                                                    style={{
                                                        width: `${Math.min(100, Math.max(5, priorityScore * 10))}%`
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Direct Action Buttons */}
                            <div
                                className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <Button
                                    type="button"
                                    variant={isAmber ? 'outline' : 'default'}
                                    onClick={() => onEditGame(game.id)}
                                    className="flex-1 min-h-10 text-xs font-semibold"
                                >
                                    <Edit className="w-3.5 h-3.5 mr-1.5" />
                                    {t('dashboard.updateGameInfoBtn')}
                                </Button>
                                <Button
                                    type="button"
                                    variant={isAmber ? 'default' : 'outline'}
                                    onClick={onViewCatalog}
                                    className="flex-1 min-h-10 text-xs font-semibold"
                                >
                                    {t('dashboard.viewInGames')}
                                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                                </Button>
                            </div>
                        </div>
                    </motion.div>
                ) : (
                    <div className="text-center py-8 text-muted-foreground space-y-3 my-auto">
                        <p className="text-sm">{emptyText}</p>
                        <Button
                            variant="outline"
                            onClick={onAddGame}
                            className="min-h-11"
                        >
                            <Plus className="w-4 h-4 mr-2" />
                            {t('appLayout.addGame')}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};

export default FeaturedGameCard;
