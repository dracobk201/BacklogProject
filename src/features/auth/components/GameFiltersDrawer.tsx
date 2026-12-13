import React from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal, RotateCcw, Check } from 'lucide-react';
import { platformsData } from '../../../data/platforms';
import {
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger
} from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import {
    countActiveAdvancedFilters,
    type GameAdvancedFilters,
    type TriStateFilter
} from '../../../utils/gameFilters';

export interface GameFiltersDrawerProps {
    filters: GameAdvancedFilters;
    onChange: (updated: GameAdvancedFilters) => void;
    onReset: () => void;
    matchingCount: number;
}

interface TriStateSelectorProps {
    label: string;
    value: TriStateFilter;
    onSelect: (val: TriStateFilter) => void;
    allLabel: string;
    yesLabel: string;
    noLabel: string;
}

const TriStateSelector: React.FC<TriStateSelectorProps> = ({
    label,
    value,
    onSelect,
    allLabel,
    yesLabel,
    noLabel
}) => {
    const options: Array<{ key: TriStateFilter; text: string }> = [
        { key: 'all', text: allLabel },
        { key: 'yes', text: yesLabel },
        { key: 'no', text: noLabel }
    ];

    return (
        <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-xs sm:text-sm font-medium text-foreground">
                {label}
            </span>
            <div className="inline-flex rounded-xl bg-muted/60 p-1 border border-border">
                {options.map((opt) => (
                    <button
                        key={opt.key}
                        type="button"
                        onClick={() => onSelect(opt.key)}
                        className={`px-2.5 py-1.5 min-h-9 rounded-lg text-xs font-semibold transition-all touch-manipulation ${
                            value === opt.key
                                ? 'bg-background text-primary shadow-xs'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        {opt.text}
                    </button>
                ))}
            </div>
        </div>
    );
};

/**
 * Mobile-First Advanced Filters Bottom Sheet (Drawer).
 * Allows filtering the backlog by platform, priority/excitement score range,
 * duration hours, critic/Steam rating, start & end dates, and boolean flags.
 */
export const GameFiltersDrawer: React.FC<GameFiltersDrawerProps> = ({
    filters,
    onChange,
    onReset,
    matchingCount
}) => {
    const { t } = useTranslation();
    const activeCount = countActiveAdvancedFilters(filters);

    const updateField = <K extends keyof GameAdvancedFilters>(
        key: K,
        val: GameAdvancedFilters[K]
    ) => {
        onChange({
            ...filters,
            [key]: val
        });
    };

    return (
        <Drawer showSwipeHandle>
            <DrawerTrigger
                render={
                    <Button
                        type="button"
                        variant={activeCount > 0 ? 'secondary' : 'outline'}
                        className={`h-11 min-h-11 text-xs sm:text-sm font-semibold shrink-0 ${
                            activeCount > 0
                                ? 'border-primary/40 bg-primary/10 text-primary'
                                : ''
                        }`}
                    />
                }
            >
                <SlidersHorizontal className="w-4 h-4 mr-1.5" />
                <span>{t('games.filters.advancedBtn')}</span>
                {activeCount > 0 && (
                    <Badge
                        variant="default"
                        className="ml-1.5 px-1.5 py-0 text-[10px] h-5 min-w-5 flex items-center justify-center"
                    >
                        {activeCount}
                    </Badge>
                )}
            </DrawerTrigger>

            <DrawerContent className="max-w-2xl mx-auto">
                <DrawerHeader className="border-b border-border pb-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="text-left">
                            <DrawerTitle className="text-base sm:text-lg font-bold">
                                {t('games.filters.title')}
                            </DrawerTitle>
                            <DrawerDescription className="text-xs">
                                {t('games.filters.subtitle')}
                            </DrawerDescription>
                        </div>
                        {activeCount > 0 && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={onReset}
                                className="min-h-10 text-xs font-semibold text-muted-foreground hover:text-foreground"
                            >
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                {t('games.filters.clearAll')}
                            </Button>
                        )}
                    </div>
                </DrawerHeader>

                <div className="overflow-y-auto p-4 space-y-5 max-h-[68dvh]">
                    {/* Platform Filter */}
                    <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">
                            {t('addGame.platform')}
                        </Label>
                        <Select
                            value={filters.platform}
                            onValueChange={(val) => {
                                if (val) updateField('platform', val);
                            }}
                        >
                            <SelectTrigger className="min-h-11">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="max-h-72">
                                <SelectItem value="all">
                                    {t('games.filters.allPlatforms')}
                                </SelectItem>
                                {platformsData.map((company) => (
                                    <SelectGroup key={company.company}>
                                        <SelectLabel className="font-bold text-primary">
                                            {company.company}
                                        </SelectLabel>
                                        {company.consoles.map((c) => (
                                            <SelectItem key={c.id} value={c.id}>
                                                {c.name}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Numeric Ranges Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Priority Score (0 - 10) */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('games.filters.priorityRange')} (0 - 10)
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="number"
                                    min="0"
                                    max="10"
                                    step="0.5"
                                    placeholder={t('games.filters.min')}
                                    value={filters.minPriority}
                                    onChange={(e) =>
                                        updateField(
                                            'minPriority',
                                            e.target.value
                                        )
                                    }
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="number"
                                    min="0"
                                    max="10"
                                    step="0.5"
                                    placeholder={t('games.filters.max')}
                                    value={filters.maxPriority}
                                    onChange={(e) =>
                                        updateField(
                                            'maxPriority',
                                            e.target.value
                                        )
                                    }
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>

                        {/* Excitement (0.5 - 5) */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('addGame.excitement')} (0.5 - 5)
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="number"
                                    min="0.5"
                                    max="5"
                                    step="0.5"
                                    placeholder={t('games.filters.min')}
                                    value={filters.minExcitement}
                                    onChange={(e) =>
                                        updateField(
                                            'minExcitement',
                                            e.target.value
                                        )
                                    }
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="number"
                                    min="0.5"
                                    max="5"
                                    step="0.5"
                                    placeholder={t('games.filters.max')}
                                    value={filters.maxExcitement}
                                    onChange={(e) =>
                                        updateField(
                                            'maxExcitement',
                                            e.target.value
                                        )
                                    }
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>

                        {/* Length Hours */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('addGame.lengthHours')}
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="number"
                                    min="0"
                                    placeholder={t('games.filters.min')}
                                    value={filters.minHours}
                                    onChange={(e) =>
                                        updateField('minHours', e.target.value)
                                    }
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="number"
                                    min="0"
                                    placeholder={t('games.filters.max')}
                                    value={filters.maxHours}
                                    onChange={(e) =>
                                        updateField('maxHours', e.target.value)
                                    }
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>

                        {/* Critic / Steam Rating (0 - 100) */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('games.filters.ratingRange')} (0 - 100)
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="number"
                                    min="0"
                                    max="100"
                                    placeholder={t('games.filters.min')}
                                    value={filters.minRating}
                                    onChange={(e) =>
                                        updateField('minRating', e.target.value)
                                    }
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="number"
                                    min="0"
                                    max="100"
                                    placeholder={t('games.filters.max')}
                                    value={filters.maxRating}
                                    onChange={(e) =>
                                        updateField('maxRating', e.target.value)
                                    }
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Date Ranges */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('addGame.startDate')}
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="date"
                                    value={filters.startDateFrom}
                                    onChange={(e) =>
                                        updateField(
                                            'startDateFrom',
                                            e.target.value
                                        )
                                    }
                                    aria-label={`${t('addGame.startDate')} ${t('games.filters.from')}`}
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="date"
                                    value={filters.startDateTo}
                                    onChange={(e) =>
                                        updateField(
                                            'startDateTo',
                                            e.target.value
                                        )
                                    }
                                    aria-label={`${t('addGame.startDate')} ${t('games.filters.to')}`}
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {t('addGame.completionDate')}
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    type="date"
                                    value={filters.endDateFrom}
                                    onChange={(e) =>
                                        updateField(
                                            'endDateFrom',
                                            e.target.value
                                        )
                                    }
                                    aria-label={`${t('addGame.completionDate')} ${t('games.filters.from')}`}
                                    className="min-h-10 text-xs"
                                />
                                <Input
                                    type="date"
                                    value={filters.endDateTo}
                                    onChange={(e) =>
                                        updateField('endDateTo', e.target.value)
                                    }
                                    aria-label={`${t('addGame.completionDate')} ${t('games.filters.to')}`}
                                    className="min-h-10 text-xs"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Boolean Status Tri-State Selectors */}
                    <div className="space-y-2 pt-2 border-t border-border">
                        <TriStateSelector
                            label={t('addGame.dropped')}
                            value={filters.dropped}
                            onSelect={(v) => updateField('dropped', v)}
                            allLabel={t('games.filters.all')}
                            yesLabel={t('games.filters.yes')}
                            noLabel={t('games.filters.no')}
                        />
                        <TriStateSelector
                            label={t('addGame.beatenBefore')}
                            value={filters.beatenBefore}
                            onSelect={(v) => updateField('beatenBefore', v)}
                            allLabel={t('games.filters.all')}
                            yesLabel={t('games.filters.yes')}
                            noLabel={t('games.filters.no')}
                        />
                        <TriStateSelector
                            label={t('addGame.recommended')}
                            value={filters.recommended}
                            onSelect={(v) => updateField('recommended', v)}
                            allLabel={t('games.filters.all')}
                            yesLabel={t('games.filters.yes')}
                            noLabel={t('games.filters.no')}
                        />
                    </div>
                </div>

                <DrawerFooter className="border-t border-border pt-3 flex-row gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onReset}
                        className="flex-1 min-h-11 text-xs font-semibold"
                    >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        {t('games.filters.clearAll')}
                    </Button>
                    <DrawerClose
                        render={
                            <Button
                                type="button"
                                className="flex-1 min-h-11 text-xs font-semibold"
                            />
                        }
                    >
                        <Check className="w-4 h-4 mr-1.5" />
                        {t('games.filters.showResults', {
                            count: matchingCount
                        })}
                    </DrawerClose>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
};

export default GameFiltersDrawer;
