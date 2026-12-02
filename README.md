# MyStacks

MyStacks is an all-in-one media tracker for movies, video games, and anime. Instead of using a different site for each one, MyStacks keeps your "stacks" together in one place so you can see what you've finished, what you're in the middle of, and what you plan to check out next.


## Pages

| Page | What it does |
|------|--------------|
| **Welcome** (`index.html`) | Landing screen with links to Register and Login |
| **Home** (`landing.html`) | Hub page with cards linking to each stack |
| **Profile** (`profile.html`) | Account details and password reset form |
| **Movies** (`movies.html`) | Your movie stack, plus live trending movies and search |
| **Games** (`games.html`) | Your game stack, plus live popular games and search |
| **Anime** (`anime.html`) | Your anime stack, plus live top airing anime and search |
| **Recommendations** (`recommendations.html`) | Personal picks plus live trending titles from all three categories |
| **Login / Register** (`login.html`, `register.html`) | Account forms |

## How it works

Each media page has two parts:

1. **My Stack**: a table of titles you've added, with genre, status (Completed, In Progress, Plan to Watch/Play), your rating, and the date added.
2. **Discover**: live data pulled from free public APIs. Trending titles load automatically, and the search bar lets you look up any title. Clicking a card opens its full page on the source site.

### APIs used

| Category | API | Key needed |
|----------|-----|-----------|
| Movies | [TMDB](https://www.themoviedb.org/) | Yes (free) |
| Games | [RAWG](https://rawg.io/) | Yes (free) |
| Anime | [Jikan](https://jikan.moe/) (MyAnimeList), with [AniList](https://anilist.co/) as a backup | No |

All API calls live in `js/api.js`. Each API's results are converted into the same card format so every page uses the same display code.

### Accounts

The `sql/` folder contains the schema for a `Users` table (email, username, hashed password, active flag, and timestamps). Passwords are stored as hashes, never as plain text. The database file itself is not included in the repo.

## Project structure

```
MyStacks/
├── index.html
├── landing.html
├── profile.html
├── movies.html
├── games.html
├── anime.html
├── recommendations.html
├── login.html
├── register.html
├── css/
│   └── style.css
├── js/
│   └── api.js
└── sql/
    └── (Users table schema)
```


## Credits api used 

- Movie data and images from [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB.
- Game data and images from [RAWG](https://rawg.io/).
- Anime data from [MyAnimeList](https://myanimelist.net/) via the [Jikan API](https://jikan.moe/), and from [AniList](https://anilist.co/).