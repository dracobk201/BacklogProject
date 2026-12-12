import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

/**
 * Opens an external URL inside a floating overlay browser:
 * - On Android/iOS (Capacitor Native): launches a native Chrome Custom Tab / SFSafariViewController sheet over the app.
 * - On Web: opens a centered floating popup browser window (falling back to a standard tab if blocked).
 *
 * @param url - Full HTTPS URL to open
 */
export const openOverlayBrowser = async (url: string): Promise<void> => {
    if (Capacitor.isNativePlatform()) {
        await Browser.open({
            url,
            presentationStyle: 'popover'
        });
        return;
    }

    const width = Math.min(1040, Math.round(window.screen.availWidth * 0.85));
    const height = Math.min(780, Math.round(window.screen.availHeight * 0.85));
    const left = Math.max(
        0,
        Math.round((window.screen.availWidth - width) / 2)
    );
    const top = Math.max(
        0,
        Math.round((window.screen.availHeight - height) / 2)
    );

    const popup = window.open(
        url,
        'backlog_priority_overlay',
        `popup=yes,width=${width},height=${height},left=${left},top=${top},noopener,noreferrer`
    );

    if (!popup) {
        await Browser.open({ url });
    }
};

/**
 * Builds the HowLongToBeat search URL using HLTB's double-encoded query format
 * (e.g. https://howlongtobeat.com/?q=The%2520blood%2520of%2520dawn) and opens it in the overlay browser.
 *
 * @param gameTitle - Title of the game to search on HowLongToBeat
 */
export const openHowLongToBeatOverlay = async (
    gameTitle?: string
): Promise<void> => {
    const trimmed = gameTitle?.trim() || '';
    const url = trimmed
        ? `https://howlongtobeat.com/?q=${encodeURIComponent(encodeURIComponent(trimmed))}`
        : 'https://howlongtobeat.com/';
    await openOverlayBrowser(url);
};

/**
 * Opens Steam's official Account Details page in the overlay browser,
 * where the user's 17-digit SteamID64 is displayed directly under their account heading.
 */
export const openSteamIdLookupOverlay = async (): Promise<void> => {
    await openOverlayBrowser('https://store.steampowered.com/account/');
};
