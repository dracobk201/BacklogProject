import React from 'react';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';

export interface WeightSliderProps {
    label: string;
    description?: string;
    value: number;
    onChange: (value: number) => void;
    min?: number;
    max?: number;
    step?: number;
}

/**
 * Custom Weight Slider for scoring weights configuration.
 * Displays an inline description beneath each parameter label (replacing info icons)
 * and provides touch-optimized mobile controls with live numeric feedback.
 */
export const WeightSlider: React.FC<WeightSliderProps> = ({
    label,
    description,
    value = 50,
    onChange,
    min = 1,
    max = 100,
    step = 1
}) => {
    return (
        <div className="space-y-2 p-3.5 rounded-xl bg-card border border-border/70 shadow-xs">
            <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                    <Label className="text-xs sm:text-sm font-semibold text-foreground">
                        {label}
                    </Label>
                    {description && (
                        <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed">
                            {description}
                        </p>
                    )}
                </div>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-muted text-foreground min-w-9 text-center border border-border/50 shrink-0">
                    {value}
                </span>
            </div>

            <div className="pt-1.5 pb-1">
                <Slider
                    min={min}
                    max={max}
                    step={step}
                    value={value}
                    onValueChange={(val) => {
                        const num =
                            typeof val === 'number'
                                ? val
                                : Array.isArray(val)
                                  ? val[0]
                                  : 50;
                        onChange(num);
                    }}
                    className="touch-manipulation cursor-pointer"
                />
            </div>
        </div>
    );
};
