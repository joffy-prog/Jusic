import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const AUDIUS_API = "https://discoveryprovider.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";
const ITUNES_API = "https://itunes.apple.com/search";
const MUSICBRAINZ_API = "https://musicbrainz.org/ws/2";

app.use(cors({
    origin: "http://localhost:5173"
}));

app.use(express.json());


// ========================================
// SHARED REQUEST HELPER
// ========================================

async function fetchJSON(url, headers = {}) {
    const response = await fetch(url, {
        method: "GET",
        headers: headers,
        signal: AbortSignal.timeout(20000)
    });

    const responseText = await response.text();

    let result;

    try {
        result = JSON.parse(responseText);
    } catch (error) {
        throw new Error("Invalid API response.");
    }

    if (!response.ok) {
        throw new Error(
            "API returned status " +
            response.status + ": " +
            responseText.substring(0, 300)
        );
    }

    return result;
}


// ========================================
// AUDIUS CONFIGURATION
// ========================================

function getAudiusHeaders() {
    const headers = {};

    if (process.env.AUDIUS_API_KEY) {
        headers["x-api-key"] = process.env.AUDIUS_API_KEY;
    }

    return headers;
}


// ========================================
// AUDIUS REQUEST
// ========================================

async function audiusRequest(endpoint, params = {}) {
    const url = new URL(AUDIUS_API + endpoint);

    Object.keys(params).forEach(function(key) {
        if (params[key] !== undefined && params[key] !== null) {
            url.searchParams.set(key, String(params[key]));
        }
    });

    return await fetchJSON(url, getAudiusHeaders());
}


// ========================================
// NORMALIZE AUDIUS TRACKS
// ========================================

function normalizeAudiusTrack(track) {
    let artwork = null;

    if (track.artwork) {
        artwork =
            track.artwork["480x480"] ||
            track.artwork["150x150"] ||
            track.artwork["1000x1000"] ||
            null;
    }

    return {
        id: "audius:" + String(track.id),
        providerId: String(track.id),
        title: track.title || "Unknown title",

        artist: track.user && track.user.name ?
            track.user.name : "Unknown artist",

        album: "Audius",
        artwork: artwork,
        duration: Number(track.duration) || 0,

        source: "Audius",
        streamUrl: "http://localhost:" + PORT +
            "/api/audius/stream/" +
            encodeURIComponent(String(track.id)),

        previewUrl: null,
        externalUrl: track.permalink || null,

        streamable: Boolean(track.is_streamable),
        downloadable: Boolean(track.is_downloadable),

        playbackType: "full"
    };
}


// ========================================
// JAMENDO SEARCH
// ========================================

async function searchJamendo(query, limit) {
    const clientId = process.env.JAMENDO_CLIENT_ID;

    if (!clientId) {
        throw new Error("JAMENDO_CLIENT_ID is missing from .env");
    }

    const url = new URL(JAMENDO_API + "/tracks/");

    url.searchParams.set("client_id", clientId);
    url.searchParams.set("format", "json");
    url.searchParams.set("search", query);
    url.searchParams.set("limit", String(Math.min(limit, 200)));
    url.searchParams.set("offset", "0");
    url.searchParams.set("audioformat", "mp32");
    url.searchParams.set("imagesize", "500");
    url.searchParams.set("include", "licenses");
    url.searchParams.set("type", "single albumtrack");

    const result = await fetchJSON(url);

    if (result.headers && result.headers.status !== "success") {
        throw new Error(
            result.headers.error_message || "Jamendo search failed."
        );
    }

    const tracks = Array.isArray(result.results) ?
        result.results : [];

    return tracks.map(function(track) {
        const streamUrl = track.audio || null;

        return {
            id: "jamendo:" + String(track.id),
            providerId: String(track.id),

            title: track.name || "Unknown title",
            artist: track.artist_name || "Unknown artist",
            album: track.album_name || "Single",

            artwork: track.album_image || track.image || null,

            duration: Number(track.duration) || 0,

            source: "Jamendo",

            streamUrl: streamUrl,
            previewUrl: null,

            externalUrl: track.shareurl || track.shorturl || null,

            streamable: Boolean(streamUrl),

            downloadable: Boolean(track.audiodownload_allowed),

            downloadUrl: track.audiodownload_allowed ?
                track.audiodownload || null : null,

            license: track.license_ccurl || null,

            playbackType: "full"
        };
    });
}


// ========================================
// ITUNES SEARCH
// ========================================

async function searchITunes(query, limit) {
    const url = new URL(ITUNES_API);

    url.searchParams.set("term", query);
    url.searchParams.set("media", "music");
    url.searchParams.set("entity", "song");
    url.searchParams.set("country", "KE");
    url.searchParams.set("limit", String(Math.min(limit, 200)));

    const result = await fetchJSON(url);

    const tracks = Array.isArray(result.results) ?
        result.results : [];

    return tracks.map(function(track) {
        return {
            id: "itunes:" + String(track.trackId),
            providerId: String(track.trackId),

            title: track.trackName || "Unknown title",
            artist: track.artistName || "Unknown artist",

            album: track.collectionName || "Unknown album",

            artwork: track.artworkUrl100 || null,

            duration: Math.floor(
                Number(track.trackTimeMillis || 0) / 1000
            ),

            source: "iTunes",

            streamUrl: null,
            previewUrl: track.previewUrl || null,

            externalUrl: track.trackViewUrl || null,

            streamable: false,
            downloadable: false,

            playbackType: track.previewUrl ?
                "preview" : "external"
        };
    });
}


// ========================================
// MUSICBRAINZ SEARCH
// ========================================

async function searchMusicBrainz(query, limit) {
    const url = new URL(MUSICBRAINZ_API + "/recording");

    url.searchParams.set("query", query);
    url.searchParams.set("fmt", "json");
    url.searchParams.set("limit", String(Math.min(limit, 100)));
    url.searchParams.set("offset", "0");

    const result = await fetchJSON(url, {
        "User-Agent": "JusicMusicApp/1.0 (music discovery application)"
    });

    const recordings = Array.isArray(result.recordings) ?
        result.recordings : [];

    return recordings.map(function(recording) {
        let artist = "Unknown artist";

        if (recording["artist-credit"] &&
            recording["artist-credit"].length > 0) {

            artist = recording["artist-credit"].map(function(item) {
                if (typeof item === "string") {
                    return item;
                }

                return item.name ||
                    (item.artist && item.artist.name) ||
                    "";
            }).join("");
        }

        let album = "Unknown release";

        if (recording.releases &&
            recording.releases.length > 0) {
            album = recording.releases[0].title ||
                "Unknown release";
        }

        return {
            id: "musicbrainz:" + recording.id,
            providerId: recording.id,

            title: recording.title || "Unknown title",
            artist: artist,

            album: album,

            artwork: null,

            duration: Math.floor(
                Number(recording.length || 0) / 1000
            ),

            source: "MusicBrainz",

            streamUrl: null,
            previewUrl: null,

            externalUrl: "https://musicbrainz.org/recording/" +
                recording.id,

            streamable: false,
            downloadable: false,

            playbackType: "metadata"
        };
    });
}


// ========================================
// HOME
// ========================================

app.get("/", function(req, res) {
    res.json({
        success: true,
        message: "Welcome to the Jusic Music API"
    });
});


// ========================================
// HEALTH CHECK
// ========================================

app.get("/api/health", function(req, res) {
    res.json({
        success: true,
        server: "Jusic Backend",
        status: "Running"
    });
});


// ========================================
// INDIVIDUAL AUDIUS SEARCH
// ========================================

app.get("/api/audius/search", async function(req, res) {
    try {
        const query = String(req.query.q || "").trim();

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Enter a song or artist name."
            });
        }

        const limit = Math.min(
            Math.max(Number(req.query.limit) || 50, 1),
            50
        );

        const offset = Math.min(
            Math.max(Number(req.query.offset) || 0, 0),
            10000
        );

        const result = await audiusRequest("/tracks/search", {
            query: query,
            limit: limit,
            offset: offset,
            sort_method: "relevant"
        });

        const rawTracks = Array.isArray(result.data) ?
            result.data : [];

        const tracks = rawTracks.map(normalizeAudiusTrack);

        res.json({
            success: true,
            query: query,
            total: tracks.length,
            limit: limit,
            offset: offset,
            nextOffset: offset + tracks.length,
            hasMore: tracks.length === limit,
            tracks: tracks
        });

    } catch (error) {
        console.error("Audius search error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to search Audius.",
            error: error.message
        });
    }
});


// ========================================
// INDIVIDUAL JAMENDO SEARCH
// ========================================

app.get("/api/jamendo/search", async function(req, res) {
    try {
        const query = String(req.query.q || "").trim();

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Enter a song or artist name."
            });
        }

        const tracks = await searchJamendo(
            query,
            Number(req.query.limit) || 50
        );

        res.json({
            success: true,
            source: "Jamendo",
            total: tracks.length,
            tracks: tracks
        });

    } catch (error) {
        console.error("Jamendo search error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to search Jamendo.",
            error: error.message
        });
    }
});


// ========================================
// INDIVIDUAL ITUNES SEARCH
// ========================================

app.get("/api/itunes/search", async function(req, res) {
    try {
        const query = String(req.query.q || "").trim();

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Enter a song or artist name."
            });
        }

        const tracks = await searchITunes(
            query,
            Number(req.query.limit) || 50
        );

        res.json({
            success: true,
            source: "iTunes",
            total: tracks.length,
            tracks: tracks
        });

    } catch (error) {
        console.error("iTunes search error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to search iTunes.",
            error: error.message
        });
    }
});


// ========================================
// INDIVIDUAL MUSICBRAINZ SEARCH
// ========================================

app.get("/api/musicbrainz/search", async function(req, res) {
    try {
        const query = String(req.query.q || "").trim();

        if (!query) {
            return res.status(400).json({
                success: false,
                message: "Enter a song or artist name."
            });
        }

        const tracks = await searchMusicBrainz(
            query,
            Number(req.query.limit) || 25
        );

        res.json({
            success: true,
            source: "MusicBrainz",
            total: tracks.length,
            tracks: tracks
        });

    } catch (error) {
        console.error("MusicBrainz search error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to search MusicBrainz.",
            error: error.message
        });
    }
});


// ========================================
// COMBINED MUSIC SEARCH
// ========================================

app.get("/api/search", async function(req, res) {
    const query = String(req.query.q || "").trim();

    if (!query) {
        return res.status(400).json({
            success: false,
            message: "Enter a song or artist name."
        });
    }

    const limit = Math.min(
        Math.max(Number(req.query.limit) || 30, 1),
        50
    );

    console.log("Jusic combined search:", query);

    const searches = await Promise.allSettled([
        audiusRequest("/tracks/search", {
            query: query,
            limit: limit,
            offset: 0,
            sort_method: "relevant"
        }).then(function(result) {
            const tracks = Array.isArray(result.data) ?
                result.data : [];

            return tracks.map(normalizeAudiusTrack);
        }),

        searchJamendo(query, limit),

        searchITunes(query, limit),

        searchMusicBrainz(query, Math.min(limit, 25))
    ]);

    const providerNames = [
        "Audius",
        "Jamendo",
        "iTunes",
        "MusicBrainz"
    ];

    const combinedTracks = [];
    const providerStatus = {};

    searches.forEach(function(result, index) {
        const provider = providerNames[index];

        if (result.status === "fulfilled") {
            providerStatus[provider] = {
                success: true,
                total: result.value.length
            };

            result.value.forEach(function(track) {
                combinedTracks.push(track);
            });

        } else {
            providerStatus[provider] = {
                success: false,
                total: 0,
                error: result.reason ?
                    result.reason.message : "Unknown provider error"
            };

            console.error(
                provider + " search failed:",
                providerStatus[provider].error
            );
        }
    });

    res.json({
        success: true,
        query: query,

        total: combinedTracks.length,

        providers: providerStatus,

        tracks: combinedTracks
    });
});


// ========================================
// AUDIUS TRACK DETAILS
// ========================================

app.get("/api/audius/track/:trackId", async function(req, res) {
    try {
        const trackId = String(req.params.trackId || "").trim();

        if (!trackId) {
            return res.status(400).json({
                success: false,
                message: "A track ID is required."
            });
        }

        const result = await audiusRequest(
            "/tracks/" + encodeURIComponent(trackId)
        );

        if (!result.data) {
            return res.status(404).json({
                success: false,
                message: "Track not found."
            });
        }

        res.json({
            success: true,
            track: result.data
        });

    } catch (error) {
        console.error("Audius track error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to retrieve this track.",
            error: error.message
        });
    }
});


// ========================================
// AUDIUS STREAMING
// ========================================

app.get("/api/audius/stream/:trackId", async function(req, res) {
    try {
        const trackId = String(req.params.trackId || "").trim();

        if (!trackId) {
            return res.status(400).json({
                success: false,
                message: "A track ID is required."
            });
        }

        const result = await audiusRequest(
            "/tracks/" + encodeURIComponent(trackId)
        );

        const track = result.data;

        if (!track) {
            return res.status(404).json({
                success: false,
                message: "Track not found."
            });
        }

        if (track.is_streamable === false) {
            return res.status(403).json({
                success: false,
                message: "This track is not available for streaming."
            });
        }

        if (!track.stream || !track.stream.url) {
            return res.status(502).json({
                success: false,
                message: "Audius did not provide a stream URL."
            });
        }

        const audioUrl = new URL(track.stream.url);

        if (audioUrl.protocol !== "https:") {
            throw new Error("Invalid streaming URL.");
        }

        console.log(
            "Jusic streaming:",
            track.title,
            "| ID:",
            track.id
        );

        res.redirect(302, audioUrl.toString());

    } catch (error) {
        console.error("Audius streaming error:", error.message);

        res.status(502).json({
            success: false,
            message: "Unable to stream this Audius track.",
            error: error.message
        });
    }
});


// ========================================
// START SERVER
// ========================================

app.listen(PORT, function() {
    console.log("================================");
    console.log("       JUSIC BACKEND");
    console.log("================================");

    console.log("Audius: Connected");
    console.log("Jamendo:", process.env.JAMENDO_CLIENT_ID ?
        "Configured" :
        "Missing Client ID");

    console.log("iTunes: Available");
    console.log("MusicBrainz: Available");

    console.log(
        "Server running at http://localhost:" + PORT
    );
});

// ========================================
// TUBIDY SEARCH LINK
// ========================================

app.get("/api/tubidy/search", function(req, res) {
    const query = String(req.query.q || "").trim();

    if (!query) {
        return res.status(400).json({
            success: false,
            message: "Enter a song or artist name."
        });
    }

    res.json({
        success: true,
        source: "Tubidy",
        query: query,
        searchUrl: "https://tubidy.com/search/" +
            encodeURIComponent(query)
    });
});