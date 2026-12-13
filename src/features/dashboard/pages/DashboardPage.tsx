import React, { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
    Gamepad2,
    Trophy,
    Clock,
    Plus,
    Sparkles,
    ArrowRight,
    Play,
    Download,
    Dices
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
import {
    getBacklog,
    getUserScoringWeights
} from '../../../services/backlogService';
import { calculateCustomPriority } from '../../../utils/priorityCalculator';
import { FeaturedGameCard } from '../components/FeaturedGameCard';
import GameDetailsModal from '../../auth/components/GameDetailsModal';
import { ScreenOnboarding } from '../../core/components/ScreenOnboarding';
import type { BacklogItem } from '../../../types/database.types';

export interface DashboardPageProps {
    className?: string;
}

/**
 * Computes a deterministic daily numeric hash from the current local calendar date
 * so "Game of the Day" stays consistent throughout the day unless manually shuffled.
 */
const getDailyDateHash = (): number => {
    const now = new Date();
    const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    let hash = 0;
    for (let i = 0; i < dateKey.length; i++) {
        hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
    }
    return hash;
};

/**
 * Main Dashboard Page.
 * Displays quick backlog statistics, "What to play next?" top priority showcase,
 * "Game of the Day" daily random spotlight, and quick navigation actions.
 */
const DashboardPage: React.FC<DashboardPageProps> = ({ className = '' }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();

    const [shuffleOffset, setShuffleOffset] = useState(0);
    const [inspectedGame, setInspectedGame] = useState<BacklogItem | null>(
        null
    );

    const { data: games = [], isLoading: isLoadingGames } = useQuery({
        queryKey: ['backlog'],
        queryFn: getBacklog
    });

    const { data: weights } = useQuery({
        queryKey: ['user-scoring-weights'],
        queryFn: getUserScoringWeights
    });

    // Compute statistics
    const stats = useMemo(() => {
        const total = games.length;
        const playing = games.filter(
            (g) => g.status?.toLowerCase() === 'playing'
        ).length;
        const completed = games.filter(
            (g) => g.status?.toLowerCase() === 'completed' || g.completion_date
        ).length;
        const pending = games.filter(
            (g) =>
                !g.completion_date &&
                g.status?.toLowerCase() !== 'completed' &&
                g.status?.toLowerCase() !== 'playing'
        ).length;

        return { total, playing, completed, pending };
    }, [games]);

    // Eligible uncompleted games
    const eligibleGames = useMemo(() => {
        return games.filter(
            (g) => !g.completion_date && g.status?.toLowerCase() !== 'completed'
        );
    }, [games]);

    // Compute #1 recommended next game
    const topRecommendedGame = useMemo<BacklogItem | null>(() => {
        if (eligibleGames.length === 0) return null;
        if (!weights) return eligibleGames[0];

        const sorted = [...eligibleGames].sort((a, b) => {
            const scoreA = calculateCustomPriority(a, weights);
            const scoreB = calculateCustomPriority(b, weights);
            return scoreB - scoreA;
        });

        return sorted[0];
    }, [eligibleGames, weights]);

    // Compute "Game of the Day" (excludes topRecommendedGame if 2+ games exist so both spotlights differ)
    const gameOfTheDay = useMemo<BacklogItem | null>(() => {
        const pool =
            eligibleGames.length > 1 && topRecommendedGame
                ? eligibleGames.filter((g) => g.id !== topRecommendedGame.id)
                : eligibleGames.length > 0
                  ? eligibleGames
                  : games;

        if (pool.length === 0) return null;

        const index = (getDailyDateHash() + shuffleOffset) % pool.length;
        return pool[index];
    }, [eligibleGames, games, topRecommendedGame, shuffleOffset]);

    const topPriorityScore = useMemo(() => {
        if (!topRecommendedGame || !weights) return null;
        return calculateCustomPriority(topRecommendedGame, weights);
    }, [topRecommendedGame, weights]);

    const gameOfTheDayScore = useMemo(() => {
        if (!gameOfTheDay || !weights) return null;
        return calculateCustomPriority(gameOfTheDay, weights);
    }, [gameOfTheDay, weights]);

    const handleEditGame = (gameId: string) => {
        setInspectedGame(null);
        navigate({ to: `/games/edit-game/${gameId}` });
    };

    const metricCards = [
        {
            label: t('dashboard.totalGames'),
            value: isLoadingGames ? '-' : stats.total,
            valueClass: '',
            subLabel: t('dashboard.registered'),
            icon: <Gamepad2 className="w-3.5 h-3.5 mr-1" />
        },
        {
            label: t('addGame.statusPlaying'),
            value: isLoadingGames ? '-' : stats.playing,
            valueClass: 'text-primary',
            subLabel: t('dashboard.inProgress'),
            icon: <Play className="w-3.5 h-3.5 mr-1 text-primary" />
        },
        {
            label: t('addGame.statusCompleted'),
            value: isLoadingGames ? '-' : stats.completed,
            valueClass: 'text-green-500',
            subLabel: t('dashboard.finished'),
            icon: <Trophy className="w-3.5 h-3.5 mr-1 text-green-500" />
        },
        {
            label: t('addGame.statusPending'),
            value: isLoadingGames ? '-' : stats.pending,
            valueClass: 'text-amber-500',
            subLabel: t('dashboard.waiting'),
            icon: <Clock className="w-3.5 h-3.5 mr-1 text-amber-500" />
        }
    ];

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className={`space-y-6 ${className}`}
        >
            {/* Header Greeting */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start justify-between sm:justify-start gap-2">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {t('appLayout.dashboard')}
                        </h1>
                        <p className="text-sm text-muted-foreground mt-0.5">
                            {t('dashboard.subtitle')}
                        </p>
                    </div>
                    <ScreenOnboarding screen="dashboard" />
                </div>

                <Button
                    onClick={() => navigate({ to: '/games/add-game' })}
                    className="w-full sm:w-auto h-11 sm:h-10 min-h-11 text-sm font-semibold active:scale-95 transition-transform"
                >
                    <Plus className="w-4 h-4 mr-2" />
                    {t('appLayout.addGame')}
                </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                {metricCards.map((m, idx) => (
                    <motion.div
                        key={m.label}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: idx * 0.04 }}
                    >
                        <Card className="border-border p-0 gap-0">
                            <CardHeader className="p-4 pb-1.5">
                                <CardDescription className="text-xs font-medium">
                                    {m.label}
                                </CardDescription>
                                <CardTitle
                                    className={`text-2xl font-bold ${m.valueClass}`}
                                >
                                    {m.value}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0">
                                <div className="flex items-center text-xs text-muted-foreground">
                                    {m.icon}
                                    <span>{m.subLabel}</span>
                                </div>
                            </CardContent>
                        </Card>
                    </motion.div>
                ))}
            </div>

            {/* Dual Hero Spotlights: What to Play Next? (#12) & Game of the Day (#11) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch">
                <FeaturedGameCard
                    badgeText={t('dashboard.smartRecommendation')}
                    badgeIcon={<Sparkles className="w-3 h-3 mr-1" />}
                    title={t('dashboard.whatToPlayNext')}
                    description={t('dashboard.recommendationExplanation')}
                    game={topRecommendedGame}
                    priorityScore={topPriorityScore}
                    accentVariant="primary"
                    onInspectGame={setInspectedGame}
                    onEditGame={handleEditGame}
                    onViewCatalog={() => navigate({ to: '/games' })}
                    onAddGame={() => navigate({ to: '/games/add-game' })}
                    emptyText={t('dashboard.emptyBacklog')}
                />

                <FeaturedGameCard
                    badgeText={t('dashboard.gameOfTheDayBadge')}
                    badgeIcon={<Dices className="w-3 h-3 mr-1" />}
                    title={t('dashboard.gameOfTheDayTitle')}
                    description={t('dashboard.gameOfTheDayExplanation')}
                    game={gameOfTheDay}
                    priorityScore={gameOfTheDayScore}
                    accentVariant="amber"
                    onInspectGame={setInspectedGame}
                    onEditGame={handleEditGame}
                    onViewCatalog={() => navigate({ to: '/games' })}
                    onAddGame={() => navigate({ to: '/games/add-game' })}
                    onShuffle={
                        games.length > 1
                            ? () => setShuffleOffset((prev) => prev + 1)
                            : undefined
                    }
                    emptyText={t('dashboard.emptyBacklog')}
                />
            </div>

            {/* Quick Links Section */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card
                    onClick={() => navigate({ to: '/games' })}
                    className="border-border hover:border-primary/50 transition-colors cursor-pointer p-3.5 gap-0 flex flex-row items-center justify-between touch-manipulation active:scale-[0.99]"
                >
                    <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Gamepad2 className="w-5 h-5" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold">
                                {t('appLayout.myGames')}
                            </h4>
                            <p className="text-xs text-muted-foreground">
                                {t('dashboard.browseAll')}
                            </p>
                        </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Card>

                <Card
                    onClick={() => navigate({ to: '/games/rating-config' })}
                    className="border-border hover:border-primary/50 transition-colors cursor-pointer p-3.5 gap-0 flex flex-row items-center justify-between touch-manipulation active:scale-[0.99]"
                >
                    <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold">
                                {t('appLayout.ratingConfig')}
                            </h4>
                            <p className="text-xs text-muted-foreground">
                                {t('dashboard.adjustWeights')}
                            </p>
                        </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Card>

                <Card
                    onClick={() => navigate({ to: '/games/import' })}
                    className="border-border hover:border-primary/50 transition-colors cursor-pointer p-3.5 gap-0 flex flex-row items-center justify-between touch-manipulation active:scale-[0.99]"
                >
                    <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Download className="w-5 h-5" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold">
                                {t('dashboard.importGames')}
                            </h4>
                            <p className="text-xs text-muted-foreground">
                                {t('dashboard.importGamesDesc')}
                            </p>
                        </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Card>
            </div>

            {/* Game Details Modal when inspecting a spotlighted game */}
            <GameDetailsModal
                game={inspectedGame}
                open={Boolean(inspectedGame)}
                onClose={() => setInspectedGame(null)}
                onEdit={handleEditGame}
            />
        </motion.div>
    );
};

export default DashboardPage;
