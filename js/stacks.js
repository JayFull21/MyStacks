
// ------------------------------------------------------------
// 1. LABELS AND SETTINGS
// ------------------------------------------------------------

// Status names in the dropdown, worded for each media type
const STATUS_LABELS = {
    movie: { planned: "Want to Watch", in_progress: "Watching", completed: "Watched", dropped: "Dropped" },
    game:  { planned: "Backlog",       in_progress: "Playing",  completed: "Beaten",  dropped: "Dropped" },
    anime: { planned: "Plan to Watch", in_progress: "Watching", completed: "Completed", dropped: "Dropped" }
};

// Status names for places where movies, games, and anime are mixed
const GENERIC_STATUS = { planned: "Planned", in_progress: "In Progress", completed: "Completed", dropped: "Dropped" };

// Bootstrap badge color for each status
const STATUS_BADGE = { planned: "bg-secondary", in_progress: "bg-warning", completed: "bg-success", dropped: "bg-danger" };

// Singular name for each media type
const TYPE_NAMES = { movie: "Movie", game: "Game", anime: "Anime" };

// Information kept while the page is open
let stackUser = null;      // logged-in user, or null
let stackCache = {};       // "movie:123" -> saved row
let stackLoading = null;   // the first load (so it only runs once)
const stackViews = [];     // functions that redraw tables/grids after a change

// ------------------------------------------------------------
// 2. LOADING AND SAVING YOUR STACK
// ------------------------------------------------------------

// Makes a unique key for a title, like "movie:550"
function stackKey(type, id) {
    return type + ":" + String(id);
}

// Link to a title's page (a copy of titleLink, because the Profile page doesn't load api.js)
function stackTitleLink(type, id) {
    return "title.html?type=" + type + "&id=" + encodeURIComponent(id);
}

// Gets the community totals for a title: members, likes, and average rating.
// Needs sql/004_title_stats.sql. Returns null if they aren't available.
async function getTitleStats(type, id) {
    const { data, error } = await sb.rpc("title_stats", { p_type: type, p_id: String(id) });
    if (error) {
        console.warn("Couldn't load community stats:", error.message);
        return null;
    }
    return data && data.length ? data[0] : null;
}

// Loads everything the logged-in user has saved (only once per page)
function loadMyStack() {
    if (!stackLoading) {
        stackLoading = (async function () {
            stackUser = await getCurrentUser();
            if (!stackUser) return;
            const { data, error } = await sb
                .from("user_items")
                .select("*")
                .order("created_at", { ascending: false });
            if (error) {
                console.warn("Couldn't load your stack:", error.message);
                return;
            }
            stackCache = {};
            data.forEach(function (row) {
                stackCache[stackKey(row.media_type, row.external_id)] = row;
            });
        })();
    }
    return stackLoading;
}

// Returns the user's saved titles, newest first (optionally only movies, games, or anime)
function myItems(type) {
    return Object.values(stackCache)
        .filter(function (row) { return !type || row.media_type === type; })
        .sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
}

// Redraws every table and grid on the page after a change
function refreshStackViews() {
    stackViews.forEach(function (redraw) { redraw(); });
}

// Saves a like, rating, or status change.
// If everything is cleared (no like, no rating, no status), the title is removed from the stack.
async function saveStackItem(item, changes) {
    if (!stackUser) {
        window.location.href = "login.html";
        return null;
    }
    const key = stackKey(item.type, item.id);
    const current = stackCache[key] || { liked: false, rating: null, status: null };
    const next = {
        liked: current.liked,
        rating: current.rating,
        status: current.status
    };
    Object.assign(next, changes);

    // Nothing left set -> remove it from the stack
    if (!next.liked && !next.rating && !next.status) {
        if (stackCache[key]) {
            const { error } = await sb
                .from("user_items")
                .delete()
                .eq("user_id", stackUser.id)
                .eq("media_type", item.type)
                .eq("external_id", String(item.id));
            if (error) throw new Error(error.message);
            delete stackCache[key];
        }
        refreshStackViews();
        return null;
    }

    const row = {
        user_id: stackUser.id,
        media_type: item.type,
        external_id: String(item.id),
        title: item.title,
        image_url: item.image || null,
        liked: next.liked,
        rating: next.rating,
        status: next.status
    };
    const { data, error } = await sb
        .from("user_items")
        .upsert(row, { onConflict: "user_id,media_type,external_id" })
        .select()
        .single();
    if (error) throw new Error(error.message);
    stackCache[key] = data;
    refreshStackViews();
    return data;
}

// ------------------------------------------------------------
// 3. LIKE BUTTON, STARS, AND STATUS ON EACH CARD
// ------------------------------------------------------------

// Adds the Like button, 5 stars, and status dropdown to a card.
// item = { type, id, title, image }
function addStackControls(card, item) {
    const key = stackKey(item.type, item.id);
    const box = document.createElement("div");
    box.className = "stack-controls";

    const top = document.createElement("div");
    top.className = "stack-row";

    const like = document.createElement("button");
    like.type = "button";
    like.className = "btn like-btn";
    top.appendChild(like);

    const stars = document.createElement("span");
    stars.className = "stars";
    const starButtons = [];
    for (let i = 1; i <= 5; i++) {
        const star = document.createElement("button");
        star.type = "button";
        star.textContent = "★";
        star.setAttribute("aria-label", "Rate " + i + " out of 5");
        star.dataset.value = i;
        stars.appendChild(star);
        starButtons.push(star);
    }
    top.appendChild(stars);
    box.appendChild(top);

    const select = document.createElement("select");
    select.className = "form-select form-select-sm status-select";
    select.setAttribute("aria-label", "Status");
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "+ Add to stack";
    select.appendChild(blank);
    Object.entries(STATUS_LABELS[item.type]).forEach(function (pair) {
        const opt = document.createElement("option");
        opt.value = pair[0];
        opt.textContent = pair[1];
        select.appendChild(opt);
    });
    box.appendChild(select);

    const error = document.createElement("p");
    error.className = "stack-error";
    box.appendChild(error);

    function paint() {
        const row = stackCache[key];
        const liked = row ? row.liked : false;
        const rating = row ? row.rating : null;
        like.textContent = liked ? "♥ Liked" : "♡ Like";
        like.classList.toggle("on", liked);
        like.setAttribute("aria-pressed", liked ? "true" : "false");
        starButtons.forEach(function (s) {
            s.classList.toggle("on", rating !== null && Number(s.dataset.value) <= rating);
        });
        select.value = row && row.status ? row.status : "";
    }

    async function change(changes) {
        error.textContent = "";
        box.classList.add("saving");
        try {
            await saveStackItem(item, changes);
        } catch (err) {
            error.textContent = "Couldn't save: " + err.message;
        } finally {
            box.classList.remove("saving");
            paint();
        }
    }

    like.addEventListener("click", function () {
        const row = stackCache[key];
        change({ liked: !(row && row.liked) });
    });
    starButtons.forEach(function (star) {
        star.addEventListener("click", function () {
            const row = stackCache[key];
            const value = Number(star.dataset.value);
            // Clicking your current rating again clears it
            change({ rating: row && row.rating === value ? null : value });
        });
    });
    select.addEventListener("change", function () {
        change({ status: select.value || null });
    });

    paint();
    card.appendChild(box);
}

// ------------------------------------------------------------
// 4. THE "MY MOVIES / GAMES / ANIME" TABLE
// ------------------------------------------------------------

// Turns a rating like 4 into "★★★★☆"
function starText(rating) {
    if (!rating) return "-";
    return "★".repeat(rating) + "☆".repeat(5 - rating);
}

// Draws the "My Movies" (or Games / Anime) table and keeps it up to date
function renderStackTable(container, countEl, type) {
    function draw() {
        container.innerHTML = "";
        if (!stackUser) {
            if (countEl) countEl.textContent = "0";
            const p = document.createElement("p");
            p.className = "text-center text-body-secondary py-3 mb-0";
            p.innerHTML = '<a href="login.html">Log in</a> to start building your stack.';
            container.appendChild(p);
            return;
        }
        const items = myItems(type);
        if (countEl) countEl.textContent = items.length;
        if (items.length === 0) {
            const p = document.createElement("p");
            p.className = "text-center text-body-secondary py-3 mb-0";
            p.textContent = "Your stack is empty. Like, rate, or set a status on something below.";
            container.appendChild(p);
            return;
        }

        const table = document.createElement("table");
        table.className = "table table-hover align-middle mb-0";
        table.innerHTML = "<thead><tr><th>Title</th><th>Status</th><th>My Rating</th>" +
                          "<th>Liked</th><th>Date Added</th></tr></thead>";
        const body = document.createElement("tbody");
        items.forEach(function (row) {
            const tr = document.createElement("tr");

            const title = document.createElement("td");
            const link = document.createElement("a");
            link.href = stackTitleLink(row.media_type, row.external_id);
            const strong = document.createElement("strong");
            strong.textContent = row.title;
            link.appendChild(strong);
            title.appendChild(link);
            tr.appendChild(title);

            const status = document.createElement("td");
            if (row.status) {
                const badge = document.createElement("span");
                badge.className = "badge rounded-pill " + STATUS_BADGE[row.status] +
                                  (row.status === "in_progress" ? " text-dark" : "");
                badge.textContent = STATUS_LABELS[row.media_type][row.status];
                status.appendChild(badge);
            } else {
                status.textContent = "-";
            }
            tr.appendChild(status);

            const rating = document.createElement("td");
            rating.className = "star-text";
            rating.textContent = starText(row.rating);
            tr.appendChild(rating);

            const liked = document.createElement("td");
            liked.className = "liked-cell";
            liked.textContent = row.liked ? "♥" : "";
            tr.appendChild(liked);

            const added = document.createElement("td");
            added.textContent = row.created_at.slice(0, 10);
            tr.appendChild(added);

            body.appendChild(tr);
        });
        table.appendChild(body);
        container.appendChild(table);
    }

    stackViews.push(draw);
    container.innerHTML = '<p class="text-center text-body-secondary py-3 mb-0">Loading your stack...</p>';
    loadMyStack().then(draw);
}

// ------------------------------------------------------------
// 5. PROFILE PAGE: "MY STACKS" GRID AND FILTERS
// ------------------------------------------------------------

// Draws the Profile page's stats, filter buttons, and grid of saved titles
function renderProfileStacks(options) {
    const grid = options.grid;
    const stats = options.stats;
    const typeButtons = options.typeButtons;     // buttons with data-type ("" = all)
    const filterSelect = options.filterSelect;   // "", "liked", or a status
    let currentType = "";

    function draw() {
        const all = myItems();
        const rated = all.filter(function (r) { return r.rating; });
        const avg = rated.length
            ? (rated.reduce(function (sum, r) { return sum + r.rating; }, 0) / rated.length).toFixed(1)
            : "-";
        stats.innerHTML = "";
        [
            ["Total", all.length],
            ["Liked", all.filter(function (r) { return r.liked; }).length],
            ["Completed", all.filter(function (r) { return r.status === "completed"; }).length],
            ["Avg Rating", avg === "-" ? "-" : avg + " ★"]
        ].forEach(function (pair) {
            const col = document.createElement("div");
            col.className = "col-6 col-md-3";
            const box = document.createElement("div");
            box.className = "card stat-card text-center h-100";
            const body = document.createElement("div");
            body.className = "card-body py-3";
            const num = document.createElement("div");
            num.className = "stat-number";
            num.textContent = pair[1];
            const label = document.createElement("div");
            label.className = "stat-label";
            label.textContent = pair[0];
            body.appendChild(num);
            body.appendChild(label);
            box.appendChild(body);
            col.appendChild(box);
            stats.appendChild(col);
        });

        const filter = filterSelect.value;
        const items = myItems(currentType).filter(function (r) {
            if (filter === "liked") return r.liked;
            if (filter) return r.status === filter;
            return true;
        });

        grid.innerHTML = "";
        if (items.length === 0) {
            const p = document.createElement("p");
            p.className = "col-12 w-100 text-center text-body-secondary py-4 mb-0";
            p.innerHTML = all.length === 0
                ? 'Nothing here yet. Browse <a href="movies.html">Movies</a>, <a href="games.html">Games</a>, or <a href="anime.html">Anime</a> to start your stack.'
                : "Nothing matches this filter.";
            grid.appendChild(p);
            return;
        }

        items.forEach(function (row) {
            const col = document.createElement("div");
            col.className = "col";
            const card = document.createElement("div");
            card.className = "card media-card";

            const link = document.createElement("a");
            link.className = "media-link";
            link.href = stackTitleLink(row.media_type, row.external_id);
            if (row.image_url) {
                const img = document.createElement("img");
                img.className = "card-img-top";
                img.src = row.image_url;
                img.alt = row.title + " cover";
                img.loading = "lazy";
                link.appendChild(img);
            }
            const body = document.createElement("div");
            body.className = "card-body";
            const title = document.createElement("h3");
            title.className = "card-title";
            title.textContent = row.title;
            body.appendChild(title);

            const type = document.createElement("p");
            type.className = "card-meta";
            type.textContent = TYPE_NAMES[row.media_type];
            body.appendChild(type);
            link.appendChild(body);
            card.appendChild(link);

            addStackControls(card, {
                type: row.media_type,
                id: row.external_id,
                title: row.title,
                image: row.image_url
            });
            col.appendChild(card);
            grid.appendChild(col);
        });
    }

    typeButtons.forEach(function (btn) {
        btn.addEventListener("click", function () {
            currentType = btn.dataset.type;
            typeButtons.forEach(function (b) { b.classList.toggle("active", b === btn); });
            draw();
        });
    });
    filterSelect.addEventListener("change", draw);

    stackViews.push(draw);
    grid.innerHTML = '<p class="col-12 w-100 text-center text-body-secondary py-4 mb-0">Loading your stacks...</p>';
    loadMyStack().then(draw);
}
