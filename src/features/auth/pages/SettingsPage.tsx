import React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { useSettingsStore } from '../../../stores/settingsStore';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle
} from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Globe, Moon, Sun, RotateCcw, BookOpen } from 'lucide-react';

export interface SettingsPageProps {
    className?: string;
}

/**
 * Settings and Preferences Page.
 * Allows user to configure full-name language, dark mode, and reset screen onboarding guides.
 */
const SettingsPage: React.FC<SettingsPageProps> = ({ className = '' }) => {
    const { t } = useTranslation();
    const { language, theme, setLanguage, setTheme, resetAllOnboarding } =
        useSettingsStore();

    const normalizedLanguage = (language || 'en').split('-')[0];

    const languageLabels: Record<string, string> = {
        en: t('settings.english'),
        es: t('settings.spanish'),
        it: t('settings.italian')
    };

    const handleResetOnboarding = async () => {
        await resetAllOnboarding(true);
        toast.success(t('settings.onboardingResetSuccess'));
    };

    return (
        <div className={`space-y-6 max-w-2xl mx-auto py-2 ${className}`}>
            <div>
                <h1 className="text-2xl font-bold tracking-tight">
                    {t('appLayout.settings')}
                </h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                    {t('settings.subtitle')}
                </p>
            </div>

            <Card className="border-border">
                <CardHeader>
                    <CardTitle className="text-lg font-semibold">
                        {t('settings.general')}
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                        {t('settings.generalDescription')}
                    </CardDescription>
                </CardHeader>

                <CardContent className="space-y-6">
                    {/* Language Preference */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="space-y-0.5">
                            <div className="flex items-center space-x-2">
                                <Globe className="w-4 h-4 text-muted-foreground" />
                                <Label className="text-sm font-medium">
                                    {t('settings.language')}
                                </Label>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {t('settings.selectLanguage')}
                            </p>
                        </div>

                        <div className="w-full sm:w-48">
                            <Select
                                items={languageLabels}
                                value={normalizedLanguage}
                                onValueChange={(val) => {
                                    if (val) void setLanguage(val);
                                }}
                            >
                                <SelectTrigger className="min-h-11 sm:min-h-10">
                                    <SelectValue
                                        placeholder={t('settings.language')}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="en">
                                        {t('settings.english')}
                                    </SelectItem>
                                    <SelectItem value="es">
                                        {t('settings.spanish')}
                                    </SelectItem>
                                    <SelectItem value="it">
                                        {t('settings.italian')}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="border-t border-border" />

                    {/* Dark Mode Preference */}
                    <div className="flex items-center justify-between gap-2">
                        <div className="space-y-0.5">
                            <div className="flex items-center space-x-2">
                                {theme === 'dark' ? (
                                    <Moon className="w-4 h-4 text-muted-foreground" />
                                ) : (
                                    <Sun className="w-4 h-4 text-muted-foreground" />
                                )}
                                <Label
                                    htmlFor="theme-switch"
                                    className="text-sm font-medium"
                                >
                                    {t('settings.darkMode')}
                                </Label>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {theme === 'dark'
                                    ? t('settings.darkThemeActive')
                                    : t('settings.lightThemeActive')}
                            </p>
                        </div>

                        <Switch
                            id="theme-switch"
                            checked={theme === 'dark'}
                            onCheckedChange={(checked) =>
                                void setTheme(checked ? 'dark' : 'light')
                            }
                            className="scale-110 touch-manipulation"
                        />
                    </div>

                    <div className="border-t border-border" />

                    {/* Reset Onboarding Guides */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="space-y-0.5">
                            <div className="flex items-center space-x-2">
                                <BookOpen className="w-4 h-4 text-muted-foreground" />
                                <Label className="text-sm font-medium">
                                    {t('settings.onboardingTitle')}
                                </Label>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {t('settings.onboardingDesc')}
                            </p>
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleResetOnboarding}
                            className="min-h-11 sm:min-h-10 text-xs font-semibold shrink-0"
                        >
                            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                            {t('settings.resetOnboardingBtn')}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
};

export default SettingsPage;
