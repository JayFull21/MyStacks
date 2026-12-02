// ------------------------------------------------------------
// 1. SETTINGS
// ------------------------------------------------------------

// How many favorites per type to use, and how many picks to show
const SEEDS_PER_TYPE = 5;
const PICKS_PER_TYPE = 12;

// ------------------------------------------------------------
// 2. FINDING YOUR FAVORITES AND SCORING PICKS
// ------------------------------------------------------------

// Scores how much you liked a title (a higher score means a stronger favorite)
function seedWeight(row) {
    let w = 0;
    if (row.liked) w += 2;
    if (row.rating) w += row.rating - 2;          // 5 -> +3, 4 -> +2, 3 -> +1, 1-2 -> negative
    if (row.status === "completed") w += 1;
    if (row.status === "dropped") w -= 2;
    return w;
}

// Picks your top favorites of one type
function pickSeeds(type) {
    return myItems(type)
        .map(function (row) { return { row: row, weight: seedWeight(row) }; })
        .filter(function (s) { return s.weight > 0; })
        .sort(function (a, b) { return b.weight - a.weight; })
        .slice(0, SEEDS_PER_TYPE);
}

// Keeps a running score for each suggested title (skips titles already in your stack)
function makeTally() {
    const found = {};
    return {
        add: function (item, score, becauseTitle) {
            if (!item || item.id == null) return;
            const key = stackKey(item.type, item.id);
            if (stackCache[key]) return;                 // already in your stack
            if (!found[key]) found[key] = { item: item, score: 0, because: [] };
            found[key].score += score;
            if (becauseTitle && found[key].because.indexOf(becauseTitle) === -1) {
                found[key].because.push(becauseTitle);
            }
        },
        top: function (limit) {
            return Object.values(found)
                .sort(function (a, b) { return b.score - a.score; })
                .slice(0, limit)
                .map(function (c) {
                    const item = Object.assign({}, c.item);
                    if (c.because.length === 1) {
                        item.reason = "Because you liked " + c.because[0];
                    } else if (c.because.length > 1) {
                        item.reason = "Because you liked " + c.because[0] + " and " +
                                      (c.because.length - 1) + " more";
                    }
                    return item;
                });
        }
    };
}

// Titles near the top of a website's list are better matches, so they get more points
function positionScore(index, length) {
    return (length - index) / length;
}

// ------------------------------------------------------------
// 3. MOVIE PICKS (TMDB)
// ------------------------------------------------------------

// Asks TMDB for movies similar to each of your favorite movies
async function recommendMovies(seeds) {
    const tally = makeTally();
    const lists = await Promise.all(seeds.map(function (s) {
        return getJSON("https://api.themoviedb.org/3/movie/" + encodeURIComponent(s.row.external_id) +
                       "/recommendations?api_key=" + TMDB_KEY)
            .then(function (data) { return mapTmdb((data.results || []).slice(0, 15)); })
            .catch(function () { return []; });
    }));
    lists.forEach(function (items, i) {
        items.forEach(function (item, pos) {
            tally.add(item, seeds[i].weight * positionScore(pos, items.length), seeds[i].row.title);
        });
    });
    return tally.top(PICKS_PER_TYPE);
}

// ------------------------------------------------------------
// 4. ANIME PICKS (ANILIST)
// ------------------------------------------------------------

// Builds the AniList request for recommendations on several anime at once
function anilistRecQuery(filterField) {
    return `
query ($ids: [Int]) {
  Page(perPage: 25) {
    media(${filterField}: $ids, type: ANIME) {
      id
      idMal
      recommendations(sort: RATING_DESC, perPage: 12) {
        nodes { mediaRecommendation { id idMal title { romaji english } coverImage { large } episodes averageScore siteUrl } }
      }
    }
  }
}`;
}

// Sends that request to AniList
async function anilistRecs(filterField, ids) {
    if (ids.length === 0) return [];
    const response = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query: anilistRecQuery(filterField), variables: { ids: ids } })
    });
    if (!response.ok) throw new Error("AniList request failed with status " + response.status);
    return (await response.json()).data.Page.media;
}

// Uses AniList's community recommendations for your favorite anime
async function recommendAnime(seeds) {
    const tally = makeTally();
    // Seeds are stored by MyAnimeList ID, or "al-123" for AniList-only titles
    const malIds = [];
    const alIds = [];
    const seedById = {};
    seeds.forEach(function (s) {
        const id = String(s.row.external_id);
        seedById[id] = s;
        if (id.startsWith("al-")) alIds.push(Number(id.slice(3)));
        else malIds.push(Number(id));
    });

    const groups = await Promise.all([
        anilistRecs("idMal_in", malIds),
        anilistRecs("id_in", alIds)
    ]);
    groups[0].concat(groups[1]).forEach(function (media) {
        const seed = seedById[String(media.idMal)] || seedById["al-" + media.id];
        if (!seed) return;
        const nodes = (media.recommendations && media.recommendations.nodes) || [];
        const items = nodes
            .filter(function (n) { return n.mediaRecommendation; })
            .map(function (n) { return mapAnilistCard(n.mediaRecommendation); });
        items.forEach(function (item, pos) {
            tally.add(item, seed.weight * positionScore(pos, items.length), seed.row.title);
        });
    });
    return tally.top(PICKS_PER_TYPE);
}

// ------------------------------------------------------------
// 5. GAME PICKS (RAWG)
// ------------------------------------------------------------

// Finds other games in the same series, plus popular games in your top genres
async function recommendGames(seeds) {
    const tally = makeTally();
    const genreScores = {};
    const genreNames = {};

    // For each seed: its genres, plus other games in the same series
    await Promise.all(seeds.map(async function (s) {
        const base = "https://api.rawg.io/api/games/" + encodeURIComponent(s.row.external_id);
        try {
            const game = await getJSON(base + "?key=" + RAWG_KEY);
            (game.genres || []).forEach(function (g) {
                genreScores[g.slug] = (genreScores[g.slug] || 0) + s.weight;
                genreNames[g.slug] = g.name;
            });
        } catch (err) {
            console.warn("Couldn't load genres for", s.row.title, err.message);
        }
        try {
            const series = await getJSON(base + "/game-series?key=" + RAWG_KEY + "&page_size=10");
            const items = mapRawg(series.results || []);
            items.forEach(function (item, pos) {
                // Same series is a strong match
                tally.add(item, 1.5 * s.weight * positionScore(pos, items.length), s.row.title);
            });
        } catch (err) {
            console.warn("Couldn't load series for", s.row.title, err.message);
        }
    }));

    // Popular games in your top 3 genres
    const topGenres = Object.keys(genreScores)
        .sort(function (a, b) { return genreScores[b] - genreScores[a]; })
        .slice(0, 3);
    if (topGenres.length) {
        try {
            const data = await getJSON("https://api.rawg.io/api/games?key=" + RAWG_KEY +
                                       "&genres=" + topGenres.join(",") +
                                       "&ordering=-added&page_size=30");
            const items = mapRawg(data.results || []);
            const label = topGenres.map(function (g) { return genreNames[g]; }).join(" / ");
            items.forEach(function (item, pos) {
                const key = stackKey(item.type, item.id);
                tally.add(item, 2 * positionScore(pos, items.length), null);
                // Genre-only picks get a genre reason instead of a title
                if (!stackCache[key]) item.reason = "Popular in " + label;
            });
        } catch (err) {
            console.warn("Couldn't load genre picks:", err.message);
        }
    }
    return tally.top(PICKS_PER_TYPE).map(function (item) {
        if (!item.reason) item.reason = "Popular in genres you play";
        return item;
    });
}

// ------------------------------------------------------------
// 6. BUILDING THE PAGE
// ------------------------------------------------------------

// The three sections on the page and the functions that fill them
const REC_SECTIONS = [
    { type: "movie", label: "Movies", noun: "movies", file: "movies.html",
      recommend: recommendMovies, trending: tmdbTrending },
    { type: "game", label: "Games", noun: "games", file: "games.html",
      recommend: recommendGames, trending: rawgTrending },
    { type: "anime", label: "Anime", noun: "anime", file: "anime.html",
      recommend: recommendAnime, trending: jikanTop }
];

// Adds the small note under a section heading
function recNote(container, html) {
    const p = document.createElement("p");
    p.className = "text-body-secondary mb-3";
    p.innerHTML = html;
    container.appendChild(p);
}

// Fills one section with picks (or trending titles if you haven't liked anything yet)
async function fillSection(section, wrap) {
    const note = wrap.querySelector(".rec-notes");
    const grid = wrap.querySelector(".media-grid");
    const seeds = stackUser ? pickSeeds(section.type) : [];

    if (seeds.length === 0) {
        recNote(note, stackUser
            ? 'Like or rate a few <a href="' + section.file + '">' + section.noun + '</a> to get personal picks. Trending for now:'
            : '<a href="login.html">Log in</a> and like a few ' + section.noun + ' to get personal picks. Trending for now:');
        loadInto(grid, section.trending, 8);
        return;
    }

    const names = seeds.slice(0, 3).map(function (s) { return s.row.title; });
    recNote(note, "");
    note.lastChild.textContent = "Based on " + names.join(", ") +
        (seeds.length > 3 ? " and " + (seeds.length - 3) + " more" : "");

    showMessage(grid, "Finding " + section.noun + " for you...");
    try {
        const picks = await section.recommend(seeds);
        if (picks.length === 0) {
            showMessage(grid, "No new picks right now. Try liking a few more " + section.noun + ".");
            return;
        }
        renderCards(grid, picks);
    } catch (err) {
        showMessage(grid, "Couldn't load recommendations: " + err.message);
    }
}

// Starts the page: writes the intro, then builds each section
async function loadRecommendations() {
    const root = document.getElementById("rec-sections");
    const intro = document.getElementById("rec-intro");
    await loadMyStack();

    if (!stackUser) {
        intro.innerHTML = '<a href="login.html">Log in</a> to get recommendations based on what you like and rate.';
    } else {
        const seedCount = REC_SECTIONS.reduce(function (n, s) { return n + pickSeeds(s.type).length; }, 0);
        intro.textContent = seedCount
            ? "Picked for you from " + seedCount + (seedCount === 1 ? " title" : " titles") +
              " you liked, rated, or finished. Like and rate more to sharpen them."
            : "Like, rate, or finish a few titles and your picks will show up here.";
    }

    // Show the type you use most first
    const sections = REC_SECTIONS.slice().sort(function (a, b) {
        return myItems(b.type).length - myItems(a.type).length;
    });

    sections.forEach(function (section) {
        const wrap = document.createElement("section");
        wrap.className = "rec-section";
        const h2 = document.createElement("h2");
        h2.className = "section-title mb-1";
        h2.textContent = section.label + " For You";
        wrap.appendChild(h2);
        const notes = document.createElement("div");
        notes.className = "rec-notes";
        wrap.appendChild(notes);
        const grid = document.createElement("div");
        grid.className = GRID_CLASS;
        wrap.appendChild(grid);
        root.appendChild(wrap);
        fillSection(section, wrap);
    });
}

loadRecommendations();
