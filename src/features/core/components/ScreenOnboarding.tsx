import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Sparkles,
    Gamepad2,
    PlusCircle,
    Download,
    Sliders,
    HelpCircle,
    ShieldCheck,
    CheckCircle2
} from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useSettingsStore } from '../../../stores/settingsStore';
import type { OnboardingScreenKey } from '../../../types/database.types';

export interface ScreenOnboardingProps {
    screen: OnboardingScreenKey;
    className?: string;
}

/**
 * Per-Screen Onboarding Guide Modal & Manual Help Trigger.
 * Automatically opens every time the user enters the screen unless they previously
 * enabled "Don't show again" (persisted in Supabase user_preferences.onboarding_completed).
 * Highlights the app's 100% deterministic, non-AI priority scoring philosophy.
 */
export const ScreenOnboarding: React.FC<ScreenOnboardingProps> = ({
    screen,
    className = ''
}) => {
    const { t } = useTranslation();
    const isPreferencesHydrated = useSettingsStore(
        (state) => state.isPreferencesHydrated
    );
    const onboardingCompleted = useSettingsStore(
        (state) => state.onboardingCompleted
    );
    const dismissOnboarding = useSettingsStore(
        (state) => state.dismissOnboarding
    );

    const [closedForThisVisit, setClosedForThisVisit] = useState(false);
    const [manuallyOpened, setManuallyOpened] = useState(false);
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const isPermanentlyDismissed = Boolean(onboardingCompleted[screen]);
    const isAutoOpen =
        isPreferencesHydrated && !isPermanentlyDismissed && !closedForThisVisit;
    const isOpen = manuallyOpened || isAutoOpen;

    const getIcon = () => {
        switch (screen) {
            case 'dashboard':
                return <Sparkles className="w-5 h-5 text-primary" />;
            case 'games':
                return <Gamepad2 className="w-5 h-5 text-primary" />;
            case 'game_form':
                return <PlusCircle className="w-5 h-5 text-primary" />;
            case 'imports':
                return <Download className="w-5 h-5 text-primary" />;
            case 'rating_config':
                return <Sliders className="w-5 h-5 text-primary" />;
        }
    };

    const handleClose = async () => {
        if (dontShowAgain && !isPermanentlyDismissed) {
            await dismissOnboarding(screen, true);
        }
        setClosedForThisVisit(true);
        setManuallyOpened(false);
    };

    const points = [
        t(`onboarding.${screen}.point1`),
        t(`onboarding.${screen}.point2`),
        t(`onboarding.${screen}.point3`)
    ];

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                    setDontShowAgain(isPermanentlyDismissed);
                    setManuallyOpened(true);
                }}
                aria-label={t('onboarding.openGuideAria')}
                title={t('onboarding.openGuideAria')}
                className={`h-10 w-10 min-h-11 min-w-11 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 shrink-0 ${className}`}
            >
                <HelpCircle className="w-5 h-5" />
            </Button>

            <Dialog
                open={isOpen}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        void handleClose();
                    }
                }}
            >
                <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6">
                    <DialogHeader className="space-y-2">
                        <div className="flex items-center gap-2">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                                {getIcon()}
                            </div>
                            <Badge
                                variant="secondary"
                                className="bg-primary/10 text-primary border-primary/20 text-[11px]"
                            >
                                {t('onboarding.badgeLabel')}
                            </Badge>
                        </div>
                        <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight pt-1">
                            {t(`onboarding.${screen}.title`)}
                        </DialogTitle>
                        <DialogDescription className="text-xs sm:text-sm leading-relaxed">
                            {t(`onboarding.${screen}.description`)}
                        </DialogDescription>
                    </DialogHeader>

                    {/* Key screen capabilities */}
                    <div className="space-y-2.5 py-2">
                        {points.map((pointText) => (
                            <div
                                key={pointText}
                                className="flex items-start gap-2.5 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-xs leading-relaxed"
                            >
                                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                <span className="text-foreground">
                                    {pointText}
                                </span>
                            </div>
                        ))}
                    </div>

                    {/* Non-AI Transparency Callout (#9a) */}
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 flex items-start gap-2.5 text-xs">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                            <p className="font-bold text-emerald-700 dark:text-emerald-300">
                                {t('onboarding.noAiTitle')}
                            </p>
                            <p className="text-muted-foreground leading-relaxed">
                                {t('onboarding.noAiDescription')}
                            </p>
                        </div>
                    </div>

                    {/* Don't show again switch (only shown if not already permanently dismissed) */}
                    {!isPermanentlyDismissed && (
                        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-card border border-border min-h-11">
                            <Label
                                htmlFor={`dont-show-${screen}`}
                                className="text-xs sm:text-sm font-medium cursor-pointer flex-1"
                            >
                                {t('onboarding.dontShowAgain')}
                            </Label>
                            <Switch
                                id={`dont-show-${screen}`}
                                checked={dontShowAgain}
                                onCheckedChange={setDontShowAgain}
                            />
                        </div>
                    )}

                    <DialogFooter className="pt-1">
                        <Button
                            type="button"
                            onClick={() => void handleClose()}
                            className="w-full h-11 min-h-11 text-sm font-semibold"
                        >
                            {t('onboarding.gotItBtn')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
};

export default ScreenOnboarding;
