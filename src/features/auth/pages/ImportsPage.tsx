import React, { useState, useMemo, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import {
    ArrowLeft,
    Download,
    UploadCloud,
    FileSpreadsheet,
    Gamepad2,
    CheckCircle2,
    AlertTriangle,
    Info,
    Loader2,
    ShieldCheck,
    ExternalLink,
    Key,
    Sparkles,
    Calendar,
    Award,
    ThumbsUp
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
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';
import { getBacklog, addGamesBatch } from '../../../services/backlogService';
import {
    fetchSteamLibrary,
    parsePlayniteOrJsonFile,
    parseCsvFile,
    analyzeDuplicates,
    enrichImportCandidates,
    getSampleCsvTemplate,
    type ImportCandidateItem,
    type ImportCandidate,
    type BatchEnrichedMetadata
} from '../../../services/importService';
import { getPlatformNameById } from '../../../data/platforms';
import {
    openOverlayBrowser,
    openSteamIdLookupOverlay
} from '../../../utils/browser';
import { ScreenOnboarding } from '../../core/components/ScreenOnboarding';
import type { GameStatus, GameType } from '../../../types/addGame.types';
import type { BacklogItem } from '../../../types/database.types';

export interface ImportsPageProps {
    className?: string;
}

type ImportSourceTab = 'steam' | 'file' | 'consoles';

/**
 * Imports Page.
 * Allows users to bulk-import games from Steam (1-click direct sync with Steam ID lookup overlay),
 * Playnite JSON, or universal CSV files while automatically enriching release years & ratings
 * and preventing duplicates without polluting the user Notes field.
 */
const ImportsPage: React.FC<ImportsPageProps> = ({ className = '' }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Navigation and tab state
    const [activeTab, setActiveTab] = useState<ImportSourceTab>('steam');

    // Steam input state
    const [steamIdentifier, setSteamIdentifier] = useState('');
    const [steamApiKey, setSteamApiKey] = useState(() => {
        try {
            return localStorage.getItem('bp_steam_api_key') || '';
        } catch {
            return '';
        }
    });
    const [showApiKeyInput, setShowApiKeyInput] = useState(() => {
        try {
            return Boolean(localStorage.getItem('bp_steam_api_key'));
        } catch {
            return false;
        }
    });
    const [steamError, setSteamError] = useState<string | null>(null);
    const [isFetchingSteam, setIsFetchingSteam] = useState(false);

    // Analysis & enrichment state
    const [importedItems, setImportedItems] = useState<ImportCandidateItem[]>(
        []
    );
    const [duplicatesCount, setDuplicatesCount] = useState(0);
    const [filterQuery, setFilterQuery] = useState('');
    const [onlyShowNew, setOnlyShowNew] = useState(false);
    const [enrichProgress, setEnrichProgress] = useState<{
        active: boolean;
        completed: number;
        total: number;
    }>({ active: false, completed: 0, total: 0 });

    // Import options
    const [tagNeedsReview, setTagNeedsReview] = useState(true);
    const [defaultStatusOption, setDefaultStatusOption] = useState<
        'pending' | 'auto'
    >('pending');

    // Confirmation dialog
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);

    // Load existing backlog to detect duplicates
    const { data: existingBacklog = [], isLoading: isLoadingBacklog } =
        useQuery({
            queryKey: ['backlog'],
            queryFn: getBacklog
        });

    /**
     * Merges batch enrichment updates (release_year, rating, steam_rating, cover_url)
     * progressively into the preview candidates state.
     */
    const applyEnrichmentUpdates = (
        updates: Map<string, BatchEnrichedMetadata>
    ) => {
        setImportedItems((prev) =>
            prev.map((item) => {
                const meta = updates.get(item.tempId);
                if (!meta) return item;
                return {
                    ...item,
                    game_id: meta.game_id || item.game_id || null,
                    steam_app_id: meta.steam_app_id || item.steam_app_id,
                    cover_url: item.cover_url || meta.cover_url,
                    release_year: item.release_year ?? meta.release_year,
                    rating: item.rating ?? meta.rating,
                    steam_rating: item.steam_rating ?? meta.steam_rating
                };
            })
        );
    };

    /**
     * Applies duplicate detection to raw candidates, updates page state,
     * and launches background metadata enrichment for release years & ratings.
     */
    const processCandidates = async (candidates: ImportCandidate[]) => {
        if (candidates.length === 0) {
            toast.warn(t('imports.noGamesFound'));
            return;
        }

        const analysis = analyzeDuplicates(candidates, existingBacklog);
        setImportedItems(analysis.items);
        setDuplicatesCount(analysis.duplicatesCount);

        toast.info(
            t('imports.analysisCompleteToast', {
                total: analysis.totalFound,
                duplicates: analysis.duplicatesCount,
                newCount: analysis.newCandidatesCount
            })
        );

        const toEnrichCount = analysis.items.filter(
            (i) =>
                !i.isDuplicate &&
                (i.release_year === null ||
                    i.rating === null ||
                    i.steam_rating === null)
        ).length;

        if (toEnrichCount > 0) {
            setEnrichProgress({
                active: true,
                completed: 0,
                total: toEnrichCount
            });
            try {
                await enrichImportCandidates(analysis.items, {
                    onProgress: (completed, total) => {
                        setEnrichProgress({
                            active: completed < total,
                            completed,
                            total
                        });
                    },
                    onBatchResolved: applyEnrichmentUpdates
                });
            } finally {
                setEnrichProgress((prev) => ({ ...prev, active: false }));
            }
        }
    };

    /**
     * Fetches public Steam library using the backend Edge Function or native CapacitorHttp.
     */
    const handleFetchSteam = async (e: React.FormEvent) => {
        e.preventDefault();
        setSteamError(null);
        if (!steamIdentifier.trim()) {
            toast.warn(t('imports.steamInputRequired'));
            return;
        }

        setIsFetchingSteam(true);
        try {
            if (steamApiKey.trim()) {
                try {
                    localStorage.setItem(
                        'bp_steam_api_key',
                        steamApiKey.trim()
                    );
                } catch {
                    // ignore
                }
            }
            const candidates = await fetchSteamLibrary(
                steamIdentifier,
                steamApiKey
            );
            setIsFetchingSteam(false);
            await processCandidates(candidates);
            setSteamError(null);
        } catch (err) {
            const msg =
                err instanceof Error ? err.message : t('imports.fetchError');
            setSteamError(msg);
            setShowApiKeyInput(true);
            toast.error(msg);
            setIsFetchingSteam(false);
        }
    };

    /**
     * Handles file selection (Playnite JSON or CSV).
     */
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const content = event.target?.result as string;
            if (!content) return;

            try {
                let candidates: ImportCandidate[] = [];
                if (file.name.endsWith('.json')) {
                    candidates = parsePlayniteOrJsonFile(content);
                } else if (file.name.endsWith('.csv')) {
                    candidates = parseCsvFile(content);
                } else {
                    toast.error(t('imports.unsupportedFileType'));
                    return;
                }

                void processCandidates(candidates);
            } catch (err) {
                const msg =
                    err instanceof Error
                        ? err.message
                        : t('imports.fileParseError');
                toast.error(msg);
            } finally {
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
        };

        reader.readAsText(file);
    };

    /**
     * Downloads a sample CSV template for the user.
     */
    const handleDownloadTemplate = () => {
        const csv = getSampleCsvTemplate();
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', 'backlog_games_template.csv');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    /**
     * Toggles selection state for an individual item.
     */
    const toggleItemSelection = (tempId: string) => {
        setImportedItems((prev) =>
            prev.map((item) =>
                item.tempId === tempId
                    ? { ...item, selected: !item.selected }
                    : item
            )
        );
    };

    /**
     * Selects or deselects all eligible (non-duplicate) items.
     */
    const toggleSelectAll = (select: boolean) => {
        setImportedItems((prev) =>
            prev.map((item) =>
                item.isDuplicate ? item : { ...item, selected: select }
            )
        );
    };

    // Filtered list for search view
    const displayedItems = useMemo(() => {
        return importedItems.filter((item) => {
            if (onlyShowNew && item.isDuplicate) return false;
            if (!filterQuery) return true;
            return item.game_title
                .toLowerCase()
                .includes(filterQuery.toLowerCase());
        });
    }, [importedItems, filterQuery, onlyShowNew]);

    // Count of currently selected items to import
    const selectedCount = useMemo(() => {
        return importedItems.filter((i) => i.selected && !i.isDuplicate).length;
    }, [importedItems]);

    // Mutation to batch insert games into Supabase
    const batchImportMutation = useMutation({
        mutationFn: async () => {
            const itemsToImport = importedItems.filter(
                (i) => i.selected && !i.isDuplicate
            );

            const payload: Omit<BacklogItem, 'id' | 'user_id'>[] =
                itemsToImport.map((item) => {
                    let assignedStatus: GameStatus = item.status;
                    if (defaultStatusOption === 'auto') {
                        const hours =
                            item.length_hours ||
                            Math.round((item.playtime_minutes || 0) / 60);
                        if (hours >= 20) assignedStatus = 'completed';
                        else if (hours > 0) assignedStatus = 'playing';
                        else assignedStatus = 'pending';
                    }

                    // If tagNeedsReview is true, leaving game_type as null flags the game for review
                    // without polluting the user's personal Notes field.
                    const assignedGameType: GameType | null = tagNeedsReview
                        ? null
                        : ('Indie' as GameType);

                    return {
                        game_title: item.game_title,
                        cover_url: item.cover_url,
                        platform: item.platform,
                        release_year: item.release_year ?? null,
                        rating: item.rating ?? null,
                        steam_rating: item.steam_rating ?? null,
                        length_hours: item.length_hours ?? null,
                        game_type: assignedGameType,
                        status: assignedStatus,
                        start_date:
                            assignedStatus === 'playing'
                                ? new Date().toISOString()
                                : null,
                        completion_date:
                            assignedStatus === 'completed'
                                ? new Date().toISOString()
                                : null,
                        excitement: 3,
                        dropped: false,
                        beaten_before: assignedStatus === 'completed',
                        recommended: false,
                        notes: item.notes?.trim() || null,
                        import_source: item.import_source ?? 'steam',
                        game_id:
                            item.game_id ||
                            `imported-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                        steam_app_id: item.steam_app_id,
                        deleted_at: null
                    };
                });

            return await addGamesBatch(payload);
        },
        onSuccess: (inserted) => {
            queryClient.invalidateQueries({ queryKey: ['backlog'] });
            toast.success(
                t('imports.successToast', { count: inserted.length })
            );
            setIsConfirmOpen(false);
            navigate({ to: '/games' });
        },
        onError: (err) => {
            const msg =
                err instanceof Error ? err.message : t('imports.importFailed');
            toast.error(msg);
            setIsConfirmOpen(false);
        }
    });

    const tabs: Array<{
        key: ImportSourceTab;
        label: string;
        icon: React.ReactNode;
        recommended?: boolean;
    }> = [
        {
            key: 'steam',
            label: 'Steam',
            icon: <Gamepad2 className="w-4 h-4 shrink-0" />,
            recommended: true
        },
        {
            key: 'file',
            label: 'Playnite / CSV',
            icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />
        },
        {
            key: 'consoles',
            label: 'PSN & Xbox',
            icon: <ShieldCheck className="w-4 h-4 shrink-0" />
        }
    ];

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className={`space-y-6 max-w-4xl mx-auto py-2 pb-16 ${className}`}
        >
            {/* Top Navigation & Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center space-x-3">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => navigate({ to: '/games' })}
                        className="h-11 w-11 rounded-full shrink-0"
                        aria-label={t('common.back')}
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </Button>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {t('imports.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            {t('imports.subtitle')}
                        </p>
                    </div>
                </div>
                <ScreenOnboarding screen="imports" />
            </div>

            {/* Source Tab Selector with Animated Pill */}
            <div className="grid grid-cols-3 gap-2 p-1 bg-muted/60 rounded-xl border border-border">
                {tabs.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={`relative flex items-center justify-center space-x-1.5 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-11 ${
                                isActive
                                    ? 'text-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            {isActive && (
                                <motion.span
                                    layoutId="imports-active-tab"
                                    transition={{
                                        type: 'spring',
                                        stiffness: 400,
                                        damping: 30
                                    }}
                                    className="absolute inset-0 rounded-lg bg-background shadow-sm"
                                />
                            )}
                            <span className="relative z-10 flex items-center space-x-1.5 truncate">
                                {tab.icon}
                                <span className="truncate">{tab.label}</span>
                                {tab.recommended && (
                                    <Badge
                                        variant="secondary"
                                        className="hidden sm:inline-flex text-[10px] py-0 px-1 ml-1 bg-primary/10 text-primary"
                                    >
                                        {t('imports.badgeRecommended')}
                                    </Badge>
                                )}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* TAB CONTENT: STEAM */}
            {activeTab === 'steam' && (
                <Card className="border-border">
                    <CardHeader className="pb-3">
                        <div className="flex items-center space-x-2">
                            <Badge
                                variant="secondary"
                                className="bg-primary/10 text-primary text-xs"
                            >
                                1-Click Sync
                            </Badge>
                        </div>
                        <CardTitle className="text-lg font-bold mt-1">
                            {t('imports.steamCardTitle')}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm">
                            {t('imports.steamCardDesc')}
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        {/* Error Callout if previous attempt failed */}
                        {steamError && (
                            <div className="rounded-xl bg-destructive/10 border border-destructive/25 p-4 space-y-3 text-xs">
                                <div className="flex items-center font-bold text-destructive">
                                    <AlertTriangle className="w-4 h-4 mr-1.5 shrink-0" />
                                    <span>{t('imports.errorNoticeTitle')}</span>
                                </div>
                                <p className="text-foreground leading-relaxed">
                                    {steamError}
                                </p>
                                <div className="pt-1 text-[11px] text-muted-foreground space-y-1.5">
                                    <p className="font-semibold text-foreground">
                                        {t('imports.howToFixTitle')}:
                                    </p>
                                    <p>• {t('imports.howToFixStep1')}</p>
                                    <p>• {t('imports.howToFixStep2')}</p>
                                    <p>• {t('imports.howToFixStep3')}</p>
                                </div>
                                <div className="pt-1">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void openOverlayBrowser(
                                                'https://steamcommunity.com/dev/apikey'
                                            )
                                        }
                                        className="inline-flex items-center text-xs font-semibold text-primary hover:underline bg-primary/10 px-3 py-2 rounded-lg border border-primary/20 min-h-10"
                                    >
                                        <ExternalLink className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                        <span>
                                            {t('imports.getFreeApiKeyBtn')}
                                        </span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Requirement Notice */}
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3.5 space-y-1.5 text-xs text-foreground">
                            <div className="flex items-center font-semibold text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="w-4 h-4 mr-1.5 shrink-0" />
                                <span>
                                    {t('imports.steamRequirementTitle')}
                                </span>
                            </div>
                            <p className="text-muted-foreground leading-relaxed">
                                {t('imports.steamRequirementText')}
                            </p>
                        </div>

                        <form onSubmit={handleFetchSteam} className="space-y-4">
                            <div className="space-y-2">
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                                    <Label
                                        htmlFor="steam-id-input"
                                        className="text-xs font-semibold"
                                    >
                                        {t('imports.steamInputLabel')}
                                    </Label>
                                    {/* Direct Overlay Shortcut to find 17-digit Steam ID (#14) */}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            void openSteamIdLookupOverlay()
                                        }
                                        className="min-h-9 text-xs font-semibold text-primary border-primary/30 hover:bg-primary/10 self-start sm:self-auto"
                                    >
                                        <ExternalLink className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                        <span>
                                            {t('imports.findMySteamIdBtn')}
                                        </span>
                                    </Button>
                                </div>

                                <p className="text-[11px] text-muted-foreground">
                                    {t('imports.findMySteamIdHint')}
                                </p>

                                <div className="flex flex-col sm:flex-row gap-2">
                                    <Input
                                        id="steam-id-input"
                                        value={steamIdentifier}
                                        onChange={(e) =>
                                            setSteamIdentifier(e.target.value)
                                        }
                                        placeholder={t(
                                            'imports.steamInputPlaceholder'
                                        )}
                                        className="min-h-11 text-sm flex-1"
                                        disabled={isFetchingSteam}
                                    />
                                    <Button
                                        type="submit"
                                        disabled={
                                            isFetchingSteam || isLoadingBacklog
                                        }
                                        className="h-11 min-h-11 font-semibold shrink-0"
                                    >
                                        {isFetchingSteam ? (
                                            <>
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                {t('imports.fetching')}
                                            </>
                                        ) : (
                                            <>
                                                <Download className="w-4 h-4 mr-2" />
                                                {t('imports.fetchSteamBtn')}
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>

                            {/* Steam Web API Key Accordion / Section */}
                            <div className="pt-2 border-t border-border/60">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowApiKeyInput(!showApiKeyInput)
                                    }
                                    className="text-xs text-primary hover:underline flex items-center font-medium py-1 min-h-10"
                                >
                                    <Key className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                    <span>
                                        {showApiKeyInput
                                            ? t('imports.hideApiKey')
                                            : t('imports.showApiKey')}
                                    </span>
                                </button>

                                {showApiKeyInput && (
                                    <div className="mt-2 p-3 bg-muted/40 rounded-xl space-y-2 border border-border">
                                        <div className="flex items-center justify-between gap-2">
                                            <Label
                                                htmlFor="steam-api-key"
                                                className="text-xs font-semibold"
                                            >
                                                {t('imports.steamApiKeyLabel')}
                                            </Label>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void openOverlayBrowser(
                                                        'https://steamcommunity.com/dev/apikey'
                                                    )
                                                }
                                                className="text-[11px] text-primary hover:underline inline-flex items-center font-medium"
                                            >
                                                <span>
                                                    {t('imports.getFreeApiKey')}
                                                </span>
                                                <ExternalLink className="w-3 h-3 ml-1" />
                                            </button>
                                        </div>
                                        <Input
                                            id="steam-api-key"
                                            type="password"
                                            value={steamApiKey}
                                            onChange={(e) =>
                                                setSteamApiKey(e.target.value)
                                            }
                                            placeholder={t(
                                                'imports.steamApiKeyPlaceholder'
                                            )}
                                            className="min-h-10 text-xs"
                                            autoComplete="off"
                                        />
                                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                                            {t('imports.steamApiKeyHelp')}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </form>
                    </CardContent>
                </Card>
            )}

            {/* TAB CONTENT: FILE / PLAYNITE / CSV */}
            {activeTab === 'file' && (
                <Card className="border-border">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-lg font-bold">
                            {t('imports.fileCardTitle')}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm">
                            {t('imports.fileCardDesc')}
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        <div className="rounded-xl bg-muted/40 border border-border p-3.5 space-y-2 text-xs">
                            <div className="flex items-center font-semibold text-foreground">
                                <Info className="w-4 h-4 mr-1.5 text-primary shrink-0" />
                                <span>{t('imports.playniteInfoTitle')}</span>
                            </div>
                            <p className="text-muted-foreground leading-relaxed">
                                {t('imports.playniteInfoText')}
                            </p>
                        </div>

                        <div
                            onClick={() => fileInputRef.current?.click()}
                            className="border-2 border-dashed border-border hover:border-primary/50 transition-colors rounded-2xl p-6 sm:p-8 text-center cursor-pointer space-y-3 bg-muted/10 active:scale-[0.99] touch-manipulation"
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".json,.csv"
                                onChange={handleFileUpload}
                                className="hidden"
                            />
                            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
                                <UploadCloud className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-sm font-semibold">
                                    {t('imports.uploadPrompt')}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {t('imports.supportedFormats')}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-between p-3 rounded-xl bg-card border border-border">
                            <div>
                                <h4 className="text-xs font-semibold">
                                    {t('imports.templateTitle')}
                                </h4>
                                <p className="text-[11px] text-muted-foreground">
                                    {t('imports.templateSubtitle')}
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleDownloadTemplate}
                                className="min-h-10 text-xs font-medium"
                            >
                                <Download className="w-3.5 h-3.5 mr-1.5" />
                                {t('imports.downloadTemplate')}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* TAB CONTENT: CONSOLES (PSN / XBOX) */}
            {activeTab === 'consoles' && (
                <Card className="border-border">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-lg font-bold">
                            {t('imports.consolesCardTitle')}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm">
                            {t('imports.consolesCardDesc')}
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        <div className="space-y-3 text-xs sm:text-sm">
                            <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-2">
                                <h4 className="font-bold flex items-center text-foreground">
                                    <Gamepad2 className="w-4 h-4 mr-2 text-primary" />
                                    PlayStation Network & Xbox Live
                                </h4>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                    {t('imports.consolesStatusNotice')}
                                </p>
                            </div>

                            <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
                                <h4 className="font-bold text-foreground text-xs">
                                    {t('imports.consolesAlternativeTitle')}
                                </h4>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                    {t('imports.consolesAlternativeText')}
                                </p>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setActiveTab('file')}
                                    className="min-h-10 text-xs mt-2"
                                >
                                    <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                                    {t('imports.goToCsvImport')}
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* IMPORT PREVIEW & DUPLICATE VALIDATION SECTION */}
            {importedItems.length > 0 && (
                <Card className="border-border shadow-sm">
                    <CardHeader className="pb-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div>
                                <CardTitle className="text-lg font-bold flex items-center space-x-2">
                                    <CheckCircle2 className="w-5 h-5 text-primary" />
                                    <span>{t('imports.previewTitle')}</span>
                                </CardTitle>
                                <CardDescription className="text-xs sm:text-sm mt-0.5">
                                    {t('imports.previewDesc')}
                                </CardDescription>
                            </div>

                            <div className="flex flex-wrap gap-2 text-xs">
                                <Badge
                                    variant="outline"
                                    className="px-2.5 py-1"
                                >
                                    {t('imports.metricTotal', {
                                        count: importedItems.length
                                    })}
                                </Badge>
                                <Badge
                                    variant="secondary"
                                    className="px-2.5 py-1 bg-primary/10 text-primary"
                                >
                                    {t('imports.metricNew', {
                                        count:
                                            importedItems.length -
                                            duplicatesCount
                                    })}
                                </Badge>
                                {duplicatesCount > 0 && (
                                    <Badge
                                        variant="outline"
                                        className="px-2.5 py-1 border-amber-500/40 text-amber-500 bg-amber-500/5"
                                    >
                                        {t('imports.metricDuplicates', {
                                            count: duplicatesCount
                                        })}
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        {/* Live Enrichment Progress Banner (#1) */}
                        {enrichProgress.total > 0 && (
                            <div className="rounded-xl bg-primary/5 border border-primary/20 p-3 space-y-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center font-semibold text-primary">
                                        {enrichProgress.active ? (
                                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                        )}
                                        <span>
                                            {enrichProgress.active
                                                ? t(
                                                      'imports.enrichingProgress',
                                                      {
                                                          completed:
                                                              enrichProgress.completed,
                                                          total: enrichProgress.total
                                                      }
                                                  )
                                                : t(
                                                      'imports.enrichingComplete'
                                                  )}
                                        </span>
                                    </div>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                        {Math.round(
                                            (enrichProgress.completed /
                                                Math.max(
                                                    1,
                                                    enrichProgress.total
                                                )) *
                                                100
                                        )}
                                        %
                                    </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full bg-primary transition-all duration-300"
                                        style={{
                                            width: `${Math.round(
                                                (enrichProgress.completed /
                                                    Math.max(
                                                        1,
                                                        enrichProgress.total
                                                    )) *
                                                    100
                                            )}%`
                                        }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Duplicate Alert Banner */}
                        {duplicatesCount > 0 && (
                            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-start space-x-3 text-xs">
                                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                <div className="space-y-1">
                                    <p className="font-semibold text-amber-600 dark:text-amber-400">
                                        {t('imports.duplicateBannerTitle', {
                                            count: duplicatesCount
                                        })}
                                    </p>
                                    <p className="text-muted-foreground leading-relaxed">
                                        {t('imports.duplicateBannerText')}
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Import Preferences & Options */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-muted/30 border border-border">
                            <div className="flex items-center justify-between space-x-2">
                                <div>
                                    <Label
                                        htmlFor="review-tag"
                                        className="text-xs font-semibold cursor-pointer"
                                    >
                                        {t('imports.tagNeedsReview')}
                                    </Label>
                                    <p className="text-[11px] text-muted-foreground">
                                        {t('imports.tagNeedsReviewDesc')}
                                    </p>
                                </div>
                                <Switch
                                    id="review-tag"
                                    checked={tagNeedsReview}
                                    onCheckedChange={setTagNeedsReview}
                                />
                            </div>

                            <div className="flex items-center justify-between space-x-2">
                                <div>
                                    <Label
                                        htmlFor="smart-status"
                                        className="text-xs font-semibold cursor-pointer"
                                    >
                                        {t('imports.smartStatus')}
                                    </Label>
                                    <p className="text-[11px] text-muted-foreground">
                                        {t('imports.smartStatusDesc')}
                                    </p>
                                </div>
                                <Switch
                                    id="smart-status"
                                    checked={defaultStatusOption === 'auto'}
                                    onCheckedChange={(c) =>
                                        setDefaultStatusOption(
                                            c ? 'auto' : 'pending'
                                        )
                                    }
                                />
                            </div>
                        </div>

                        {/* Search and Selection Controls */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
                            <div className="flex flex-1 items-center gap-2">
                                <Input
                                    value={filterQuery}
                                    onChange={(e) =>
                                        setFilterQuery(e.target.value)
                                    }
                                    placeholder={t('imports.filterPlaceholder')}
                                    className="min-h-10 text-xs sm:text-sm"
                                />
                                {duplicatesCount > 0 && (
                                    <Button
                                        type="button"
                                        variant={
                                            onlyShowNew
                                                ? 'secondary'
                                                : 'outline'
                                        }
                                        size="sm"
                                        onClick={() =>
                                            setOnlyShowNew(!onlyShowNew)
                                        }
                                        className="min-h-10 text-xs shrink-0"
                                    >
                                        {onlyShowNew
                                            ? t('imports.showAll')
                                            : t('imports.hideDuplicates')}
                                    </Button>
                                )}
                            </div>

                            <div className="flex items-center space-x-2 self-end sm:self-auto">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => toggleSelectAll(true)}
                                    className="min-h-10 text-xs"
                                >
                                    {t('imports.selectAll')}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => toggleSelectAll(false)}
                                    className="min-h-10 text-xs"
                                >
                                    {t('imports.deselectAll')}
                                </Button>
                            </div>
                        </div>

                        {/* Candidate Games Scrollable List */}
                        <div className="border border-border rounded-xl divide-y divide-border/60 max-h-96 overflow-y-auto bg-card">
                            {displayedItems.length === 0 ? (
                                <div className="text-center py-8 text-xs text-muted-foreground">
                                    {t('imports.noMatchingGames')}
                                </div>
                            ) : (
                                displayedItems.map((item) => (
                                    <div
                                        key={item.tempId}
                                        onClick={() =>
                                            !item.isDuplicate &&
                                            toggleItemSelection(item.tempId)
                                        }
                                        className={`flex items-center space-x-3 p-3 transition-colors ${
                                            item.isDuplicate
                                                ? 'opacity-50 bg-muted/20 cursor-not-allowed'
                                                : 'hover:bg-muted/40 cursor-pointer active:scale-[0.99] touch-manipulation'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={item.selected}
                                            disabled={item.isDuplicate}
                                            onChange={() =>
                                                !item.isDuplicate &&
                                                toggleItemSelection(item.tempId)
                                            }
                                            className="w-4 h-4 rounded text-primary border-border focus:ring-primary shrink-0"
                                        />

                                        {item.cover_url ? (
                                            <img
                                                src={item.cover_url}
                                                alt={item.game_title}
                                                className="w-10 h-14 object-cover rounded shadow-xs shrink-0 border border-border"
                                                loading="lazy"
                                            />
                                        ) : (
                                            <div className="w-10 h-14 bg-muted rounded flex items-center justify-center text-muted-foreground shrink-0 border border-border">
                                                <Gamepad2 className="w-5 h-5" />
                                            </div>
                                        )}

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center space-x-2">
                                                <h4 className="text-xs sm:text-sm font-semibold truncate text-foreground">
                                                    {item.game_title}
                                                </h4>
                                                {item.isDuplicate && (
                                                    <Badge
                                                        variant="outline"
                                                        className="text-[10px] py-0 border-amber-500/40 text-amber-500 shrink-0"
                                                    >
                                                        {t(
                                                            'imports.badgeAlreadyInLibrary'
                                                        )}
                                                    </Badge>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 text-[11px] text-muted-foreground">
                                                <span>
                                                    {getPlatformNameById(
                                                        item.platform,
                                                        item.platform
                                                    )}
                                                </span>
                                                {item.release_year && (
                                                    <span className="inline-flex items-center text-foreground/80">
                                                        <Calendar className="w-3 h-3 mr-0.5" />
                                                        {item.release_year}
                                                    </span>
                                                )}
                                                {item.rating !== null &&
                                                    item.rating !==
                                                        undefined && (
                                                        <span className="inline-flex items-center text-emerald-600 dark:text-emerald-400 font-medium">
                                                            <Award className="w-3 h-3 mr-0.5" />
                                                            {item.rating}
                                                        </span>
                                                    )}
                                                {item.steam_rating !== null &&
                                                    item.steam_rating !==
                                                        undefined && (
                                                        <span className="inline-flex items-center text-sky-600 dark:text-sky-400 font-medium">
                                                            <ThumbsUp className="w-3 h-3 mr-0.5" />
                                                            {item.steam_rating}%
                                                        </span>
                                                    )}
                                                {item.playtime_minutes !==
                                                    undefined &&
                                                    item.playtime_minutes >
                                                        0 && (
                                                        <span>
                                                            •{' '}
                                                            {Math.round(
                                                                item.playtime_minutes /
                                                                    60
                                                            )}
                                                            h
                                                        </span>
                                                    )}
                                                {item.duplicateReason && (
                                                    <span className="text-amber-500 truncate">
                                                        • {item.duplicateReason}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Confirmation & Import Trigger Bar */}
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border">
                            <div className="text-xs text-muted-foreground text-center sm:text-left">
                                {t('imports.selectedSummary', {
                                    selected: selectedCount,
                                    total:
                                        importedItems.length - duplicatesCount
                                })}
                            </div>

                            <Button
                                type="button"
                                disabled={
                                    selectedCount === 0 ||
                                    batchImportMutation.isPending
                                }
                                onClick={() => setIsConfirmOpen(true)}
                                className="w-full sm:w-auto h-11 min-h-11 font-semibold text-xs sm:text-sm shadow-sm active:scale-95 transition-transform"
                            >
                                <Download className="w-4 h-4 mr-2" />
                                {t('imports.proceedBtn', {
                                    count: selectedCount
                                })}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* CONFIRMATION MODAL / DIALOG */}
            <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-bold flex items-center space-x-2">
                            <ShieldCheck className="w-5 h-5 text-primary" />
                            <span>{t('imports.modalTitle')}</span>
                        </DialogTitle>
                        <DialogDescription className="text-sm pt-2 leading-relaxed">
                            {t('imports.modalContent', {
                                count: selectedCount
                            })}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="p-3 bg-muted/40 rounded-xl space-y-1.5 text-xs text-muted-foreground">
                        <div className="flex justify-between">
                            <span>{t('imports.modalGamesToAdd')}:</span>
                            <span className="font-bold text-foreground">
                                {selectedCount}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span>{t('imports.modalDuplicatesSkipped')}:</span>
                            <span className="font-bold text-amber-500">
                                {duplicatesCount}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span>{t('imports.modalNeedsReviewStatus')}:</span>
                            <span className="font-bold text-foreground">
                                {tagNeedsReview
                                    ? t('imports.enabled')
                                    : t('imports.disabled')}
                            </span>
                        </div>
                    </div>

                    <DialogFooter className="flex-col sm:flex-row gap-2 pt-4">
                        <Button
                            variant="outline"
                            onClick={() => setIsConfirmOpen(false)}
                            disabled={batchImportMutation.isPending}
                            className="w-full sm:w-auto h-11 sm:h-10 min-h-11 text-xs"
                        >
                            {t('common.cancel')}
                        </Button>
                        <Button
                            onClick={() => batchImportMutation.mutate()}
                            disabled={batchImportMutation.isPending}
                            className="w-full sm:w-auto h-11 sm:h-10 min-h-11 font-semibold text-xs"
                        >
                            {batchImportMutation.isPending ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    {t('imports.importingInProgress')}
                                </>
                            ) : (
                                t('imports.confirmImportBtn', {
                                    count: selectedCount
                                })
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </motion.div>
    );
};

export default ImportsPage;
