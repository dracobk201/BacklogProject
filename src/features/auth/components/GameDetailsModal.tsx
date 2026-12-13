import React from 'react';
import type { BacklogItem } from '../../../types/database.types';
import { useTranslation } from 'react-i18next';
import { getPlatformNameById } from '../../../data/platforms';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Clock,
    Edit,
    Calendar,
    Gamepad2,
    Info,
    AlertTriangle,
    Download,
    ExternalLink,
    Award,
    ThumbsUp
} from 'lucide-react';
import {
    checkGameNeedsReview,
    resolveImportSource,
    stripLegacySystemTags
} from '../../../utils/gameReview';
import { StarRatingInput } from './StarRatingInput';
import { openHowLongToBeatOverlay } from '../../../utils/browser';

export interface GameDetailsModalProps {
    game: BacklogItem | null;
    open: boolean;
    onClose: () => void;
    onEdit: (gameId: string) => void;
}

/**
 * Game Details Modal.
 * Displays enriched game details, separate import source badge, half-star excitement,
 * user-only notes, and quick HowLongToBeat lookup.
 */
const GameDetailsModal: React.FC<GameDetailsModalProps> = ({
    game,
    open,
    onClose,
    onEdit
}) => {
    const { t } = useTranslation();

    if (!game) return null;

    const reviewStatus = checkGameNeedsReview(game);
    const importSource = resolveImportSource(game);
    const cleanUserNotes = stripLegacySystemTags(game.notes);

    const formattedExcitement = Number(game.excitement || 3)
        .toFixed(1)
        .replace(/\.0$/, '');

    const getStatusBadge = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'playing':
                return (
                    <Badge
                        variant="default"
                        className="bg-primary text-primary-foreground"
                    >
                        {t('addGame.statusPlaying')}
                    </Badge>
                );
            case 'completed':
                return (
                    <Badge
                        variant="secondary"
                        className="bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/20"
                    >
                        {t('addGame.statusCompleted')}
                    </Badge>
                );
            case 'dropped':
                return (
                    <Badge
                        variant="destructive"
                        className="bg-destructive/15 text-destructive border-destructive/20"
                    >
                        {t('addGame.statusDropped')}
                    </Badge>
                );
            case 'pending':
            default:
                return (
                    <Badge variant="outline" className="text-muted-foreground">
                        {t('addGame.statusPending')}
                    </Badge>
                );
        }
    };

    const getImportBadgeLabel = () => {
        if (importSource === 'steam') return t('games.importedFromSteam');
        if (importSource === 'csv') return t('games.importedFromCsv');
        if (importSource === 'playnite') return t('games.importedFromPlaynite');
        return null;
    };

    const importBadgeLabel = getImportBadgeLabel();

    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6">
                <DialogHeader className="space-y-1">
                    <DialogTitle className="text-xl font-bold tracking-tight pr-6">
                        {game.game_title}
                    </DialogTitle>
                    <DialogDescription
                        render={<div />}
                        className="flex flex-wrap items-center gap-2 pt-1"
                    >
                        {getStatusBadge(game.status)}
                        {game.platform && (
                            <span className="text-xs text-muted-foreground flex items-center">
                                <Gamepad2 className="w-3.5 h-3.5 mr-1" />
                                {getPlatformNameById(
                                    game.platform,
                                    t('games.unknownPlatform')
                                )}
                            </span>
                        )}
                        {importBadgeLabel && (
                            <Badge
                                variant="secondary"
                                className="bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25 text-[11px]"
                            >
                                <Download className="w-3 h-3 mr-1" />
                                {importBadgeLabel}
                            </Badge>
                        )}
                    </DialogDescription>
                </DialogHeader>

                {/* Needs Review Alert Banner */}
                {reviewStatus.needsReview && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-start space-x-2.5 text-xs text-foreground my-1">
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <div className="flex-1 space-y-0.5">
                            <p className="font-semibold text-amber-600 dark:text-amber-400">
                                {t('games.modal.reviewBannerTitle')}
                            </p>
                            <p className="text-muted-foreground leading-relaxed">
                                {t('games.modal.reviewBannerDesc')}
                            </p>
                        </div>
                    </div>
                )}

                <div className="space-y-4 py-2">
                    {/* Cover + Core metadata */}
                    <div className="flex gap-4 items-start">
                        {game.cover_url && (
                            <img
                                src={game.cover_url}
                                alt={game.game_title}
                                className="w-28 sm:w-32 aspect-2/3 object-cover rounded-xl shadow-sm border border-border shrink-0"
                            />
                        )}

                        <div className="flex-1 space-y-2 text-xs sm:text-sm">
                            <div className="flex items-center justify-between py-1 border-b border-border/50">
                                <span className="text-muted-foreground">
                                    {t('addGame.releaseYear')}:
                                </span>
                                <span className="font-medium flex items-center">
                                    <Calendar className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                                    {game.release_year || 'N/A'}
                                </span>
                            </div>

                            <div className="flex items-center justify-between py-1 border-b border-border/50">
                                <span className="text-muted-foreground">
                                    {t('addGame.gameType')}:
                                </span>
                                <span className="font-medium">
                                    {game.game_type || 'N/A'}
                                </span>
                            </div>

                            <div className="flex items-center justify-between py-1 border-b border-border/50 gap-2">
                                <span className="text-muted-foreground">
                                    {t('addGame.lengthHours')}:
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <span className="font-medium flex items-center">
                                        <Clock className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                                        {game.length_hours
                                            ? `${game.length_hours}h`
                                            : 'N/A'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            openHowLongToBeatOverlay(
                                                game.game_title
                                            )
                                        }
                                        className="inline-flex items-center text-[11px] font-semibold text-primary hover:underline px-1.5 py-0.5 rounded bg-primary/10"
                                        title={t('addGame.checkHltbBtn')}
                                    >
                                        <span>HLTB</span>
                                        <ExternalLink className="w-2.5 h-2.5 ml-1" />
                                    </button>
                                </div>
                            </div>

                            {(game.rating !== null ||
                                game.steam_rating !== null) && (
                                <div className="flex items-center justify-between py-1 border-b border-border/50">
                                    <span className="text-muted-foreground">
                                        {t('games.ratingsLabel')}:
                                    </span>
                                    <div className="flex items-center gap-2 font-medium text-xs">
                                        {game.rating !== null && (
                                            <span
                                                className="inline-flex items-center text-emerald-600 dark:text-emerald-400"
                                                title={t(
                                                    'addGame.ratingOpencritic'
                                                )}
                                            >
                                                <Award className="w-3.5 h-3.5 mr-0.5" />
                                                {game.rating}
                                            </span>
                                        )}
                                        {game.steam_rating !== null && (
                                            <span
                                                className="inline-flex items-center text-sky-600 dark:text-sky-400"
                                                title={t('addGame.steamRating')}
                                            >
                                                <ThumbsUp className="w-3.5 h-3.5 mr-0.5" />
                                                {game.steam_rating}%
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-between py-1 border-b border-border/50">
                                <span className="text-muted-foreground">
                                    {t('addGame.excitement')}:
                                </span>
                                <span className="font-medium flex items-center gap-1.5 text-amber-500">
                                    <StarRatingInput
                                        value={game.excitement}
                                        readOnly
                                        size="sm"
                                    />
                                    <span>{formattedExcitement} / 5</span>
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Extra Tag Badges */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {game.dropped && (
                            <Badge variant="destructive" className="text-xs">
                                {t('addGame.dropped')}
                            </Badge>
                        )}
                        {game.beaten_before && (
                            <Badge
                                variant="secondary"
                                className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs"
                            >
                                {t('addGame.beatenBefore')}
                            </Badge>
                        )}
                        {game.recommended && (
                            <Badge
                                variant="secondary"
                                className="bg-blue-500/15 text-blue-600 dark:text-blue-400 text-xs"
                            >
                                {t('addGame.recommended')}
                            </Badge>
                        )}
                    </div>

                    {/* User-Only Notes Section */}
                    {cleanUserNotes && (
                        <div className="rounded-lg bg-muted/40 p-3 space-y-1 text-xs">
                            <div className="flex items-center space-x-1 font-semibold text-muted-foreground">
                                <Info className="w-3.5 h-3.5" />
                                <span>{t('addGame.notes')}</span>
                            </div>
                            <p className="whitespace-pre-wrap text-foreground leading-relaxed">
                                {cleanUserNotes}
                            </p>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex-col sm:flex-row gap-2 pt-2 border-t border-border">
                    <Button
                        variant="outline"
                        onClick={onClose}
                        className="w-full sm:w-auto h-11 sm:h-10 min-h-11"
                    >
                        {t('gameDetailsModal.close')}
                    </Button>
                    <Button
                        onClick={() => onEdit(game.id)}
                        className="w-full sm:w-auto h-11 sm:h-10 min-h-11 font-semibold"
                    >
                        <Edit className="w-4 h-4 mr-2" />
                        {t('gameDetailsModal.update')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default GameDetailsModal;
