import React from 'react';
import { Star } from 'lucide-react';
import { motion } from 'motion/react';
import { hapticSelection } from '../../../utils/haptics';

export interface StarRatingInputProps {
    value: number;
    onChange?: (newValue: number) => void;
    readOnly?: boolean;
    size?: 'sm' | 'md' | 'lg';
    ariaLabelPrefix?: string;
    className?: string;
}

/**
 * Half-Star Rating Input & Display Component.
 * Supports 0.5 increments from 0.5 to 5.0 with mobile-friendly >=44x44px touch targets,
 * left/right half pointer detection, repeat-tap toggle between full and half star,
 * and spring micro-animations.
 */
export const StarRatingInput: React.FC<StarRatingInputProps> = ({
    value,
    onChange,
    readOnly = false,
    size = 'lg',
    ariaLabelPrefix = 'Rate excitement',
    className = ''
}) => {
    const safeValue = Math.max(
        0.5,
        Math.min(5, Math.round((Number(value) || 3) * 2) / 2)
    );

    const iconSizeClass =
        size === 'sm' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-7 h-7';

    const handleStarTap = (
        starIndex: number,
        e: React.MouseEvent<HTMLButtonElement>
    ) => {
        if (readOnly || !onChange) return;

        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        // Check if pointer X is on the left half of the button (when pointer coordinates exist)
        const isKeyboardActivate = e.detail === 0;
        let nextVal: number;

        if (isKeyboardActivate) {
            nextVal = safeValue === starIndex ? starIndex - 0.5 : starIndex;
        } else {
            const isLeftHalf = clickX > 0 && clickX < rect.width / 2;
            const candidate = isLeftHalf ? starIndex - 0.5 : starIndex;
            // Friendly thumb UX: tapping the already-selected full star toggles its .5 half-star
            if (candidate === safeValue) {
                nextVal =
                    safeValue % 1 === 0
                        ? Math.max(0.5, safeValue - 0.5)
                        : Math.min(5, safeValue + 0.5);
            } else {
                nextVal = candidate;
            }
        }

        hapticSelection();
        onChange(nextVal);
    };

    if (readOnly) {
        return (
            <div
                className={`inline-flex items-center gap-0.5 ${className}`}
                aria-label={`${safeValue} / 5`}
            >
                {[1, 2, 3, 4, 5].map((starIndex) => {
                    const fillFraction =
                        safeValue >= starIndex
                            ? 1
                            : safeValue >= starIndex - 0.5
                              ? 0.5
                              : 0;

                    return (
                        <span
                            key={starIndex}
                            className="relative inline-flex items-center justify-center"
                        >
                            <Star
                                className={`${iconSizeClass} text-muted-foreground/35`}
                            />
                            {fillFraction > 0 && (
                                <span
                                    className="absolute inset-y-0 left-0 overflow-hidden"
                                    style={{ width: `${fillFraction * 100}%` }}
                                >
                                    <Star
                                        className={`${iconSizeClass} fill-amber-400 text-amber-400`}
                                    />
                                </span>
                            )}
                        </span>
                    );
                })}
            </div>
        );
    }

    return (
        <div
            role="radiogroup"
            aria-label={ariaLabelPrefix}
            className={`flex items-center gap-1.5 py-1 ${className}`}
        >
            {[1, 2, 3, 4, 5].map((starIndex) => {
                const fillFraction =
                    safeValue >= starIndex
                        ? 1
                        : safeValue >= starIndex - 0.5
                          ? 0.5
                          : 0;

                return (
                    <motion.button
                        key={starIndex}
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={{
                            type: 'spring',
                            stiffness: 500,
                            damping: 22
                        }}
                        onClick={(e) => handleStarTap(starIndex, e)}
                        aria-label={`${ariaLabelPrefix}: ${starIndex}`}
                        className="relative p-1.5 rounded-xl hover:bg-muted/70 transition-colors touch-manipulation min-h-11 min-w-11 flex items-center justify-center"
                    >
                        <span className="relative inline-flex items-center justify-center">
                            <Star
                                className={`${iconSizeClass} text-muted-foreground/35 transition-colors`}
                            />
                            {fillFraction > 0 && (
                                <motion.span
                                    key={`${starIndex}-${fillFraction}`}
                                    initial={{ scale: 0.85 }}
                                    animate={{ scale: 1 }}
                                    transition={{
                                        type: 'spring',
                                        stiffness: 450,
                                        damping: 20
                                    }}
                                    className="absolute inset-y-0 left-0 overflow-hidden pointer-events-none"
                                    style={{
                                        width: `${fillFraction * 100}%`
                                    }}
                                >
                                    <Star
                                        className={`${iconSizeClass} fill-amber-400 text-amber-400`}
                                    />
                                </motion.span>
                            )}
                        </span>
                    </motion.button>
                );
            })}
        </div>
    );
};

export default StarRatingInput;
