import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import i18n from '../i18n';
import { updateGeneralUserPreferences } from '../services/backlogService';
import type { OnboardingScreenKey } from '../types/database.types';

export interface SettingsState {
    language: string;
    theme: string;
    onboardingCompleted: Partial<Record<OnboardingScreenKey, boolean>>;
    isPreferencesHydrated: boolean;
    setLanguage: (lang: string, syncWithDb?: boolean) => Promise<void>;
    setTheme: (theme: string, syncWithDb?: boolean) => Promise<void>;
    dismissOnboarding: (
        screen: OnboardingScreenKey,
        syncWithDb?: boolean
    ) => Promise<void>;
    resetAllOnboarding: (syncWithDb?: boolean) => Promise<void>;
    hydrateFromDb: (prefs: {
        language: string;
        theme: string;
        onboarding_completed?: Partial<Record<OnboardingScreenKey, boolean>>;
    }) => void;
    markPreferencesHydrated: () => void;
}

export const useSettingsStore = create<SettingsState>()(
    persist(
        (set, get) => ({
            language: 'en',
            theme: 'dark',
            onboardingCompleted: {},
            isPreferencesHydrated: false,
            setLanguage: async (lang: string, syncWithDb = true) => {
                set({ language: lang });
                i18n.changeLanguage(lang);

                if (syncWithDb) {
                    try {
                        await updateGeneralUserPreferences({ language: lang });
                    } catch (error) {
                        console.error('Failed to sync language to DB:', error);
                    }
                }
            },
            setTheme: async (theme: string, syncWithDb = true) => {
                set({ theme });

                if (syncWithDb) {
                    try {
                        await updateGeneralUserPreferences({ theme });
                    } catch (error) {
                        console.error('Failed to sync theme to DB:', error);
                    }
                }
            },
            dismissOnboarding: async (
                screen: OnboardingScreenKey,
                syncWithDb = true
            ) => {
                const updated = {
                    ...get().onboardingCompleted,
                    [screen]: true
                };
                set({ onboardingCompleted: updated });

                if (syncWithDb) {
                    try {
                        await updateGeneralUserPreferences({
                            onboarding_completed: updated
                        });
                    } catch (error) {
                        console.error(
                            'Failed to sync onboarding state to DB:',
                            error
                        );
                    }
                }
            },
            resetAllOnboarding: async (syncWithDb = true) => {
                set({ onboardingCompleted: {} });

                if (syncWithDb) {
                    try {
                        await updateGeneralUserPreferences({
                            onboarding_completed: {}
                        });
                    } catch (error) {
                        console.error(
                            'Failed to reset onboarding state in DB:',
                            error
                        );
                    }
                }
            },
            hydrateFromDb: (prefs) => {
                set((state) => ({
                    language: prefs.language || state.language,
                    theme: prefs.theme || state.theme,
                    onboardingCompleted: {
                        ...state.onboardingCompleted,
                        ...(prefs.onboarding_completed ?? {})
                    },
                    isPreferencesHydrated: true
                }));
                if (prefs.language) {
                    i18n.changeLanguage(prefs.language);
                }
            },
            markPreferencesHydrated: () => {
                set({ isPreferencesHydrated: true });
            }
        }),
        {
            name: 'app-settings',
            partialize: (state) => ({
                language: state.language,
                theme: state.theme,
                onboardingCompleted: state.onboardingCompleted
            })
        }
    )
);
