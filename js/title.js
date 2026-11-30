/* js/title.js - the page for a single movie, game, or anime (title.html?type=movie&id=550)
   Shows the info from the API plus your like / rating / status, like a Letterboxd film page.
   Needs: Supabase library -> js/auth.js -> js/api.js -> js/stacks.js -> js/title.js
*/

const PAGE_NAMES = { movie: "Movies", game: "Games", anime: "Anime" };
const PAGE_FILES = { movie: "movies.html", game: "games.html", anime: "anime.html" };
const CREDITS = {
    movie: 'Movie data and images from <a href="https://www.themoviedb.org/" target="_blank" rel="noopener">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.',
    game: 'Game data and images from <a href="https://rawg.io/" target="_blank" rel="noopener">RAWG</a>.',
    anime: 'Anime data from <a href="https://jikan.moe/" target="_blank" rel="noopener">Jikan</a> (MyAnimeList) and <a href="https://anilist.co/" target="_blank" rel="noopener">AniList</a>.'
};

// Small helper: make an element with a class and optional text
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

function sectionTitle(text) {
    return el("h2", "section-title", text);
}

async function showCommunity(box, type, id) {
    const stats = await getTitleStats(type, id);
    box.innerHTML = "";
    if (!stats) {
        box.style.display = "none";
        return;
    }
    box.style.display = "";
    if (stats.members === 0) {
        box.appendChild(el("span", "", "No one on MyStacks has added this yet. Be the first!"));
        return;
    }
    const parts = [
        stats.members + (stats.members === 1 ? " member" : " members"),
        "♥ " + stats.likes + (stats.likes === 1 ? " like" : " likes"),
        stats.ratings
            ? "★ " + Number(stats.avg_rating).toFixed(1) + " avg (" + stats.ratings +
              (stats.ratings === 1 ? " rating)" : " ratings)")
            : "No ratings yet"
    ];
    parts.forEach(function (text) {
        box.appendChild(el("span", "community-stat", text));
    });
}

function renderTitle(root, d) {
    root.innerHTML = "";
    document.title = d.title + " | MyStacks";

    const back = el("a", "back-link", "← Back to " + PAGE_NAMES[d.type]);
    back.href = PAGE_FILES[d.type];
    root.appendChild(back);

    // Big banner image at the top, if the API has one
    if (d.backdrop) {
        const hero = el("div", "title-hero");
        hero.style.backgroundImage = 'url("' + encodeURI(d.backdrop) + '")';
        root.appendChild(hero);
    }

    const layout = el("div", "title-layout" + (d.backdrop ? " has-hero" : ""));

    const posterCol = el("div", "title-poster");
    if (d.poster) {
        const img = el("img");
        img.src = d.poster;
        img.alt = d.title + " cover";
        posterCol.appendChild(img);
    }
    layout.appendChild(posterCol);

    const info = el("div", "title-info");
    const h1 = el("h1", "title-name", d.title + " ");
    if (d.year) h1.appendChild(el("span", "title-year", d.year));
    info.appendChild(h1);
    if (d.tagline) info.appendChild(el("p", "title-tagline", d.tagline));

    if (d.genres.length) {
        const chips = el("div", "genre-chips");
        d.genres.forEach(function (g) { chips.appendChild(el("span", "chip", g)); });
        info.appendChild(chips);
    }

    // Your like / rating / status
    const actions = el("div", "title-actions");
    actions.appendChild(el("p", "title-actions-label", "Your stack"));
    addStackControls(actions, { type: d.type, id: d.id, title: d.title, image: d.poster });
    if (!stackUser) {
        const hint = el("p", "muted small");
        hint.innerHTML = '<a href="login.html">Log in</a> to like, rate, and track this.';
        actions.appendChild(hint);
    }
    info.appendChild(actions);

    // What everyone on MyStacks thinks
    const community = el("div", "community");
    info.appendChild(community);
    showCommunity(community, d.type, d.id);
    stackViews.push(function () { showCommunity(community, d.type, d.id); });

    if (d.overview) {
        const overview = el("div", "title-overview");
        d.overview.split(/\n+/).forEach(function (para) {
            if (para.trim()) overview.appendChild(el("p", "", para.trim()));
        });
        info.appendChild(overview);
    }

    const facts = d.facts.filter(function (f) { return f[1]; });
    if (facts.length) {
        const dl = el("dl", "title-facts");
        facts.forEach(function (f) {
            dl.appendChild(el("dt", "", f[0]));
            dl.appendChild(el("dd", "", f[1]));
        });
        info.appendChild(dl);
    }

    const source = el("a", "source-link", "View on " + d.sourceName + " ↗");
    source.href = d.sourceUrl;
    source.target = "_blank";
    source.rel = "noopener";
    info.appendChild(source);

    layout.appendChild(info);
    root.appendChild(layout);

    // Trailer (YouTube, privacy-friendly embed)
    if (d.trailer) {
        root.appendChild(sectionTitle("Trailer"));
        const wrap = el("div", "trailer");
        const frame = el("iframe");
        frame.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(d.trailer);
        frame.title = d.title + " trailer";
        frame.allow = "accelerometer; encrypted-media; gyroscope; picture-in-picture";
        frame.allowFullscreen = true;
        frame.loading = "lazy";
        wrap.appendChild(frame);
        root.appendChild(wrap);
    }

    // Cast / characters
    if (d.people.length) {
        root.appendChild(sectionTitle(d.peopleLabel));
        const grid = el("div", "people-grid");
        d.people.forEach(function (p) {
            const person = el("div", "person");
            if (p.image) {
                const img = el("img");
                img.src = p.image;
                img.alt = p.name;
                img.loading = "lazy";
                person.appendChild(img);
            } else {
                person.appendChild(el("div", "person-blank", p.name.charAt(0)));
            }
            person.appendChild(el("strong", "", p.name));
            if (p.role) person.appendChild(el("span", "muted", p.role));
            grid.appendChild(person);
        });
        root.appendChild(grid);
    }

    // Game screenshots
    if (d.screenshots.length) {
        root.appendChild(sectionTitle("Screenshots"));
        const shots = el("div", "screenshots");
        d.screenshots.forEach(function (src) {
            const img = el("img");
            img.src = src;
            img.alt = d.title + " screenshot";
            img.loading = "lazy";
            shots.appendChild(img);
        });
        root.appendChild(shots);
    }

    // More like this (each card has its own like / rate / status)
    if (d.similar.length) {
        root.appendChild(sectionTitle("More Like This"));
        const grid = el("div", "card-grid media-grid");
        root.appendChild(grid);
        renderCards(grid, d.similar);
    }

    const credit = el("p", "credit");
    credit.innerHTML = CREDITS[d.type];
    root.appendChild(credit);
}

async function loadTitlePage() {
    const root = document.getElementById("title-page");
    const params = new URLSearchParams(window.location.search);
    const type = params.get("type");
    const id = params.get("id");

    if (!PAGE_NAMES[type] || !id) {
        root.innerHTML = '<p class="center muted">That title wasn\'t found. Try <a href="movies.html">Movies</a>, <a href="games.html">Games</a>, or <a href="anime.html">Anime</a>.</p>';
        return;
    }

    root.innerHTML = '<p class="center muted">Loading...</p>';
    try {
        await loadMyStack();
        const details = await getDetails(type, id);
        renderTitle(root, details);
    } catch (err) {
        root.innerHTML = "";
        const p = el("p", "center muted", "Couldn't load this title: " + err.message);
        root.appendChild(p);
        const back = el("a", "back-link", "← Back to " + PAGE_NAMES[type]);
        back.href = PAGE_FILES[type];
        root.appendChild(back);
    }
}

loadTitlePage();
