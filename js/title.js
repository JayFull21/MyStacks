
// ------------------------------------------------------------
// 1. SETTINGS
// ------------------------------------------------------------

// Names and pages used for the "Back to ..." link
const PAGE_NAMES = { movie: "Movies", game: "Games", anime: "Anime" };
const PAGE_FILES = { movie: "movies.html", game: "games.html", anime: "anime.html" };

// Credit line that each data source asks us to show
const CREDITS = {
    movie: 'Movie data and images from <a href="https://www.themoviedb.org/" target="_blank" rel="noopener">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.',
    game: 'Game data and images from <a href="https://rawg.io/" target="_blank" rel="noopener">RAWG</a>.',
    anime: 'Anime data from <a href="https://jikan.moe/" target="_blank" rel="noopener">Jikan</a> (MyAnimeList) and <a href="https://anilist.co/" target="_blank" rel="noopener">AniList</a>.'
};

// ------------------------------------------------------------
// 2. SMALL HELPERS
// ------------------------------------------------------------

// Makes an HTML element with a class and (optionally) some text
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

// Makes a section heading like "Cast" or "Trailer"
function sectionTitle(text) {
    return el("h2", "section-title", text);
}

// Shows the community line: how many members, likes, and the average rating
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
        box.appendChild(el("span", "", text));
    });
}

// ------------------------------------------------------------
// 3. BUILDING THE PAGE
// ------------------------------------------------------------

// Builds the whole page from the details (d) that api.js returned
function renderTitle(root, d) {
    root.innerHTML = "";
    document.title = d.title + " | MyStacks";

    const back = el("a", "back-link", "\u2190 Back to " + PAGE_NAMES[d.type]);
    back.href = PAGE_FILES[d.type];
    root.appendChild(back);

    // Big banner image at the top, if the API has one
    if (d.backdrop) {
        const hero = el("div", "title-hero");
        hero.style.backgroundImage = 'url("' + encodeURI(d.backdrop) + '")';
        hero.setAttribute("role", "img");
        hero.setAttribute("aria-label", d.title + " banner");
        root.appendChild(hero);
    }

    // Bootstrap grid: poster on the left, info on the right (stacked on phones)
    const row = el("div", "row g-4 title-body" + (d.backdrop ? " has-hero" : " mt-1"));

    const posterCol = el("div", "col-12 col-md-4 col-lg-3 title-poster");
    if (d.poster) {
        const img = el("img", "img-fluid");
        img.src = d.poster;
        img.alt = d.title + " cover";
        posterCol.appendChild(img);
    }
    row.appendChild(posterCol);

    const info = el("div", "col-12 col-md-8 col-lg-9");
    const h1 = el("h1", "display-6 mb-1", d.title + " ");
    if (d.year) h1.appendChild(el("span", "title-year", d.year));
    info.appendChild(h1);
    if (d.tagline) info.appendChild(el("p", "title-tagline mb-2", d.tagline));

    if (d.genres.length) {
        const chips = el("div", "d-flex flex-wrap gap-2 my-3");
        d.genres.forEach(function (g) {
            chips.appendChild(el("span", "badge rounded-pill text-bg-dark border border-secondary-subtle fw-normal", g));
        });
        info.appendChild(chips);
    }

    const split = el("div", "row g-4");

    // Your like / rating / status in a Bootstrap card
    const left = el("div", "col-12 col-lg-5");
    const actions = el("div", "card title-actions");
    const actionsBody = el("div", "card-body");
    actionsBody.appendChild(el("p", "text-uppercase small text-body-secondary fw-semibold mb-2", "Your stack"));
    addStackControls(actionsBody, { type: d.type, id: d.id, title: d.title, image: d.poster });
    if (!stackUser) {
        const hint = el("p", "small text-body-secondary mt-2 mb-0");
        hint.innerHTML = '<a href="login.html">Log in</a> to like, rate, and track this.';
        actionsBody.appendChild(hint);
    }
    actions.appendChild(actionsBody);
    left.appendChild(actions);

    // What everyone on MyStacks thinks
    const community = el("div", "d-flex flex-wrap gap-3 small text-body-secondary mt-3");
    left.appendChild(community);
    showCommunity(community, d.type, d.id);
    stackViews.push(function () { showCommunity(community, d.type, d.id); });
    split.appendChild(left);

    // Facts table
    const right = el("div", "col-12 col-lg-7");
    const facts = d.facts.filter(function (f) { return f[1]; });
    if (facts.length) {
        const dl = el("dl", "row title-facts mb-2");
        facts.forEach(function (f) {
            dl.appendChild(el("dt", "col-5 col-sm-4", f[0]));
            dl.appendChild(el("dd", "col-7 col-sm-8", f[1]));
        });
        right.appendChild(dl);
    }
    const source = el("a", "btn btn-sm btn-outline-primary", "View on " + d.sourceName + " \u2197");
    source.href = d.sourceUrl;
    source.target = "_blank";
    source.rel = "noopener";
    right.appendChild(source);
    split.appendChild(right);
    info.appendChild(split);

    if (d.overview) {
        const overview = el("div", "title-overview mt-4");
        overview.appendChild(el("h2", "h5", "Overview"));
        d.overview.split(/\n+/).forEach(function (para) {
            if (para.trim()) overview.appendChild(el("p", "", para.trim()));
        });
        info.appendChild(overview);
    }

    row.appendChild(info);
    root.appendChild(row);

    // Trailer (YouTube, privacy-friendly embed), using Bootstrap's ratio helper
    if (d.trailer) {
        root.appendChild(sectionTitle("Trailer"));
        const wrap = el("div", "ratio ratio-16x9 rounded-4 overflow-hidden");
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
        const grid = el("div", "row row-cols-3 row-cols-sm-4 row-cols-md-5 row-cols-lg-6 g-3");
        d.people.forEach(function (p) {
            const col = el("div", "col");
            const person = el("div", "person text-center small");
            if (p.image) {
                const img = el("img", "mb-2");
                img.src = p.image;
                img.alt = p.name;
                img.loading = "lazy";
                person.appendChild(img);
            } else {
                person.appendChild(el("div", "person-blank mb-2", p.name.charAt(0)));
            }
            person.appendChild(el("div", "fw-semibold", p.name));
            if (p.role) person.appendChild(el("div", "text-body-secondary", p.role));
            col.appendChild(person);
            grid.appendChild(col);
        });
        root.appendChild(grid);
    }

    // Game screenshots
    if (d.screenshots.length) {
        root.appendChild(sectionTitle("Screenshots"));
        const shots = el("div", "row row-cols-1 row-cols-sm-2 row-cols-lg-3 g-3 screenshots");
        d.screenshots.forEach(function (src) {
            const col = el("div", "col");
            const img = el("img", "img-fluid");
            img.src = src;
            img.alt = d.title + " screenshot";
            img.loading = "lazy";
            col.appendChild(img);
            shots.appendChild(col);
        });
        root.appendChild(shots);
    }

    // More like this (each card has its own like / rate / status)
    if (d.similar.length) {
        root.appendChild(sectionTitle("More Like This"));
        const grid = el("div", GRID_CLASS);
        root.appendChild(grid);
        renderCards(grid, d.similar);
    }

    const credit = el("p", "credit");
    credit.innerHTML = CREDITS[d.type];
    root.appendChild(credit);
}

// ------------------------------------------------------------
// 4. STARTING THE PAGE
// ------------------------------------------------------------

// Reads the type and id from the link, loads the details, then builds the page
async function loadTitlePage() {
    const root = document.getElementById("title-page");
    const params = new URLSearchParams(window.location.search);
    const type = params.get("type");
    const id = params.get("id");

    if (!PAGE_NAMES[type] || !id) {
        root.innerHTML = '<p class="text-center text-body-secondary py-5">That title wasn\'t found. Try <a href="movies.html">Movies</a>, <a href="games.html">Games</a>, or <a href="anime.html">Anime</a>.</p>';
        return;
    }

    root.innerHTML = '<div class="text-center py-5"><div class="spinner-border text-primary" role="status"><span class="visually-hidden">Loading...</span></div></div>';
    try {
        await loadMyStack();
        const details = await getDetails(type, id);
        renderTitle(root, details);
    } catch (err) {
        root.innerHTML = "";
        const p = el("div", "alert alert-danger", "Couldn't load this title: " + err.message);
        root.appendChild(p);
        const back = el("a", "back-link", "← Back to " + PAGE_NAMES[type]);
        back.href = PAGE_FILES[type];
        root.appendChild(back);
    }
}

loadTitlePage();
