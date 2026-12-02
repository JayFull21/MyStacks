
// ------------------------------------------------------------
// 1. API KEYS AND IMAGE SIZES
// ------------------------------------------------------------

const TMDB_KEY = "e2e0666a77307b9432bbf444cb60e3c2";
const RAWG_KEY = "bebc41a2da174963a9d586221633d74b";

const TMDB_IMG = "https://image.tmdb.org/t/p/w342";
const TMDB_BACKDROP = "https://image.tmdb.org/t/p/w1280";
const TMDB_FACE = "https://image.tmdb.org/t/p/w185";

// ------------------------------------------------------------
// 2. SHARED HELPERS
// ------------------------------------------------------------

// Builds the link to our own page for one title, e.g. title.html?type=movie&id=550
function titleLink(type, id) {
    return "title.html?type=" + type + "&id=" + encodeURIComponent(id);
}

// Downloads a web address and returns its JSON data (stops with an error if it fails)
async function getJSON(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("Request failed with status " + response.status);
    }
    return response.json();
}

// True if an API key hasn't been filled in yet
function keyMissing(key) {
    return !key || key.startsWith("YOUR_");
}

// ------------------------------------------------------------
// 3. MOVIES (TMDB)
// ------------------------------------------------------------

// Turns TMDB's list of movies into our simple card format
function mapTmdb(results) {
    return results.map(function (m) {
        return {
            type: "movie",
            id: m.id,
            title: m.title,
            image: m.poster_path ? TMDB_IMG + m.poster_path : "",
            meta: (m.release_date ? m.release_date.slice(0, 4) : "N/A") +
                  " | Rating " + (m.vote_average ? m.vote_average.toFixed(1) : "-") + "/10",
            link: titleLink("movie", m.id),
            source: "https://www.themoviedb.org/movie/" + m.id,
            backdrop: m.backdrop_path ? TMDB_BACKDROP + m.backdrop_path : "",
            year: m.release_date ? m.release_date.slice(0, 4) : ""
        };
    });
}

// Gets this week's trending movies
async function tmdbTrending() {
    if (keyMissing(TMDB_KEY)) throw new Error("Add your TMDB key in js/api.js");
    const data = await getJSON("https://api.themoviedb.org/3/trending/movie/week?api_key=" + TMDB_KEY);
    return mapTmdb(data.results);
}

// Searches TMDB for movies matching what the user typed
async function tmdbSearch(query) {
    if (keyMissing(TMDB_KEY)) throw new Error("Add your TMDB key in js/api.js");
    const data = await getJSON("https://api.themoviedb.org/3/search/movie?api_key=" + TMDB_KEY +
                               "&query=" + encodeURIComponent(query));
    return mapTmdb(data.results);
}

// ------------------------------------------------------------
// 4. GAMES (RAWG)
// ------------------------------------------------------------

// Turns RAWG's list of games into our simple card format
function mapRawg(results) {
    return results.map(function (g) {
        return {
            type: "game",
            id: g.id,
            title: g.name,
            image: g.background_image || "",
            meta: (g.released ? g.released.slice(0, 4) : "N/A") +
                  " | Rating " + (g.rating ? g.rating.toFixed(1) : "-") + "/5",
            link: titleLink("game", g.id),
            source: "https://rawg.io/games/" + g.slug
        };
    });
}

// Gets the most popular games right now
async function rawgTrending() {
    if (keyMissing(RAWG_KEY)) throw new Error("Add your RAWG key in js/api.js");
    const data = await getJSON("https://api.rawg.io/api/games?key=" + RAWG_KEY +
                               "&ordering=-added&page_size=12");
    return mapRawg(data.results);
}

// Searches RAWG for games matching what the user typed
async function rawgSearch(query) {
    if (keyMissing(RAWG_KEY)) throw new Error("Add your RAWG key in js/api.js");
    const data = await getJSON("https://api.rawg.io/api/games?key=" + RAWG_KEY +
                               "&page_size=12&search=" + encodeURIComponent(query));
    return mapRawg(data.results);
}

// ------------------------------------------------------------
// 5. ANIME (JIKAN, WITH ANILIST AS A BACKUP)
// ------------------------------------------------------------

// Turns Jikan's list of anime into our simple card format
function mapJikan(results) {
    return results.map(function (a) {
        return {
            type: "anime",
            id: a.mal_id,
            title: a.title_english || a.title,
            image: a.images && a.images.jpg ? a.images.jpg.image_url : "",
            meta: (a.episodes ? a.episodes + " eps" : "Ongoing") +
                  " | Score " + (a.score ? a.score : "-") + "/10",
            link: titleLink("anime", a.mal_id),
            source: a.url
        };
    });
}

// If Jikan fails once, we skip it for an hour and go straight to AniList,
// so anime pages don't have to wait for Jikan to time out every time.
const JIKAN_SKIP_KEY = "mystacks_skip_jikan";
const JIKAN_SKIP_MS = 60 * 60 * 1000;

// True if Jikan failed in the last hour
function jikanSkipped() {
    try {
        const failedAt = Number(localStorage.getItem(JIKAN_SKIP_KEY));
        return failedAt > 0 && Date.now() - failedAt < JIKAN_SKIP_MS;
    } catch (err) {
        return false;
    }
}

// Remembers (in this browser) that Jikan just failed
function markJikanDown() {
    try {
        localStorage.setItem(JIKAN_SKIP_KEY, String(Date.now()));
    } catch (err) {
        // Storage can be blocked in private windows; then we just retry Jikan next time
    }
}

// Same as getJSON, but gives up after a few seconds so the backup can take over
async function getJSONWithTimeout(url, ms) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, ms);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Request failed with status " + response.status);
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

// ------------------------------------------------------------
// 5b. ANIME BACKUP (ANILIST, NO KEY NEEDED)
// ------------------------------------------------------------

// AniList works differently: we send one request that lists the fields we want back
const ANILIST_QUERY = `
query ($search: String, $status: MediaStatus, $sort: [MediaSort]) {
  Page(perPage: 12) {
    media(type: ANIME, isAdult: false, search: $search, status: $status, sort: $sort) {
      id
      idMal
      title { romaji english }
      coverImage { large }
      episodes
      averageScore
      siteUrl
    }
  }
}`;

// Asks AniList for a list of anime
async function anilistRequest(variables) {
    const response = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query: ANILIST_QUERY, variables: variables })
    });
    if (!response.ok) throw new Error("AniList request failed with status " + response.status);
    const json = await response.json();
    return json.data.Page.media.map(mapAnilistCard);
}

// Turns one AniList anime into our simple card format
function mapAnilistCard(a) {
        const id = a.idMal ? a.idMal : "al-" + a.id;
        return {
            type: "anime",
            // Use the MyAnimeList ID when AniList has one, so it matches Jikan's IDs
            id: id,
            title: a.title.english || a.title.romaji,
            image: a.coverImage ? a.coverImage.large : "",
            meta: (a.episodes ? a.episodes + " eps" : "Ongoing") +
                  " | Score " + (a.averageScore ? (a.averageScore / 10).toFixed(1) : "-") + "/10",
            link: titleLink("anime", id),
            source: a.siteUrl
        };
}

// Gets the top airing anime (tries Jikan first, then AniList)
async function jikanTop() {
    if (jikanSkipped()) {
        return anilistRequest({ status: "RELEASING", sort: ["POPULARITY_DESC"] });
    }
    try {
        const data = await getJSONWithTimeout("https://api.jikan.moe/v4/top/anime?filter=airing&limit=12", 3000);
        return mapJikan(data.data);
    } catch (err) {
        markJikanDown();
        console.warn("Jikan unavailable, using AniList:", err.message);
        return anilistRequest({ status: "RELEASING", sort: ["POPULARITY_DESC"] });
    }
}

// Searches for anime (tries Jikan first, then AniList)
async function jikanSearch(query) {
    if (jikanSkipped()) {
        return anilistRequest({ search: query, sort: ["SEARCH_MATCH"] });
    }
    try {
        const data = await getJSONWithTimeout("https://api.jikan.moe/v4/anime?sfw=true&limit=12&q=" +
                                              encodeURIComponent(query), 3000);
        return mapJikan(data.data);
    } catch (err) {
        markJikanDown();
        console.warn("Jikan unavailable, using AniList:", err.message);
        return anilistRequest({ search: query, sort: ["SEARCH_MATCH"] });
    }
}

// ------------------------------------------------------------
// 6. DRAWING CARDS ON THE PAGE
// ------------------------------------------------------------

// Bootstrap grid for cards: 2 per row on phones, up to 5 on wide screens
const GRID_CLASS = "row row-cols-2 row-cols-sm-3 row-cols-lg-4 row-cols-xl-5 g-3 media-grid";

// Draws a grid of Bootstrap cards, one for each title.
// Text from the APIs is added with textContent (not innerHTML), so nothing
// from an outside website can run as code on our page.
function renderCards(container, items) {
    container.innerHTML = "";
    if (items.length === 0) {
        showMessage(container, "No results found.");
        return;
    }
    items.forEach(function (item) {
        const col = document.createElement("div");
        col.className = "col";

        const card = document.createElement("div");
        card.className = "card media-card";

        const link = document.createElement("a");
        link.className = "media-link";
        link.href = item.link;

        if (item.image) {
            const img = document.createElement("img");
            img.className = "card-img-top";
            img.src = item.image;
            img.alt = item.title + " cover";
            img.loading = "lazy";
            link.appendChild(img);
        }

        const body = document.createElement("div");
        body.className = "card-body";

        const title = document.createElement("h3");
        title.className = "card-title";
        title.textContent = item.title;
        body.appendChild(title);

        if (item.meta) {
            const meta = document.createElement("p");
            meta.className = "card-meta";
            meta.textContent = item.meta;
            body.appendChild(meta);
        }

        // Recommendations say why a title was picked
        if (item.reason) {
            const reason = document.createElement("p");
            reason.className = "reason";
            reason.textContent = item.reason;
            body.appendChild(reason);
        }

        link.appendChild(body);
        card.appendChild(link);

        // Like / rate / status buttons, only on pages that load js/stacks.js
        if (typeof addStackControls === "function" && item.type && item.id != null) {
            addStackControls(card, item);
        }

        col.appendChild(card);
        container.appendChild(col);
    });
}

// Shows a short message (like "Loading..." or an error) where the cards go
function showMessage(container, text) {
    container.innerHTML = "";
    const p = document.createElement("p");
    p.className = "col-12 w-100 text-center text-body-secondary py-4 mb-0";
    p.textContent = text;
    container.appendChild(p);
}

// Shows "Loading...", gets titles from an API, then draws them as cards
async function loadInto(container, loader, limit) {
    showMessage(container, "Loading...");
    try {
        // Load the user's saved likes/ratings first so the cards show them
        if (typeof loadMyStack === "function") await loadMyStack();
        let items = await loader();
        if (limit) items = items.slice(0, limit);
        renderCards(container, items);
    } catch (err) {
        showMessage(container, "Couldn't load results: " + err.message);
    }
}

// ------------------------------------------------------------
// 7. THE SEARCH BOX ON THE MOVIES / GAMES / ANIME PAGES
// ------------------------------------------------------------

// Shows trending titles when the page opens, then search results when the user searches
function setupDiscover(options) {
    const form = document.getElementById("search-form");
    const input = document.getElementById("search-input");
    const results = document.getElementById("results");
    const heading = document.getElementById("results-heading");

    loadInto(results, options.trending);

    form.addEventListener("submit", function (event) {
        event.preventDefault();
        const query = input.value.trim();
        if (query === "") {
            heading.textContent = options.trendingLabel;
            loadInto(results, options.trending);
            return;
        }
        heading.textContent = 'Results for "' + query + '"';
        loadInto(results, function () { return options.search(query); });
    });
}

// ------------------------------------------------------------
// 8. FULL DETAILS FOR ONE TITLE (USED BY title.html)
// ------------------------------------------------------------

// Each function returns the same shape, so one page can show movies, games, and anime:
// { type, id, title, poster, backdrop, year, tagline, overview, genres[], facts[[label, value]],
//   people[{ name, role, image }], peopleLabel, trailer, screenshots[], sourceName, sourceUrl, similar[] }

// Turns minutes into "2h 19m"
function formatRuntime(minutes) {
    if (!minutes) return "";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return (h ? h + "h " : "") + m + "m";
}

// Turns "1999-10-15" into "October 15, 1999"
function formatDate(text) {
    if (!text) return "";
    const d = new Date(text + "T00:00:00");
    if (isNaN(d)) return text;
    return d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

// Removes HTML tags from AniList's descriptions so they show as plain text
function stripTags(text) {
    if (!text) return "";
    return text.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").trim();
}

// Gets everything about one movie: info, cast, trailer, and similar movies
async function tmdbDetails(id) {
    if (keyMissing(TMDB_KEY)) throw new Error("Add your TMDB key in js/api.js");
    const m = await getJSON("https://api.themoviedb.org/3/movie/" + encodeURIComponent(id) +
                            "?api_key=" + TMDB_KEY + "&append_to_response=credits,videos,recommendations");
    const crew = (m.credits && m.credits.crew) || [];
    const directors = crew.filter(function (c) { return c.job === "Director"; })
                          .map(function (c) { return c.name; });
    const videos = (m.videos && m.videos.results) || [];
    const trailer = videos.find(function (v) { return v.site === "YouTube" && v.type === "Trailer" && v.official; }) ||
                    videos.find(function (v) { return v.site === "YouTube" && v.type === "Trailer"; });
    return {
        type: "movie",
        id: m.id,
        title: m.title,
        poster: m.poster_path ? TMDB_IMG + m.poster_path : "",
        backdrop: m.backdrop_path ? TMDB_BACKDROP + m.backdrop_path : "",
        year: m.release_date ? m.release_date.slice(0, 4) : "",
        tagline: m.tagline || "",
        overview: m.overview || "",
        genres: (m.genres || []).map(function (g) { return g.name; }),
        facts: [
            ["Directed by", directors.join(", ")],
            ["Released", formatDate(m.release_date)],
            ["Runtime", formatRuntime(m.runtime)],
            ["TMDB score", m.vote_average ? m.vote_average.toFixed(1) + "/10" : ""]
        ],
        peopleLabel: "Cast",
        people: ((m.credits && m.credits.cast) || []).slice(0, 10).map(function (c) {
            return { name: c.name, role: c.character, image: c.profile_path ? TMDB_FACE + c.profile_path : "" };
        }),
        trailer: trailer ? trailer.key : "",
        screenshots: [],
        sourceName: "TMDB",
        sourceUrl: "https://www.themoviedb.org/movie/" + m.id,
        similar: mapTmdb(((m.recommendations && m.recommendations.results) || []).slice(0, 8))
    };
}

// Gets everything about one game: info and screenshots
async function rawgDetails(id) {
    if (keyMissing(RAWG_KEY)) throw new Error("Add your RAWG key in js/api.js");
    const base = "https://api.rawg.io/api/games/" + encodeURIComponent(id);
    const g = await getJSON(base + "?key=" + RAWG_KEY);
    let shots = [];
    try {
        const s = await getJSON(base + "/screenshots?key=" + RAWG_KEY);
        shots = (s.results || []).slice(0, 6).map(function (x) { return x.image; });
    } catch (err) {
        console.warn("No screenshots:", err.message);
    }
    function names(list) {
        return (list || []).map(function (x) { return x.name || (x.platform && x.platform.name); }).join(", ");
    }
    return {
        type: "game",
        id: g.id,
        title: g.name,
        poster: g.background_image || "",
        backdrop: g.background_image_additional || g.background_image || "",
        year: g.released ? g.released.slice(0, 4) : "",
        tagline: "",
        overview: g.description_raw || "",
        genres: (g.genres || []).map(function (x) { return x.name; }),
        facts: [
            ["Developer", names(g.developers)],
            ["Publisher", names(g.publishers)],
            ["Released", formatDate(g.released)],
            ["Platforms", names(g.platforms)],
            ["ESRB", g.esrb_rating ? g.esrb_rating.name : ""],
            ["Metacritic", g.metacritic ? String(g.metacritic) : ""],
            ["RAWG rating", g.rating ? g.rating.toFixed(1) + "/5" : ""]
        ],
        peopleLabel: "",
        people: [],
        trailer: "",
        screenshots: shots,
        sourceName: "RAWG",
        sourceUrl: "https://rawg.io/games/" + g.slug,
        similar: []
    };
}

// Gets everything about one anime (tries Jikan first, then AniList)
async function animeDetails(id) {
    const text = String(id);
    if (text.startsWith("al-")) {
        return anilistDetails({ id: Number(text.slice(3)) });
    }
    if (jikanSkipped()) {
        return anilistDetails({ idMal: Number(text) });
    }
    try {
        return await jikanDetails(text);
    } catch (err) {
        markJikanDown();
        console.warn("Jikan unavailable, using AniList:", err.message);
        return anilistDetails({ idMal: Number(text) });
    }
}

// Gets one anime's info, characters, and similar anime from Jikan
async function jikanDetails(malId) {
    const base = "https://api.jikan.moe/v4/anime/" + encodeURIComponent(malId);
    const a = (await getJSONWithTimeout(base + "/full", 3000)).data;

    // Extra info is optional; if Jikan rate-limits these, the page still works
    let chars = [];
    let recs = [];
    try {
        const results = await Promise.all([
            getJSONWithTimeout(base + "/characters", 6000),
            getJSONWithTimeout(base + "/recommendations", 6000)
        ]);
        chars = results[0].data || [];
        recs = results[1].data || [];
    } catch (err) {
        console.warn("Some anime extras didn't load:", err.message);
    }
    chars.sort(function (x, y) { return (x.role === "Main" ? 0 : 1) - (y.role === "Main" ? 0 : 1); });

    return {
        type: "anime",
        id: a.mal_id,
        title: a.title_english || a.title,
        poster: a.images && a.images.jpg ? (a.images.jpg.large_image_url || a.images.jpg.image_url) : "",
        backdrop: "",
        year: a.year ? String(a.year) : (a.aired && a.aired.from ? a.aired.from.slice(0, 4) : ""),
        tagline: a.title_english && a.title !== a.title_english ? a.title : "",
        overview: a.synopsis || "",
        genres: (a.genres || []).concat(a.themes || []).map(function (x) { return x.name; }),
        facts: [
            ["Studio", (a.studios || []).map(function (x) { return x.name; }).join(", ")],
            ["Format", a.type || ""],
            ["Episodes", a.episodes ? String(a.episodes) : "Ongoing"],
            ["Status", a.status || ""],
            ["Aired", a.aired ? a.aired.string : ""],
            ["MAL score", a.score ? a.score + "/10" : ""]
        ],
        peopleLabel: "Characters",
        people: chars.slice(0, 10).map(function (c) {
            return {
                name: c.character.name,
                role: c.role,
                image: c.character.images && c.character.images.jpg ? c.character.images.jpg.image_url : ""
            };
        }),
        trailer: a.trailer && a.trailer.youtube_id ? a.trailer.youtube_id : "",
        screenshots: [],
        sourceName: "MyAnimeList",
        sourceUrl: a.url,
        similar: recs.slice(0, 8).map(function (r) {
            return {
                type: "anime",
                id: r.entry.mal_id,
                title: r.entry.title,
                image: r.entry.images && r.entry.images.jpg ? r.entry.images.jpg.image_url : "",
                meta: "",
                link: titleLink("anime", r.entry.mal_id),
                source: r.entry.url
            };
        })
    };
}

// The fields we ask AniList for on an anime's title page
const ANILIST_DETAIL_QUERY = `
query ($id: Int, $idMal: Int) {
  Media(id: $id, idMal: $idMal, type: ANIME) {
    id
    idMal
    title { romaji english }
    description(asHtml: false)
    format
    episodes
    status
    seasonYear
    startDate { year month day }
    genres
    averageScore
    coverImage { extraLarge large }
    bannerImage
    trailer { id site }
    siteUrl
    studios(isMain: true) { nodes { name } }
    characters(sort: [ROLE, RELEVANCE], perPage: 10) {
      edges { role node { name { full } image { medium } } }
    }
    recommendations(sort: RATING_DESC, perPage: 8) {
      nodes { mediaRecommendation { id idMal title { romaji english } coverImage { large } episodes averageScore siteUrl } }
    }
  }
}`;

// Gets one anime's info, characters, and similar anime from AniList
async function anilistDetails(variables) {
    const response = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query: ANILIST_DETAIL_QUERY, variables: variables })
    });
    if (!response.ok) throw new Error("AniList request failed with status " + response.status);
    const a = (await response.json()).data.Media;
    const d = a.startDate || {};
    function pad(n) { return String(n).padStart(2, "0"); }
    const started = d.year && d.month && d.day
        ? formatDate(d.year + "-" + pad(d.month) + "-" + pad(d.day))
        : (d.year ? String(d.year) : "");
    return {
        type: "anime",
        id: a.idMal ? a.idMal : "al-" + a.id,
        title: a.title.english || a.title.romaji,
        poster: a.coverImage ? (a.coverImage.extraLarge || a.coverImage.large) : "",
        backdrop: a.bannerImage || "",
        year: a.seasonYear ? String(a.seasonYear) : (d.year ? String(d.year) : ""),
        tagline: a.title.english && a.title.romaji !== a.title.english ? a.title.romaji : "",
        overview: stripTags(a.description),
        genres: a.genres || [],
        facts: [
            ["Studio", ((a.studios && a.studios.nodes) || []).map(function (x) { return x.name; }).join(", ")],
            ["Format", a.format ? a.format.replace(/_/g, " ") : ""],
            ["Episodes", a.episodes ? String(a.episodes) : "Ongoing"],
            ["Status", a.status ? a.status.replace(/_/g, " ").toLowerCase() : ""],
            ["Started", started],
            ["AniList score", a.averageScore ? (a.averageScore / 10).toFixed(1) + "/10" : ""]
        ],
        peopleLabel: "Characters",
        people: ((a.characters && a.characters.edges) || []).map(function (e) {
            return { name: e.node.name.full, role: e.role ? e.role.charAt(0) + e.role.slice(1).toLowerCase() : "",
                     image: e.node.image ? e.node.image.medium : "" };
        }),
        trailer: a.trailer && a.trailer.site === "youtube" ? a.trailer.id : "",
        screenshots: [],
        sourceName: "AniList",
        sourceUrl: a.siteUrl,
        similar: ((a.recommendations && a.recommendations.nodes) || [])
            .filter(function (n) { return n.mediaRecommendation; })
            .map(function (n) { return mapAnilistCard(n.mediaRecommendation); })
    };
}

// Picks the right details function for a movie, game, or anime
function getDetails(type, id) {
    if (type === "movie") return tmdbDetails(id);
    if (type === "game") return rawgDetails(id);
    if (type === "anime") return animeDetails(id);
    return Promise.reject(new Error("Unknown media type"));
}
