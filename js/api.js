/* MyStacks API helper
   Same idea as the IT202 API integration: call an endpoint with a key,
   get JSON back, and map the fields we need onto the page.
    */

// ---------- 1. Your API keys ----------

const TMDB_KEY = "e2e0666a77307b9432bbf444cb60e3c2";
const RAWG_KEY = "bebc41a2da174963a9d586221633d74b";

const TMDB_IMG = "https://image.tmdb.org/t/p/w342";

// (like get() in IT202's api_helper) 
async function getJSON(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("Request failed with status " + response.status);
    }
    return response.json();
}

function keyMissing(key) {
    return !key || key.startsWith("YOUR_");
}

// ---------- 3. Movies (TMDB) ----------
function mapTmdb(results) {
    return results.map(function (m) {
        return {
            type: "movie",
            id: m.id,
            title: m.title,
            image: m.poster_path ? TMDB_IMG + m.poster_path : "",
            meta: (m.release_date ? m.release_date.slice(0, 4) : "N/A") +
                  " | Rating " + (m.vote_average ? m.vote_average.toFixed(1) : "-") + "/10",
            link: "https://www.themoviedb.org/movie/" + m.id
        };
    });
}

async function tmdbTrending() {
    if (keyMissing(TMDB_KEY)) throw new Error("Add your TMDB key in js/api.js");
    const data = await getJSON("https://api.themoviedb.org/3/trending/movie/week?api_key=" + TMDB_KEY);
    return mapTmdb(data.results);
}

async function tmdbSearch(query) {
    if (keyMissing(TMDB_KEY)) throw new Error("Add your TMDB key in js/api.js");
    const data = await getJSON("https://api.themoviedb.org/3/search/movie?api_key=" + TMDB_KEY +
                               "&query=" + encodeURIComponent(query));
    return mapTmdb(data.results);
}

// ---------- 4. Games (RAWG) ----------
function mapRawg(results) {
    return results.map(function (g) {
        return {
            type: "game",
            id: g.id,
            title: g.name,
            image: g.background_image || "",
            meta: (g.released ? g.released.slice(0, 4) : "N/A") +
                  " | Rating " + (g.rating ? g.rating.toFixed(1) : "-") + "/5",
            link: "https://rawg.io/games/" + g.slug
        };
    });
}

async function rawgTrending() {
    if (keyMissing(RAWG_KEY)) throw new Error("Add your RAWG key in js/api.js");
    const data = await getJSON("https://api.rawg.io/api/games?key=" + RAWG_KEY +
                               "&ordering=-added&page_size=12");
    return mapRawg(data.results);
}

async function rawgSearch(query) {
    if (keyMissing(RAWG_KEY)) throw new Error("Add your RAWG key in js/api.js");
    const data = await getJSON("https://api.rawg.io/api/games?key=" + RAWG_KEY +
                               "&page_size=12&search=" + encodeURIComponent(query));
    return mapRawg(data.results);
}

// ---------- 5. Anime  ----------
function mapJikan(results) {
    return results.map(function (a) {
        return {
            type: "anime",
            id: a.mal_id,
            title: a.title_english || a.title,
            image: a.images && a.images.jpg ? a.images.jpg.image_url : "",
            meta: (a.episodes ? a.episodes + " eps" : "Ongoing") +
                  " | Score " + (a.score ? a.score : "-") + "/10",
            link: a.url
        };
    });
}

// Gives up on a request after a few seconds so the fallback can kick in quickly.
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

// ---------- 5b. Anime backup (AniList, no key) ----------
// Used automatically if Jikan is down or blocked.
// AniList uses GraphQL: one POST request with a query describing the fields we want.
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

async function anilistRequest(variables) {
    const response = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query: ANILIST_QUERY, variables: variables })
    });
    if (!response.ok) throw new Error("AniList request failed with status " + response.status);
    const json = await response.json();
    return json.data.Page.media.map(function (a) {
        return {
            type: "anime",
            // Use the MyAnimeList ID when AniList has one, so it matches Jikan's IDs
            id: a.idMal ? a.idMal : "al-" + a.id,
            title: a.title.english || a.title.romaji,
            image: a.coverImage ? a.coverImage.large : "",
            meta: (a.episodes ? a.episodes + " eps" : "Ongoing") +
                  " | Score " + (a.averageScore ? (a.averageScore / 10).toFixed(1) : "-") + "/10",
            link: a.siteUrl
        };
    });
}

// Try Jikan first; if it fails, use AniList instead.
async function jikanTop() {
    try {
        const data = await getJSONWithTimeout("https://api.jikan.moe/v4/top/anime?filter=airing&limit=12", 5000);
        return mapJikan(data.data);
    } catch (err) {
        console.warn("Jikan unavailable, using AniList:", err.message);
        return anilistRequest({ status: "RELEASING", sort: ["POPULARITY_DESC"] });
    }
}

async function jikanSearch(query) {
    try {
        const data = await getJSONWithTimeout("https://api.jikan.moe/v4/anime?sfw=true&limit=12&q=" +
                                              encodeURIComponent(query), 5000);
        return mapJikan(data.data);
    } catch (err) {
        console.warn("Jikan unavailable, using AniList:", err.message);
        return anilistRequest({ search: query, sort: ["SEARCH_MATCH"] });
    }
}

// ---------- 6. Drawing the cards ----------
// Uses textContent instead of innerHTML for API text, so nothing from the API runs as code.
// The card is a <div>: the cover, title, and info link out to the source site,
// and the like / rating / status controls (js/stacks.js) sit underneath.
function renderCards(container, items) {
    container.innerHTML = "";
    if (items.length === 0) {
        container.innerHTML = '<p class="center muted">No results found.</p>';
        return;
    }
    items.forEach(function (item) {
        const card = document.createElement("div");
        card.className = "card media-card";

        const link = document.createElement("a");
        link.className = "media-link";
        link.href = item.link;
        link.target = "_blank";
        link.rel = "noopener";

        if (item.image) {
            const img = document.createElement("img");
            img.src = item.image;
            img.alt = item.title + " cover";
            img.loading = "lazy";
            link.appendChild(img);
        }

        const title = document.createElement("h2");
        title.textContent = item.title;
        link.appendChild(title);

        const meta = document.createElement("p");
        meta.className = "muted";
        meta.textContent = item.meta;
        link.appendChild(meta);

        card.appendChild(link);

        // Like / rate / status buttons, only on pages that load js/stacks.js
        if (typeof addStackControls === "function" && item.type && item.id != null) {
            addStackControls(card, item);
        }

        container.appendChild(card);
    });
}

function showMessage(container, text) {
    container.innerHTML = "";
    const p = document.createElement("p");
    p.className = "center muted";
    p.textContent = text;
    container.appendChild(p);
}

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

// ---------- 7. Page setup for Movies / Games / Anime ----------
// Shows trending titles on load, then swaps to search results when you search.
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

