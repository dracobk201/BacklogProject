import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

// CORS Headers allow your React frontend to call this function securely
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers':
        'authorization, x-client-info, apikey, content-type'
};

// ==========================================
// ENVIRONMENT VARIABLES
// Access these using Deno.env.get() instead of import.meta.env
// ==========================================
const IGDB_CLIENT_ID = Deno.env.get('IGDB_CLIENT_ID') || '';
const IGDB_CLIENT_SECRET = Deno.env.get('IGDB_CLIENT_SECRET') || '';
const IGDB_ACCESS_TOKEN = Deno.env.get('IGDB_ACCESS_TOKEN') || '';
const OPENCRITIC_API_KEY = Deno.env.get('OPENCRITIC_API_KEY') || '';
const STEAM_API_KEY = Deno.env.get('STEAM_API_KEY') || '';

interface IGDBExternalGame {
    category: number;
    uid: string;
}

interface IGDBRawGame {
    id: number;
    name: string;
    cover?: { image_id: string };
    external_games?: IGDBExternalGame[];
    first_release_date?: number;
    aggregated_rating?: number;
    total_rating?: number;
    category?: number;
    parent_game?: number;
    version_parent?: number;
}

interface FormattedGameSearchResult {
    game_id: string;
    game_title: string;
    release_year: number | null;
    critic_rating: number | null;
    cover_url: string | null;
    steam_app_id: string | null;
    game_type: null;
}

let cachedIgdbToken: string | null = null;
let tokenExpiresAt = 0;

/**
 * Retrieves a valid IGDB access token.
 * If IGDB_CLIENT_ID and IGDB_CLIENT_SECRET are configured, it automatically
 * fetches and caches a new Twitch OAuth token, renewing it before expiration.
 * Otherwise, falls back to the static IGDB_ACCESS_TOKEN.
 */
const getIGDBAccessToken = async (forceRefresh = false): Promise<string> => {
    if (IGDB_CLIENT_ID && IGDB_CLIENT_SECRET) {
        const now = Date.now();
        // Return cached token if still valid (buffer of 5 minutes)
        if (
            !forceRefresh &&
            cachedIgdbToken &&
            now < tokenExpiresAt - 300_000
        ) {
            return cachedIgdbToken;
        }

        const tokenUrl = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(
            IGDB_CLIENT_ID
        )}&client_secret=${encodeURIComponent(
            IGDB_CLIENT_SECRET
        )}&grant_type=client_credentials`;

        const res = await fetch(tokenUrl, { method: 'POST' });
        if (!res.ok) {
            const errBody = await res.text();
            throw new Error(
                `Failed to obtain Twitch OAuth token (${res.status}): ${errBody}`
            );
        }

        const tokenData = await res.json();
        cachedIgdbToken = tokenData.access_token;
        tokenExpiresAt = Date.now() + tokenData.expires_in * 1000;
        return cachedIgdbToken as string;
    }

    if (IGDB_ACCESS_TOKEN) {
        return IGDB_ACCESS_TOKEN;
    }

    throw new Error(
        'Missing IGDB credentials: configure IGDB_CLIENT_ID and IGDB_CLIENT_SECRET (or IGDB_ACCESS_TOKEN) in Supabase Secrets.'
    );
};

const searchGamesFromIGDB = async (
    query: string,
    isRetry = false
): Promise<FormattedGameSearchResult[]> => {
    const url = 'https://api.igdb.com/v4/games';
    const safeQuery = query.replace(/"/g, '\\"');
    const body = `
        search "${safeQuery}";
        fields name, first_release_date, aggregated_rating, total_rating, category, cover.image_id, external_games.category, external_games.uid, parent_game, version_parent;
        limit 50;
    `;

    try {
        const token = await getIGDBAccessToken(isRetry);
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Client-ID': IGDB_CLIENT_ID,
                Authorization: `Bearer ${token}`
            },
            body
        });

        // If unauthorized and we haven't retried yet and have client secret, refresh and retry once
        if (response.status === 401 && !isRetry && IGDB_CLIENT_SECRET) {
            console.warn('IGDB returned 401. Refreshing token and retrying...');
            return await searchGamesFromIGDB(query, true);
        }

        if (!response.ok) throw new Error(`IGDB API error: ${response.status}`);
        let data: IGDBRawGame[] = await response.json();

        // Filter out DLCs, editions, and bundles manually.
        // IGDB search ignores "where" clauses, so we fetch 50 and filter in-memory.
        const allowedCategories = [0, 8, 9, 10, 11];
        data = data.filter((game: IGDBRawGame) => {
            const cat = game.category ?? 0;
            const isAllowedCat = allowedCategories.includes(cat);
            const hasParent = game.parent_game != null;
            const hasVersion = game.version_parent != null;
            return isAllowedCat && !hasParent && !hasVersion;
        });

        // Limit to 10 results after filtering
        data = data.slice(0, 10);

        return data.map((game: IGDBRawGame) => {
            const coverUrl = game.cover?.image_id
                ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${game.cover.image_id}.jpg`
                : null;
            const steamExternal = game.external_games?.find(
                (eg: IGDBExternalGame) => eg.category === 1
            );
            const steamAppId = steamExternal ? steamExternal.uid : null;

            const rawCritic =
                game.aggregated_rating ?? game.total_rating ?? null;

            return {
                game_id: game.id.toString(),
                game_title: game.name,
                release_year: game.first_release_date
                    ? new Date(game.first_release_date * 1000).getFullYear()
                    : null,
                critic_rating:
                    rawCritic !== null ? Math.round(rawCritic) : null,
                cover_url: coverUrl,
                steam_app_id: steamAppId,
                game_type: null
            };
        });
    } catch (error: unknown) {
        console.error('Error searching IGDB:', error);
        const msg = error instanceof Error ? error.message : String(error);
        throw new Error(`IGDB Search failed: ${msg}`);
    }
};

const searchSteamAppId = async (gameTitle: string): Promise<string | null> => {
    try {
        const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(gameTitle)}&l=english&cc=US`;
        const response = await fetch(url);
        if (!response.ok) return null;
        const data = await response.json();

        if (data.items && data.items.length > 0) {
            const app = data.items.find(
                (item: { type: string; id: number }) => item.type === 'app'
            );
            if (app) {
                return app.id.toString();
            }
        }
        return null;
    } catch (error) {
        console.error('Error searching Steam App ID:', error);
        return null;
    }
};

const getSteamRating = async (appId: string): Promise<number | null> => {
    try {
        const reviewsUrl = `https://store.steampowered.com/appreviews/${appId}?json=1&language=all`;
        const response = await fetch(reviewsUrl);

        if (!response.ok)
            throw new Error(`Steam API error: ${response.status}`);
        const data = await response.json();

        if (data.query_summary && data.query_summary.total_reviews > 0) {
            const total = data.query_summary.total_reviews;
            const positive = data.query_summary.total_positive;
            return Math.round((positive / total) * 100);
        }
        return null;
    } catch (error) {
        console.error('Error fetching Steam rating:', error);
        return null;
    }
};

const getSteamStoreDetails = async (
    appId: string
): Promise<{ release_year: number | null; metacritic: number | null }> => {
    try {
        const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&l=english`;
        const res = await fetch(url);
        if (!res.ok) return { release_year: null, metacritic: null };
        const json = await res.json();
        const entry = json?.[appId];
        if (!entry?.success || !entry?.data) {
            return { release_year: null, metacritic: null };
        }
        let releaseYear: number | null = null;
        const dateStr: string | undefined = entry.data.release_date?.date;
        if (dateStr) {
            const yearMatch = dateStr.match(/\b(19\d{2}|20\d{2})\b/);
            if (yearMatch) {
                releaseYear = parseInt(yearMatch[1], 10);
            }
        }
        const metacritic: number | null =
            typeof entry.data.metacritic?.score === 'number'
                ? Math.round(entry.data.metacritic.score)
                : null;
        return { release_year: releaseYear, metacritic };
    } catch {
        return { release_year: null, metacritic: null };
    }
};

interface BatchEnrichRequestItem {
    tempId: string;
    title: string;
    steam_app_id?: string | null;
}

interface BatchEnrichResponseItem {
    tempId: string;
    game_id: string | null;
    steam_app_id: string | null;
    cover_url: string | null;
    release_year: number | null;
    rating: number | null;
    steam_rating: number | null;
}

const lookupIGDBBySteamAppIds = async (
    appIds: string[]
): Promise<
    Map<
        string,
        {
            game_id: string;
            release_year: number | null;
            critic_rating: number | null;
            cover_url: string | null;
        }
    >
> => {
    const result = new Map<
        string,
        {
            game_id: string;
            release_year: number | null;
            critic_rating: number | null;
            cover_url: string | null;
        }
    >();
    if (appIds.length === 0) return result;

    try {
        const token = await getIGDBAccessToken();
        const quotedIds = appIds
            .map((id) => `"${id.replace(/"/g, '')}"`)
            .join(',');
        const body = `
            fields uid, game.id, game.name, game.first_release_date, game.aggregated_rating, game.total_rating, game.cover.image_id;
            where category = 1 & uid = (${quotedIds});
            limit 100;
        `;
        const res = await fetch('https://api.igdb.com/v4/external_games', {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Client-ID': IGDB_CLIENT_ID,
                Authorization: `Bearer ${token}`
            },
            body
        });
        if (!res.ok) return result;

        const rows: Array<{
            uid: string;
            game?: {
                id: number;
                first_release_date?: number;
                aggregated_rating?: number;
                total_rating?: number;
                cover?: { image_id: string };
            };
        }> = await res.json();

        for (const row of rows) {
            if (!row.uid || !row.game) continue;
            const rawCritic =
                row.game.aggregated_rating ?? row.game.total_rating ?? null;
            result.set(String(row.uid), {
                game_id: String(row.game.id),
                release_year: row.game.first_release_date
                    ? new Date(row.game.first_release_date * 1000).getFullYear()
                    : null,
                critic_rating:
                    rawCritic !== null ? Math.round(rawCritic) : null,
                cover_url: row.game.cover?.image_id
                    ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${row.game.cover.image_id}.jpg`
                    : null
            });
        }
    } catch (err) {
        console.warn('Batch IGDB external_games lookup failed:', err);
    }

    return result;
};

const batchEnrichGames = async (
    items: BatchEnrichRequestItem[]
): Promise<BatchEnrichResponseItem[]> => {
    const steamAppIds = Array.from(
        new Set(
            items
                .map((i) => i.steam_app_id)
                .filter((id): id is string => Boolean(id))
        )
    );

    const igdbBySteamMap = await lookupIGDBBySteamAppIds(steamAppIds);

    return await Promise.all(
        items.map(async (item) => {
            let appId = item.steam_app_id || null;
            let gameId: string | null = null;
            let releaseYear: number | null = null;
            let criticRating: number | null = null;
            let coverUrl: string | null = null;

            if (appId && igdbBySteamMap.has(appId)) {
                const matched = igdbBySteamMap.get(appId)!;
                gameId = matched.game_id;
                releaseYear = matched.release_year;
                criticRating = matched.critic_rating;
                coverUrl = matched.cover_url;
            } else {
                try {
                    const searched = await searchGamesFromIGDB(item.title);
                    if (searched.length > 0) {
                        const first = searched[0];
                        gameId = first.game_id;
                        releaseYear = first.release_year;
                        criticRating = first.critic_rating;
                        coverUrl = first.cover_url;
                        if (!appId && first.steam_app_id) {
                            appId = first.steam_app_id;
                        }
                    }
                } catch {
                    // ignore per-item IGDB error
                }
            }

            if (!appId) {
                appId = await searchSteamAppId(item.title);
            }

            const [steamRating, storeDetails] = await Promise.all([
                appId ? getSteamRating(appId) : Promise.resolve(null),
                appId && (releaseYear === null || criticRating === null)
                    ? getSteamStoreDetails(appId)
                    : Promise.resolve({
                          release_year: null,
                          metacritic: null
                      })
            ]);

            if (releaseYear === null && storeDetails.release_year !== null) {
                releaseYear = storeDetails.release_year;
            }
            if (criticRating === null && storeDetails.metacritic !== null) {
                criticRating = storeDetails.metacritic;
            }
            if (
                criticRating === null &&
                OPENCRITIC_API_KEY &&
                items.length <= 15
            ) {
                criticRating = await getOpenCriticRating(item.title);
            }

            return {
                tempId: item.tempId,
                game_id: gameId,
                steam_app_id: appId,
                cover_url: coverUrl,
                release_year: releaseYear,
                rating: criticRating,
                steam_rating: steamRating
            };
        })
    );
};

const getOpenCriticRating = async (
    gameTitle: string
): Promise<number | null> => {
    try {
        const searchUrl = `https://opencritic-api.p.rapidapi.com/game/search?criteria=${encodeURIComponent(gameTitle)}`;
        const searchRes = await fetch(searchUrl, {
            headers: {
                'X-RapidAPI-Key': OPENCRITIC_API_KEY,
                'X-RapidAPI-Host': 'opencritic-api.p.rapidapi.com'
            }
        });

        if (!searchRes.ok)
            throw new Error(`OpenCritic Search error: ${searchRes.status}`);
        const searchData = await searchRes.json();

        if (searchData.length > 0) {
            const ocGameId = searchData[0].id;
            const gameUrl = `https://opencritic-api.p.rapidapi.com/game/${ocGameId}`;
            const gameRes = await fetch(gameUrl, {
                headers: {
                    'X-RapidAPI-Key': OPENCRITIC_API_KEY,
                    'X-RapidAPI-Host': 'opencritic-api.p.rapidapi.com'
                }
            });
            const gameData = await gameRes.json();
            return gameData.topCriticScore
                ? Math.round(gameData.topCriticScore)
                : null;
        }
        return null;
    } catch (error) {
        console.error('Error fetching OpenCritic rating:', error);
        return null;
    }
};

const getGameLengthFromHLTB = async (
    gameTitle: string
): Promise<number | null> => {
    try {
        const payload = {
            searchType: 'games',
            searchTerms: gameTitle.split(' '),
            searchPage: 1,
            size: 20
        };

        const response = await fetch('https://howlongtobeat.com/api/search', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0'
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error(`HLTB API error: ${response.status}`);
        const data = await response.json();

        if (data.data && data.data.length > 0) {
            const game = data.data[0];
            const hours = game.comp_main / 3600;
            return hours > 0 ? Math.round(hours) : null;
        }
        return null;
    } catch (error) {
        console.error('Error fetching HLTB length:', error);
        return null;
    }
};

interface SteamImportedGame {
    steam_app_id: string;
    game_title: string;
    playtime_forever_minutes: number;
    cover_url: string;
}

const resolveSteamIdentifier = async (
    rawInput: string,
    apiKey: string
): Promise<{ steamId: string | null; vanity: string | null }> => {
    let cleaned = rawInput.trim();
    // Check if input is a URL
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

    // Check if cleaned input is 17-digit numeric steamId
    if (/^\d{17}$/.test(cleaned)) {
        return { steamId: cleaned, vanity: null };
    }

    // Otherwise it is treated as vanity URL
    const vanity = cleaned;
    if (apiKey) {
        try {
            const res = await fetch(
                `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${apiKey}&vanityurl=${encodeURIComponent(vanity)}`
            );
            if (res.ok) {
                const data = await res.json();
                if (
                    data.response &&
                    data.response.success === 1 &&
                    data.response.steamid
                ) {
                    return { steamId: data.response.steamid, vanity };
                }
            }
        } catch (e) {
            console.warn('Failed resolving vanity URL via Steam API:', e);
        }
    }

    return { steamId: null, vanity };
};

const fetchSteamGamesList = async (
    steamId: string | null,
    vanity: string | null,
    apiKey: string
): Promise<SteamImportedGame[]> => {
    // 1. Try official Steam Web API if key and steamId are available
    if (apiKey && steamId) {
        try {
            const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${apiKey}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1`;
            const res = await fetch(url);
            if (res.status === 403) {
                throw new Error(
                    'Steam API authentication failed (403). Please verify that the STEAM_API_KEY is valid.'
                );
            }
            if (res.ok) {
                const json = await res.json();
                if (json.response && Array.isArray(json.response.games)) {
                    if (json.response.games.length === 0) {
                        throw new Error(
                            'Steam connected, but returned 0 games. Please ensure that "Game details" are set to "Public" in your Steam Privacy Settings.'
                        );
                    }
                    return json.response.games.map(
                        (g: {
                            appid: number;
                            name: string;
                            playtime_forever?: number;
                        }) => ({
                            steam_app_id: String(g.appid),
                            game_title: g.name,
                            playtime_forever_minutes: g.playtime_forever || 0,
                            cover_url: `https://steamcdn-a.akamaihd.net/steam/apps/${g.appid}/library_600x900_2x.jpg`
                        })
                    );
                }
                throw new Error(
                    'No games returned by Steam. Please ensure that your Steam "Game details" are set to "Public" in Steam Privacy Settings.'
                );
            }
        } catch (err) {
            if (err instanceof Error) {
                throw err;
            }
            console.warn('Steam API GetOwnedGames failed:', err);
        }
    }

    // 2. Fallback to public Community Profile XML (works without API key for public profiles)
    const xmlUrl = steamId
        ? `https://steamcommunity.com/profiles/${steamId}/games?tab=all&xml=1`
        : `https://steamcommunity.com/id/${vanity}/games?tab=all&xml=1`;

    const response = await fetch(xmlUrl, {
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
    });

    if (!response.ok) {
        throw new Error(
            `Failed to access Steam profile (${response.status}). Ensure the profile URL is correct.`
        );
    }

    const xmlText = await response.text();

    if (xmlText.includes('<error>') || xmlText.includes('private')) {
        throw new Error(
            'The Steam profile or its game details are set to Private. Please set "Game details" to "Public" in Steam Privacy Settings and try again.'
        );
    }

    const games: SteamImportedGame[] = [];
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

            games.push({
                steam_app_id: appId,
                game_title: title,
                playtime_forever_minutes: Math.round(hours * 60),
                cover_url: `https://steamcdn-a.akamaihd.net/steam/apps/${appId}/library_600x900_2x.jpg`
            });
        }
    }

    if (games.length === 0 && !xmlText.includes('<games>')) {
        throw new Error(
            'No games found. Please check that your Steam game details are set to Public.'
        );
    }

    return games;
};

// MAIN HANDLER
serve(async (req) => {
    // 1. Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        // 2. Parse request body
        const { action, query, title, igdbGameId, steamIdentifier, items } =
            await req.json();

        if (action === 'batch-enrich') {
            if (!Array.isArray(items) || items.length === 0) {
                return new Response(JSON.stringify({ data: [] }), {
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    },
                    status: 200
                });
            }

            const enrichedItems = await batchEnrichGames(
                items.slice(0, 30) as BatchEnrichRequestItem[]
            );

            return new Response(JSON.stringify({ data: enrichedItems }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        if (action === 'steam-import') {
            if (!steamIdentifier) {
                return new Response(
                    JSON.stringify({
                        error: 'Missing Steam ID or profile URL'
                    }),
                    {
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        },
                        status: 400
                    }
                );
            }

            const { steamId, vanity } = await resolveSteamIdentifier(
                steamIdentifier,
                STEAM_API_KEY
            );
            if (!steamId && !vanity) {
                return new Response(
                    JSON.stringify({
                        error: 'Could not resolve Steam ID or profile URL'
                    }),
                    {
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        },
                        status: 400
                    }
                );
            }

            const games = await fetchSteamGamesList(
                steamId,
                vanity,
                STEAM_API_KEY
            );

            return new Response(
                JSON.stringify({
                    data: games,
                    steamId: steamId || vanity,
                    total: games.length
                }),
                {
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json'
                    },
                    status: 200
                }
            );
        }

        if (action === 'search') {
            if (!query) {
                return new Response(
                    JSON.stringify({ error: 'Missing query for search' }),
                    {
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        },
                        status: 400
                    }
                );
            }
            const results = await searchGamesFromIGDB(query);
            return new Response(JSON.stringify({ data: results }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        if (action === 'enrich') {
            if (!title) {
                return new Response(
                    JSON.stringify({ error: 'Missing title for enrich' }),
                    {
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        },
                        status: 400
                    }
                );
            }

            const igdbData = await searchGamesFromIGDB(title);
            const exactMatch = igdbGameId
                ? igdbData.find(
                      (g: { game_id: string }) => g.game_id === igdbGameId
                  ) || igdbData[0]
                : igdbData[0];

            if (!exactMatch) {
                return new Response(
                    JSON.stringify({
                        data: null,
                        message: 'Game not found in IGDB'
                    }),
                    {
                        headers: {
                            ...corsHeaders,
                            'Content-Type': 'application/json'
                        },
                        status: 404
                    }
                );
            }

            const [steamRating, ocRating, lengthHours] =
                await Promise.allSettled([
                    (async () => {
                        let appId = exactMatch.steam_app_id;
                        if (!appId) {
                            appId = await searchSteamAppId(title);
                            exactMatch.steam_app_id = appId; // guardarlo para retornarlo en el JSON final
                        }
                        if (appId) {
                            return await getSteamRating(appId);
                        }
                        return null;
                    })(),
                    getOpenCriticRating(title),
                    getGameLengthFromHLTB(title)
                ]);

            const ocVal =
                ocRating.status === 'fulfilled' && ocRating.value !== null
                    ? ocRating.value
                    : exactMatch.critic_rating;
            const steamVal =
                steamRating.status === 'fulfilled' ? steamRating.value : null;

            const enrichedData = {
                game_id: exactMatch.game_id,
                game_title: exactMatch.game_title,
                steam_app_id: exactMatch.steam_app_id,
                release_year: exactMatch.release_year,
                rating: ocVal,
                steam_rating: steamVal,
                length_hours:
                    lengthHours.status === 'fulfilled'
                        ? lengthHours.value
                        : null,
                game_type: null,
                status: 'pending',
                dropped: false,
                beaten_before: false,
                recommended: false,
                notes: null
            };

            return new Response(JSON.stringify({ data: enrichedData }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        return new Response(JSON.stringify({ error: 'Invalid action' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 400
        });
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        return new Response(JSON.stringify({ error: msg }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 500
        });
    }
});
