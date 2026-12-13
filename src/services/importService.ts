import { supabase } from '../lib/supabase';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { BacklogItem, ImportSource } from '../types/database.types';
import type { GameStatus } from '../types/addGame.types';

export interface ImportCandidate {
    game_title: string;
    platform: string;
    steam_app_id: string | null;
    cover_url: string | null;
    playtime_minutes?: number;
    length_hours?: number | null;
    release_year?: number | null;
    rating?: number | null;
    steam_rating?: number | null;
    status: GameStatus;
    notes?: string | null;
    import_source?: ImportSource;
    game_id?: string | null;
}

export interface ImportCandidateItem extends ImportCandidate {
    tempId: string;
    isDuplicate: boolean;
    duplicateReason?: string;
    matchedExistingTitle?: string;
    selected: boolean;
}

export interface ImportAnalysisResult {
    totalFound: number;
    duplicatesCount: number;
    newCandidatesCount: number;
    items: ImportCandidateItem[];
}

export interface BatchEnrichedMetadata {
    tempId: string;
    game_id: string | null;
    steam_app_id: string | null;
    cover_url: string | null;
    release_year: number | null;
    rating: number | null;
    steam_rating: number | null;
}

/**
 * Normalizes title string for reliable fuzzy title equality comparison.
 */
export const normalizeGameTitle = (title: string): string => {
    return title
        .toLowerCase()
        .replace(/['’":™®©\-–—_]/g, ' ')
        .replace(
            /\b(the|edition|remastered|remake|goty|game of the year)\b/gi,
            ''
        )
        .replace(/\s+/g, ' ')
        .trim();
};

/**
 * Normalizes common platform names from external files to internal platform IDs.
 */
export const mapPlatformToInternalId = (platformName?: string): string => {
    if (!platformName) return 'pc_steam';
    const lower = platformName.toLowerCase();

    if (lower.includes('steam')) return 'pc_steam';
    if (lower.includes('epic')) return 'pc_epic_games';
    if (lower.includes('gog')) return 'pc_gog';
    if (lower.includes('ubisoft') || lower.includes('uplay'))
        return 'pc_ubisoft_connect';
    if (lower.includes('ea') || lower.includes('origin')) return 'pc_ea_app';
    if (lower.includes('amazon') || lower.includes('luna')) return 'pc_amazon';
    if (lower.includes('playstation 5') || lower.includes('ps5'))
        return 'sony_playstation_5';
    if (lower.includes('playstation 4') || lower.includes('ps4'))
        return 'sony_playstation_4';
    if (lower.includes('playstation') || lower.includes('psn'))
        return 'sony_playstation_5';
    if (lower.includes('series') || lower.includes('xbox series'))
        return 'microsoft_xbox_series_x_s';
    if (lower.includes('xbox one')) return 'microsoft_xbox_one';
    if (lower.includes('xbox')) return 'microsoft_xbox_series_x_s';
    if (lower.includes('switch')) return 'nintendo_switch';

    return 'pc_other';
};

/**
 * Extracts numeric 17-digit SteamID or vanity username from a profile URL or raw string.
 */
export const resolveSteamUrlOrId = (
    rawInput: string
): { steamId: string | null; vanity: string | null } => {
    let cleaned = rawInput.trim();

    const profileMatch = cleaned.match(
        /steamcommunity\.com\/profiles\/(\d{17})/i
    );
    if (profileMatch) {
        return { steamId: profileMatch[1], vanity: null };
    }

    const idMatch = cleaned.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
    if (idMatch) {
        cleaned = idMatch[1];
    }

    if (/^\d{17}$/.test(cleaned)) {
        return { steamId: cleaned, vanity: null };
    }

    return { steamId: null, vanity: cleaned };
};

/**
 * Parses public Steam Community XML response into ImportCandidate array.
 * Leaves notes empty so Notes stays strictly reserved for user content.
 */
export const parseSteamCommunityXml = (xmlText: string): ImportCandidate[] => {
    if (
        xmlText.includes('<title>Sign In</title>') ||
        xmlText.includes('steamcommunity.com/login') ||
        xmlText.includes('class="responsive DesktopUI"')
    ) {
        throw new Error(
            'Valve blocks anonymous access to Steam profiles (even when set to Public). Please enter your free Steam Web API Key below to sync your games, or use the Playnite/CSV file import.'
        );
    }

    const errorMatch = xmlText.match(
        /<error>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/error>/i
    );
    if (errorMatch) {
        throw new Error(errorMatch[1].trim());
    }

    if (xmlText.includes('private') && !xmlText.includes('<games>')) {
        throw new Error(
            'The Steam profile or game details are set to Private. Please set "Game details" to "Public" in Steam Privacy Settings and try again.'
        );
    }

    const candidates: ImportCandidate[] = [];
    const gameBlockRegex = /<game>([\s\S]*?)<\/game>/gi;
    let match: RegExpExecArray | null;

    while ((match = gameBlockRegex.exec(xmlText)) !== null) {
        const block = match[1];
        const appIdMatch = block.match(/<appID>(\d+)<\/appID>/i);
        const nameMatch = block.match(
            /<name>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/name>/i
        );
        const hoursMatch = block.match(
            /<hoursOnRecord>([\d.,]+)<\/hoursOnRecord>/i
        );

        if (appIdMatch && nameMatch) {
            const appId = appIdMatch[1];
            const title = nameMatch[1].trim();
            const hours = hoursMatch
                ? parseFloat(hoursMatch[1].replace(',', ''))
                : 0;

            candidates.push({
                game_title: title,
                platform: 'pc_steam',
                steam_app_id: appId,
                cover_url: `https://steamcdn-a.akamaihd.net/steam/apps/${appId}/library_600x900_2x.jpg`,
                playtime_minutes: Math.round(hours * 60),
                length_hours: hours > 0 ? Math.round(hours) : null,
                release_year: null,
                rating: null,
                steam_rating: null,
                status: 'pending',
                notes: null,
                import_source: 'steam'
            });
        }
    }

    if (candidates.length === 0) {
        throw new Error(
            'No games found in this Steam profile. Please ensure that "Game details" are set to "Public" in Steam.'
        );
    }

    return candidates;
};

/**
 * Fetches public/owned Steam games.
 */
export const fetchSteamLibrary = async (
    steamIdentifier: string,
    apiKey?: string
): Promise<ImportCandidate[]> => {
    const trimmed = steamIdentifier.trim();
    const { steamId: resolvedSteamId, vanity } = resolveSteamUrlOrId(trimmed);
    let steamId = resolvedSteamId;
    const cleanApiKey = apiKey?.trim();

    if (cleanApiKey) {
        if (!steamId && vanity) {
            try {
                const resolveUrl = `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${encodeURIComponent(cleanApiKey)}&vanityurl=${encodeURIComponent(vanity)}`;
                const resolveRes = Capacitor.isNativePlatform()
                    ? await CapacitorHttp.get({ url: resolveUrl })
                    : await fetch(resolveUrl).then((r) => r.json());

                const resolveData =
                    typeof resolveRes.data === 'object' &&
                    resolveRes.data !== null
                        ? resolveRes.data
                        : resolveRes;

                if (
                    resolveData?.response?.success === 1 &&
                    resolveData?.response?.steamid
                ) {
                    steamId = resolveData.response.steamid;
                }
            } catch (err) {
                console.warn('Failed to resolve vanity with API key:', err);
            }
        }

        if (steamId) {
            const apiUrl = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${encodeURIComponent(cleanApiKey)}&steamid=${encodeURIComponent(steamId)}&include_appinfo=1&include_played_free_games=1`;

            let json: Record<string, unknown> | null = null;
            if (Capacitor.isNativePlatform()) {
                const res = await CapacitorHttp.get({ url: apiUrl });
                if (res.status === 401 || res.status === 403) {
                    throw new Error(
                        'Invalid Steam Web API Key. Please verify the key from steamcommunity.com/dev/apikey.'
                    );
                }
                if (res.status !== 200) {
                    throw new Error(`Steam API error: status ${res.status}`);
                }
                json =
                    typeof res.data === 'string'
                        ? JSON.parse(res.data)
                        : res.data;
            } else {
                const res = await fetch(apiUrl);
                if (res.status === 401 || res.status === 403) {
                    throw new Error(
                        'Invalid Steam Web API Key. Please verify the key from steamcommunity.com/dev/apikey.'
                    );
                }
                if (!res.ok)
                    throw new Error(`Steam API error: status ${res.status}`);
                json = await res.json();
            }

            const responseObj = json?.response as
                | {
                      games?: Array<{
                          appid: number;
                          name: string;
                          playtime_forever?: number;
                      }>;
                  }
                | undefined;

            if (
                responseObj &&
                Array.isArray(responseObj.games) &&
                responseObj.games.length > 0
            ) {
                return responseObj.games.map((g) => {
                    const hours = Math.round((g.playtime_forever || 0) / 60);
                    return {
                        game_title: g.name,
                        platform: 'pc_steam',
                        steam_app_id: String(g.appid),
                        cover_url: `https://steamcdn-a.akamaihd.net/steam/apps/${g.appid}/library_600x900_2x.jpg`,
                        playtime_minutes: g.playtime_forever || 0,
                        length_hours: hours > 0 ? hours : null,
                        release_year: null,
                        rating: null,
                        steam_rating: null,
                        status: 'pending',
                        notes: null,
                        import_source: 'steam'
                    };
                });
            }

            throw new Error(
                'Steam API connected, but returned 0 games. Please ensure "Game details" are set to "Public" in Steam Privacy Settings.'
            );
        }
    }

    const { data, error } = await supabase.functions.invoke('enrich-game', {
        body: {
            action: 'steam-import',
            steamIdentifier: trimmed
        }
    });

    if (error) {
        let msg = error.message;
        try {
            if ('context' in error && error.context) {
                const body = await (
                    error as { context: Response }
                ).context.json();
                if (body && body.error) msg = body.error;
            }
        } catch {
            // ignore
        }
        throw new Error(msg);
    }

    if (!data || !Array.isArray(data.data) || data.data.length === 0) {
        throw new Error(
            'No games returned from Steam. Please ensure "Game details" are set to "Public" in your Steam Privacy Settings.'
        );
    }

    return (
        data.data as Array<{
            steam_app_id: string;
            game_title: string;
            playtime_forever_minutes: number;
            cover_url: string;
        }>
    ).map((g) => {
        const hours = Math.round((g.playtime_forever_minutes || 0) / 60);
        return {
            game_title: g.game_title,
            platform: 'pc_steam',
            steam_app_id: g.steam_app_id,
            cover_url: g.cover_url || null,
            playtime_minutes: g.playtime_forever_minutes,
            length_hours: hours > 0 ? hours : null,
            release_year: null,
            rating: null,
            steam_rating: null,
            status: 'pending',
            notes: null,
            import_source: 'steam'
        };
    });
};

/**
 * Extracts a 4-digit release year from numbers, ISO dates, or Playnite ReleaseDate objects.
 */
const parseReleaseYearValue = (raw: unknown): number | null => {
    if (typeof raw === 'number' && raw >= 1950 && raw <= 2100) {
        return Math.round(raw);
    }
    if (typeof raw === 'string') {
        const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
        if (match) return parseInt(match[1], 10);
    }
    if (typeof raw === 'object' && raw !== null) {
        const obj = raw as Record<string, unknown>;
        if (typeof obj.Year === 'number') return obj.Year;
        if (typeof obj.ReleaseDate === 'string') {
            return parseReleaseYearValue(obj.ReleaseDate);
        }
    }
    return null;
};

/**
 * Parses a valid 0-100 score from an imported field.
 */
const parseRatingScore = (raw: unknown): number | null => {
    if (typeof raw === 'number' && !isNaN(raw) && raw >= 0 && raw <= 100) {
        return Math.round(raw);
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = parseFloat(raw);
        if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
            return Math.round(parsed);
        }
    }
    return null;
};

/**
 * Parses a JSON export (such as Playnite Game Export or generic JSON).
 */
export const parsePlayniteOrJsonFile = (
    jsonString: string
): ImportCandidate[] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(jsonString);
    } catch {
        throw new Error('Invalid JSON format');
    }

    const items = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            'games' in parsed &&
            Array.isArray((parsed as { games: unknown[] }).games)
          ? (parsed as { games: unknown[] }).games
          : [parsed];

    const candidates: ImportCandidate[] = [];

    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;

        const name = (obj.Name || obj.name || obj.title || obj.game_title) as
            | string
            | undefined;
        if (!name || typeof name !== 'string') continue;

        let platformStr = 'pc_steam';
        if (
            typeof obj.Source === 'object' &&
            obj.Source !== null &&
            'Name' in obj.Source
        ) {
            platformStr = String((obj.Source as { Name: unknown }).Name);
        } else if (typeof obj.Platform === 'string') {
            platformStr = obj.Platform;
        } else if (typeof obj.platform === 'string') {
            platformStr = obj.platform;
        } else if (typeof obj.source === 'string') {
            platformStr = obj.source;
        }

        const internalPlatform = mapPlatformToInternalId(platformStr);

        let playtimeMinutes = 0;
        if (typeof obj.Playtime === 'number') {
            playtimeMinutes = Math.round(obj.Playtime / 60);
        } else if (typeof obj.playtime_forever === 'number') {
            playtimeMinutes = obj.playtime_forever;
        } else if (typeof obj.hours === 'number') {
            playtimeMinutes = Math.round(obj.hours * 60);
        }

        let status: GameStatus = 'pending';
        const completionStatus = String(
            obj.CompletionStatus || obj.status || ''
        ).toLowerCase();
        if (completionStatus.includes('play')) {
            status = 'playing';
        } else if (
            completionStatus.includes('complete') ||
            completionStatus.includes('beat')
        ) {
            status = 'completed';
        } else if (completionStatus.includes('drop')) {
            status = 'dropped';
        }

        const hours = Math.round(playtimeMinutes / 60);

        const releaseYear =
            parseReleaseYearValue(obj.release_year) ??
            parseReleaseYearValue(obj.ReleaseYear) ??
            parseReleaseYearValue(obj.ReleaseDate);

        const criticRating =
            parseRatingScore(obj.rating) ?? parseRatingScore(obj.CriticScore);
        const communityRating =
            parseRatingScore(obj.steam_rating) ??
            parseRatingScore(obj.CommunityScore);

        const userNotes =
            typeof obj.Notes === 'string'
                ? obj.Notes.trim()
                : typeof obj.notes === 'string'
                  ? obj.notes.trim()
                  : '';

        candidates.push({
            game_title: name.trim(),
            platform: internalPlatform,
            steam_app_id:
                typeof obj.steam_app_id === 'string'
                    ? obj.steam_app_id
                    : internalPlatform === 'pc_steam' &&
                        typeof obj.GameId === 'string' &&
                        /^\d+$/.test(obj.GameId)
                      ? obj.GameId
                      : null,
            cover_url: typeof obj.cover_url === 'string' ? obj.cover_url : null,
            playtime_minutes: playtimeMinutes,
            length_hours: hours > 0 ? hours : null,
            release_year: releaseYear,
            rating: criticRating,
            steam_rating: communityRating,
            status,
            notes: userNotes || null,
            import_source:
                internalPlatform === 'pc_steam' ? 'steam' : 'playnite'
        });
    }

    return candidates;
};

/**
 * Parses a standard CSV string into ImportCandidate objects.
 * Preserves only genuine user notes from a Notes column (no system tags).
 */
export const parseCsvFile = (
    csvString: string,
    defaultPlatform = 'pc_steam'
): ImportCandidate[] => {
    const lines = csvString
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (lines.length < 2) {
        throw new Error(
            'CSV must contain a header row and at least one data row'
        );
    }

    const header = lines[0]
        .toLowerCase()
        .split(',')
        .map((h) => h.trim().replace(/^["']|["']$/g, ''));
    const titleIdx = header.findIndex(
        (h) => h.includes('title') || h.includes('name') || h.includes('game')
    );

    if (titleIdx === -1) {
        throw new Error(
            'Could not find a "title", "name", or "game" column in CSV'
        );
    }

    const platformIdx = header.findIndex(
        (h) =>
            h.includes('platform') ||
            h.includes('source') ||
            h.includes('store')
    );
    const statusIdx = header.findIndex((h) => h.includes('status'));
    const hoursIdx = header.findIndex(
        (h) => h.includes('hour') || h.includes('time') || h.includes('length')
    );
    const yearIdx = header.findIndex(
        (h) => h.includes('year') || h.includes('release')
    );
    const steamRatingIdx = header.findIndex(
        (h) => h.includes('steam') && h.includes('rating')
    );
    const ratingIdx = header.findIndex(
        (h, idx) =>
            idx !== steamRatingIdx &&
            (h.includes('rating') || h.includes('score'))
    );
    const notesIdx = header.findIndex((h) => h.includes('note'));

    const candidates: ImportCandidate[] = [];

    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i]
            .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
            .map((val) => val.trim().replace(/^["']|["']$/g, ''));

        const title = cols[titleIdx];
        if (!title) continue;

        const rawPlatform =
            platformIdx !== -1 && cols[platformIdx]
                ? cols[platformIdx]
                : defaultPlatform;
        const internalPlatform = mapPlatformToInternalId(rawPlatform);

        let status: GameStatus = 'pending';
        if (statusIdx !== -1 && cols[statusIdx]) {
            const s = cols[statusIdx].toLowerCase();
            if (s.includes('play')) status = 'playing';
            else if (s.includes('comp') || s.includes('beat'))
                status = 'completed';
            else if (s.includes('drop')) status = 'dropped';
        }

        let lengthHours: number | null = null;
        if (hoursIdx !== -1 && cols[hoursIdx]) {
            const h = parseFloat(cols[hoursIdx]);
            if (!isNaN(h) && h > 0) lengthHours = Math.round(h);
        }

        const releaseYear =
            yearIdx !== -1 && cols[yearIdx]
                ? parseReleaseYearValue(cols[yearIdx])
                : null;
        const rating =
            ratingIdx !== -1 && cols[ratingIdx]
                ? parseRatingScore(cols[ratingIdx])
                : null;
        const steamRating =
            steamRatingIdx !== -1 && cols[steamRatingIdx]
                ? parseRatingScore(cols[steamRatingIdx])
                : null;
        const userNotes =
            notesIdx !== -1 && cols[notesIdx] ? cols[notesIdx].trim() : '';

        candidates.push({
            game_title: title.trim(),
            platform: internalPlatform,
            steam_app_id: null,
            cover_url: null,
            playtime_minutes: lengthHours ? lengthHours * 60 : undefined,
            length_hours: lengthHours,
            release_year: releaseYear,
            rating,
            steam_rating: steamRating,
            status,
            notes: userNotes || null,
            import_source: 'csv'
        });
    }

    return candidates;
};

/**
 * Enriches non-duplicate import candidates with release_year, critic rating,
 * steam_rating, and missing cover artwork via the Supabase Edge Function.
 * Automatically falls back to individual concurrent 'enrich' requests if 'batch-enrich'
 * has not yet been deployed to the remote Supabase project.
 */
export const enrichImportCandidates = async (
    items: ImportCandidateItem[],
    options?: {
        onProgress?: (completed: number, total: number) => void;
        onBatchResolved?: (updates: Map<string, BatchEnrichedMetadata>) => void;
    }
): Promise<Map<string, BatchEnrichedMetadata>> => {
    const targets = items.filter(
        (item) =>
            !item.isDuplicate &&
            (item.release_year === null ||
                item.release_year === undefined ||
                item.rating === null ||
                item.rating === undefined ||
                item.steam_rating === null ||
                item.steam_rating === undefined)
    );

    const allUpdates = new Map<string, BatchEnrichedMetadata>();
    if (targets.length === 0) return allUpdates;

    const total = targets.length;
    let completed = 0;
    options?.onProgress?.(0, total);

    const chunkSize = 15;
    let batchActionSupported = true;

    for (let i = 0; i < targets.length; i += chunkSize) {
        const chunk = targets.slice(i, i + chunkSize);

        if (batchActionSupported) {
            const { data, error } = await supabase.functions.invoke(
                'enrich-game',
                {
                    body: {
                        action: 'batch-enrich',
                        items: chunk.map((c) => ({
                            tempId: c.tempId,
                            title: c.game_title,
                            steam_app_id: c.steam_app_id
                        }))
                    }
                }
            );

            if (!error && data && Array.isArray(data.data)) {
                const batchMap = new Map<string, BatchEnrichedMetadata>();
                for (const enriched of data.data as BatchEnrichedMetadata[]) {
                    allUpdates.set(enriched.tempId, enriched);
                    batchMap.set(enriched.tempId, enriched);
                }
                options?.onBatchResolved?.(batchMap);
                completed += chunk.length;
                options?.onProgress?.(Math.min(completed, total), total);
                continue;
            }

            // Fallback to single-item enrich calls if remote function doesn't have batch-enrich yet
            batchActionSupported = false;
        }

        // Fallback concurrent single-item enrichment (4 at a time)
        const subConcurrency = 4;
        for (let j = 0; j < chunk.length; j += subConcurrency) {
            const subChunk = chunk.slice(j, j + subConcurrency);
            const batchMap = new Map<string, BatchEnrichedMetadata>();

            await Promise.all(
                subChunk.map(async (cand) => {
                    try {
                        const { data, error } = await supabase.functions.invoke(
                            'enrich-game',
                            {
                                body: {
                                    action: 'enrich',
                                    title: cand.game_title
                                }
                            }
                        );
                        if (!error && data?.data) {
                            const d = data.data as {
                                game_id?: string | null;
                                steam_app_id?: string | null;
                                cover_url?: string | null;
                                release_year?: number | null;
                                rating?: number | null;
                                steam_rating?: number | null;
                            };
                            const meta: BatchEnrichedMetadata = {
                                tempId: cand.tempId,
                                game_id: d.game_id ?? null,
                                steam_app_id:
                                    d.steam_app_id ?? cand.steam_app_id ?? null,
                                cover_url: d.cover_url ?? null,
                                release_year: d.release_year ?? null,
                                rating: d.rating ?? null,
                                steam_rating: d.steam_rating ?? null
                            };
                            allUpdates.set(cand.tempId, meta);
                            batchMap.set(cand.tempId, meta);
                        }
                    } catch {
                        // ignore individual lookup error
                    }
                })
            );

            if (batchMap.size > 0) {
                options?.onBatchResolved?.(batchMap);
            }
            completed += subChunk.length;
            options?.onProgress?.(Math.min(completed, total), total);
        }
    }

    return allUpdates;
};

/**
 * Analyzes candidate games against the user's existing backlog to identify
 * and prevent duplicate entries on the same platform.
 */
export const analyzeDuplicates = (
    candidates: ImportCandidate[],
    existingBacklog: BacklogItem[]
): ImportAnalysisResult => {
    const existingBySteamAppId = new Map<string, BacklogItem>();
    const existingByTitleAndPlatform = new Map<string, BacklogItem>();

    for (const item of existingBacklog) {
        if (item.steam_app_id) {
            existingBySteamAppId.set(item.steam_app_id, item);
        }
        const normTitle = normalizeGameTitle(item.game_title);
        const platformKey = `${normTitle}::${item.platform || 'unknown'}`;
        existingByTitleAndPlatform.set(platformKey, item);
    }

    let duplicatesCount = 0;
    const items: ImportCandidateItem[] = [];
    const seenCandidatesInBatch = new Set<string>();

    candidates.forEach((cand, idx) => {
        let isDuplicate = false;
        let duplicateReason: string | undefined;
        let matchedExistingTitle: string | undefined;

        if (cand.steam_app_id && existingBySteamAppId.has(cand.steam_app_id)) {
            const match = existingBySteamAppId.get(cand.steam_app_id)!;
            isDuplicate = true;
            duplicateReason = `Already in backlog as "${match.game_title}" (Steam App ID ${cand.steam_app_id})`;
            matchedExistingTitle = match.game_title;
        }

        if (!isDuplicate) {
            const normTitle = normalizeGameTitle(cand.game_title);
            const platformKey = `${normTitle}::${cand.platform}`;

            if (existingByTitleAndPlatform.has(platformKey)) {
                const match = existingByTitleAndPlatform.get(platformKey)!;
                isDuplicate = true;
                duplicateReason = `Already in backlog on this platform as "${match.game_title}"`;
                matchedExistingTitle = match.game_title;
            } else if (seenCandidatesInBatch.has(platformKey)) {
                isDuplicate = true;
                duplicateReason = 'Repeated title in current import list';
                matchedExistingTitle = cand.game_title;
            } else {
                seenCandidatesInBatch.add(platformKey);
            }
        }

        if (isDuplicate) {
            duplicatesCount++;
        }

        items.push({
            ...cand,
            tempId: `candidate-${idx}-${Date.now()}`,
            isDuplicate,
            duplicateReason,
            matchedExistingTitle,
            selected: !isDuplicate
        });
    });

    return {
        totalFound: candidates.length,
        duplicatesCount,
        newCandidatesCount: candidates.length - duplicatesCount,
        items
    };
};

/**
 * Generates a downloadable CSV sample template.
 */
export const getSampleCsvTemplate = (): string => {
    return `Title,Platform,Status,Hours,ReleaseYear,Rating,SteamRating,Notes
The Witcher 3: Wild Hunt,Steam,Completed,120,2015,92,96,Favorite RPG
Cyberpunk 2077,GOG,Playing,45,2020,86,83,Finished Phantom Liberty
Hades,Epic Games,Completed,60,2020,93,98,Incredible roguelike
Baldur's Gate 3,Steam,Playing,85,2023,96,96,Act 3 playthrough
Elden Ring,PlayStation 5,Pending,,2022,95,,Waiting for weekend
Forza Horizon 5,Xbox Series X/S,Completed,40,2021,92,88,Great arcade racing`;
};
