import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface FieldInfoButtonProps {
    label: string;
    description: string;
    className?: string;
}

interface PopoverCoords {
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    placement: 'top' | 'bottom';
}

/**
 * Accessible, touch-friendly Info Icon Button that reveals a viewport-clamped
 * floating popover explaining the objective of a form field and how it impacts
 * backlog priority. Uses a Portal so Card overflow-hidden never clips it.
 */
export const FieldInfoButton: React.FC<FieldInfoButtonProps> = ({
    label,
    description,
    className = ''
}) => {
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState<PopoverCoords | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const tooltipRef = useRef<HTMLDivElement | null>(null);

    const updatePosition = useCallback(() => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const margin = 12;
        const viewportW = window.innerWidth;
        const viewportH = window.innerHeight;
        const width = Math.min(288, viewportW - margin * 2);

        const idealLeft = rect.left + rect.width / 2 - width / 2;
        const clampedLeft = Math.max(
            margin,
            Math.min(idealLeft, viewportW - width - margin)
        );

        const showBelow = rect.top < 140;
        if (showBelow) {
            setCoords({
                left: clampedLeft,
                top: rect.bottom + 8,
                width,
                placement: 'bottom'
            });
        } else {
            setCoords({
                left: clampedLeft,
                bottom: viewportH - rect.top + 8,
                width,
                placement: 'top'
            });
        }
    }, []);

    useEffect(() => {
        if (!open) return;

        const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node;
            const insideTrigger = triggerRef.current?.contains(target);
            const insideTooltip = tooltipRef.current?.contains(target);
            if (!insideTrigger && !insideTooltip) {
                setOpen(false);
            }
        };

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };

        const handleReposition = () => updatePosition();

        document.addEventListener('mousedown', handleOutsidePointer);
        document.addEventListener('touchstart', handleOutsidePointer);
        document.addEventListener('keydown', handleEscape);
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);

        return () => {
            document.removeEventListener('mousedown', handleOutsidePointer);
            document.removeEventListener('touchstart', handleOutsidePointer);
            document.removeEventListener('keydown', handleEscape);
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [open, updatePosition]);

    const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (!open) {
            updatePosition();
            setOpen(true);
        } else {
            setOpen(false);
        }
    };

    return (
        <span className={`inline-flex items-center ${className}`}>
            <button
                ref={triggerRef}
                type="button"
                onClick={handleToggle}
                aria-label={label}
                aria-expanded={open}
                className="inline-flex items-center justify-center w-6 h-6 -my-1 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors touch-manipulation"
            >
                <Info className="w-3.5 h-3.5" />
            </button>

            {typeof document !== 'undefined' &&
                createPortal(
                    <AnimatePresence>
                        {open && coords && (
                            <motion.div
                                ref={tooltipRef}
                                role="tooltip"
                                initial={{
                                    opacity: 0,
                                    y: coords.placement === 'top' ? 4 : -4,
                                    scale: 0.96
                                }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{
                                    opacity: 0,
                                    y: coords.placement === 'top' ? 4 : -4,
                                    scale: 0.96
                                }}
                                transition={{ duration: 0.15 }}
                                style={{
                                    position: 'fixed',
                                    left: coords.left,
                                    top: coords.top,
                                    bottom: coords.bottom,
                                    width: coords.width
                                }}
                                className="z-50 p-3 rounded-xl bg-popover text-popover-foreground border border-border shadow-xl text-xs leading-relaxed"
                            >
                                <div className="flex items-start justify-between gap-2 mb-1">
                                    <span className="font-bold text-foreground">
                                        {label}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        aria-label="Close field info"
                                        className="text-muted-foreground hover:text-foreground p-0.5 rounded"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                                <p className="text-muted-foreground font-normal">
                                    {description}
                                </p>
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body
                )}
        </span>
    );
};

export default FieldInfoButton;
