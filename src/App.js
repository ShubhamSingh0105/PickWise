// src/App.js
import React, { useEffect, useState } from "react";
import rawMovies from "./movies.json";

/*
Pickwise — Full single-file frontend prototype
- Autoplay banner (featured carousel)
- Continue Watching (per-user; only shows when user watched something)
- Trending (popularity + local view bumps + user activity/category focus)
- "You may also like" (personalized recommendations)
- My Pickwise page (personalized recommendations)
- Category recommendations (sidebar, using same logic)
- Category sections (based on dataset's first genre)
- LocalStorage persistence for user, continue list, local popularity bumps
- Per-user profiles based on email (each email has its own history/preferences/searchHistory)
- Onboarding after first login: user picks favourite categories
- No backend required (frontend demo only)
*/

/*
  Build SAMPLE_MOVIES from your dataset (movies.json)

  dataset.csv columns were:
  id, title, genre, original_language, overview,
  popularity, release_date, vote_average, vote_count
*/
const SAMPLE_MOVIES = rawMovies.map((m, index) => {
  const year = m.release_date
    ? Number(String(m.release_date).slice(0, 4))
    : null;

  const genresStr = m.genre || "";
  const firstCategory = genresStr
    ? genresStr.split(",")[0].trim()
    : "General";

  return {
    id: m.id || index + 1,
    title: m.title,
    year: year,
    genres: genresStr,                      // shown under title
    desc: m.overview || "",
    category: firstCategory,                // used for category logic
    posterSeed: String(m.id || index + 1),  // picsum seed
    popularity: Number(m.popularity) || 0,  // base popularity
  };
});

// ---------- localStorage helpers ----------
function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

// Per-user storage keys
const USERS_KEY = "pick_users";           // { [email]: userObj }
const CURRENT_EMAIL_KEY = "pick_current_email";

// helper: per-user "continue watching" key
function getContinueKey() {
  try {
    const email = localStorage.getItem(CURRENT_EMAIL_KEY);
    if (!email) return null;
    return `pick_continue_${email}`;
  } catch {
    return null;
  }
}

// Load current logged-in user from localStorage
function loadCurrentUser() {
  try {
    const currentEmail = localStorage.getItem(CURRENT_EMAIL_KEY);
    if (!currentEmail) return null;
    const users = loadJSON(USERS_KEY, {});
    const u = users[currentEmail] || null;
    if (!u) return null;
    // make sure new fields exist
    return {
      saved: [],
      likes: {},
      ratings: {},
      history: [],
      preferredCategories: [],
      searchHistory: [],
      ...u,
    };
  } catch {
    return null;
  }
}

// Save a user and mark as current
function saveUserToStore(user) {
  if (!user || !user.email) return;
  const users = loadJSON(USERS_KEY, {});
  users[user.email] = user;
  saveJSON(USERS_KEY, users);
  try {
    localStorage.setItem(CURRENT_EMAIL_KEY, user.email);
  } catch {}
}

// Continue-watching: store list of {id, ts}, per user
function recordView(movie) {
  try {
    const key = getContinueKey();
    if (!key) return; // not logged in → skip per-user continue list

    const arr = loadJSON(key, []);
    const filtered = arr.filter(x => x.id !== movie.id);
    filtered.unshift({ id: movie.id, ts: Date.now() });
    saveJSON(key, filtered.slice(0, 10));

    // bump local popularity (demo, global)
    const bumps = loadJSON("pick_bumps", {});
    bumps[movie.id] = (bumps[movie.id] || 0) + 1;
    saveJSON("pick_bumps", bumps);
    // notify other listeners
    window.dispatchEvent(new Event("storage"));
  } catch (e) { console.error(e); }
}
function getContinueList() {
  const key = getContinueKey();
  if (!key) return [];
  const arr = loadJSON(key, []);
  // map to movies
  return arr.map(e => SAMPLE_MOVIES.find(m => m.id === e.id)).filter(Boolean);
}

// ---------- Recommendation logic (simple, explainable) ----------
/*
For existing users (some activity):
Score = basePopularity * 0.8
      + categoryScore * 2
      + likedBoost
      + ratingBoost
      + searchBoost
      + unseenBoost

categoryScore comes from:
  - likes per category
  - high ratings per category
  - views per category
  - preferredCategories (from onboarding)
  - focusCategory (last interacted category)
  - categories matching searches (searchHistory + last search query)

For new users (no likes/ratings/history yet):
  - Only use preferredCategories (+ optional current search)
  - Pick popular movies inside those categories
*/
function computeRecommendations(user, focusCategory, searchQ) {
  const bumps = loadJSON("pick_bumps", {});

  const likes   = (user && user.likes)   ? user.likes   : {}; // {movieId: true}
  const ratings = (user && user.ratings) ? user.ratings : {}; // {movieId: rating}
  const history = (user && user.history) ? user.history : []; // [movieId]
  const preferred = (user && user.preferredCategories) ? user.preferredCategories : [];
  const searchHistory = (user && user.searchHistory) ? user.searchHistory : [];

  const likesCount    = Object.keys(likes).length;
  const ratingsCount  = Object.keys(ratings).length;
  const historyCount  = history.length;

  const search = (searchQ || "").trim().toLowerCase();

  const isColdStart = likesCount === 0 && ratingsCount === 0 && historyCount === 0;

  // --- NEW USER / COLD START ---
  if (isColdStart) {
    // Recommend mainly from preferred categories, sorted by popularity
    const filtered = SAMPLE_MOVIES
      .filter(m => {
        const inPreferred = preferred.length === 0 || preferred.includes(m.category);
        if (!search) return inPreferred;
        const text = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
        return inPreferred && text.includes(search);
      })
      .map(m => {
        const basePopularity = Math.log(
          1 + (Number(m.popularity) || 0) + (bumps[m.id] || 0)
        );
        const prefBoost = preferred.includes(m.category) ? 3 : 0;
        const searchBoost = search ? 2 : 0;
        const score = basePopularity * 0.7 + prefBoost + searchBoost + 1; // +1 unseenBoost
        return { ...m, score };
      })
      .sort((a, b) => b.score - a.score);

    return filtered;
  }

  // --- EXISTING USER, USE FULL BEHAVIOUR DATA ---
  // 1) BUILD CATEGORY SCORES
  const catScores = {};

  // likes
  Object.keys(likes).forEach(idStr => {
    if (!likes[idStr]) return;
    const id = Number(idStr);
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (!m) return;
    catScores[m.category] = (catScores[m.category] || 0) + 3;
  });

  // ratings (>=4 strong signal)
  Object.entries(ratings).forEach(([idStr, r]) => {
    const id = Number(idStr);
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (!m) return;
    const rating = Number(r) || 0;
    if (rating >= 4) {
      catScores[m.category] = (catScores[m.category] || 0) + (rating / 5) * 4;
    }
  });

  // history (every view gives small boost)
  history.forEach(id => {
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (!m) return;
    catScores[m.category] = (catScores[m.category] || 0) + 0.8;
  });

  // preferred categories from onboarding
  preferred.forEach(cat => {
    catScores[cat] = (catScores[cat] || 0) + 2.5;
  });

  // past search history: each query boosts categories where it matches
  searchHistory.forEach(q => {
    const qLower = (q || "").toLowerCase();
    if (!qLower) return;
    SAMPLE_MOVIES.forEach(m => {
      const text = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
      if (text.includes(qLower)) {
        catScores[m.category] = (catScores[m.category] || 0) + 1.2;
      }
    });
  });

  // focusCategory (from last viewed/liked/rated/search category)
  if (focusCategory) {
    catScores[focusCategory] = (catScores[focusCategory] || 0) + 3;
  }

  // If user searched something now, boost categories of matching movies
  if (search) {
    SAMPLE_MOVIES.forEach(m => {
      const text = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
      if (text.includes(search)) {
        catScores[m.category] = (catScores[m.category] || 0) + 1.5;
      }
    });
  }

  // 2) SCORE EACH MOVIE
  const scored = SAMPLE_MOVIES.map(m => {
    const basePopularity = Math.log(
      1 + (Number(m.popularity) || 0) + (bumps[m.id] || 0)
    );

    const categoryScore = catScores[m.category] || 0;
    const isLiked  = !!likes[m.id];
    const userRating = Number(ratings[m.id] || 0);
    const inHistory = history.includes(m.id);

    const text = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
    const searchMatch = search && text.includes(search);

    const likedBoost   = isLiked ? 4 : 0;
    const ratingBoost  = userRating >= 4 ? (userRating / 5) * 4 : 0;
    const searchBoost  = searchMatch ? 2 : 0;
    const unseenBoost  = inHistory ? 0 : 1.2; // prefer unseen more

    const score =
      basePopularity * 0.8 +
      categoryScore * 2 +
      likedBoost +
      ratingBoost +
      searchBoost +
      unseenBoost;

    return { ...m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

// ---------- App component ----------
export default function App() {
  // user: { name, email, saved:[], likes:{id:true}, ratings:{id:val}, history: [id...], preferredCategories: [], searchHistory: [] }
  const [user, setUser] = useState(() => loadCurrentUser());
  const [page, setPage] = useState("home"); // home | movies | my
  const [profileOpen, setProfileOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(!Boolean(loadCurrentUser()));
  const [searchQ, setSearchQ] = useState("");
  const [activeCategory, setActiveCategory] = useState(""); // for filter buttons
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const featuredCount = Math.min(5, SAMPLE_MOVIES.length);
  const [selected, setSelected] = useState(null);
  const [continueList, setContinueList] = useState(getContinueList());

  // NEW: onboarding state
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [tempPrefs, setTempPrefs] = useState([]);

  // NEW: what user last searched + which category we want to focus recommendations on
  const [lastSearchQuery, setLastSearchQuery] = useState("");
  const [focusCategory, setFocusCategory] = useState("");

  const recs = computeRecommendations(user || {}, focusCategory, lastSearchQuery);

  // Whenever user changes, persist to storage
  useEffect(() => {
    if (user) {
      saveUserToStore(user);
      // refresh continue-list key if user switched
      setContinueList(getContinueList());
    }
  }, [user]);

  useEffect(() => {
    function onStorage() { setContinueList(getContinueList()); }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // featured autoplay
  useEffect(() => {
    const t = setInterval(() => setFeaturedIndex(i => (i + 1) % featuredCount), 4500);
    return () => clearInterval(t);
  }, [featuredCount]);

  // helper state mutators
  function ensureUser() {
    if (!user) {
      alert("Please sign in to use this feature.");
      setLoginOpen(true);
      return false;
    }
    return true;
  }

  function toggleSave(movieId) {
    if (!ensureUser()) return;
    setUser(u => {
      const base = u || {
        name: "",
        email: "",
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
      };
      const setS = new Set(base.saved || []);
      if (setS.has(movieId)) setS.delete(movieId); else setS.add(movieId);
      return { ...base, saved: Array.from(setS) };
    });
  }

  function toggleLike(movieId) {
    if (!ensureUser()) return;
    const movie = SAMPLE_MOVIES.find(m => m.id === movieId);
    if (movie && movie.category) {
      setFocusCategory(movie.category); // focus that category for recs + trending
    }

    setUser(u => {
      const base = u || {
        name: "",
        email: "",
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
      };
      const likes = { ...(base.likes || {}) };
      likes[movieId] = !likes[movieId];
      return { ...base, likes };
    });
  }

  function setRating(movieId, rating) {
    if (!ensureUser()) return;
    const movie = SAMPLE_MOVIES.find(m => m.id === movieId);
    if (movie && movie.category) {
      setFocusCategory(movie.category);
    }

    setUser(u => {
      const base = u || {
        name: "",
        email: "",
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
      };
      const ratings = { ...(base.ratings || {}) };
      ratings[movieId] = Number(rating);
      const history = [movieId, ...((base.history || []).filter(id => id !== movieId))].slice(0, 50);
      return { ...base, ratings, history };
    });
  }

  function viewMovie(movie) {
    if (movie && movie.category) {
      setFocusCategory(movie.category);
    }

    setUser(u => {
      const base = u || {
        name: "",
        email: "",
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
      };
      const history = [movie.id, ...((base.history || []).filter(id => id !== movie.id))].slice(0, 50);
      const newU = { ...base, history };
      return newU;
    });
    recordView(movie);
    setContinueList(getContinueList());
    setSelected(movie);
  }

  // LOGIN: now supports multiple users by email + onboarding for new users
  function handleLogin(name, email) {
    const trimmedEmail = (email || "").trim();
    const trimmedName  = (name || "").trim() || trimmedEmail.split("@")[0] || "Guest";

    if (!trimmedEmail) {
      alert("Please enter a valid email.");
      return;
    }

    const users = loadJSON(USERS_KEY, {});
    const existing = users[trimmedEmail];

    let finalUser;
    if (existing) {
      // load existing profile, but allow name update
      finalUser = {
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
        ...existing,
        name: trimmedName || existing.name || ""
      };
    } else {
      // new user
      finalUser = {
        name: trimmedName,
        email: trimmedEmail,
        saved: [],
        likes: {},
        ratings: {},
        history: [],
        preferredCategories: [],
        searchHistory: [],
      };
    }

    setUser(finalUser);
    setLoginOpen(false);
    setProfileOpen(false);

    // Onboarding only if new user OR user has no preferences yet
    if (!existing || !existing.preferredCategories || existing.preferredCategories.length === 0) {
      setTempPrefs((existing && existing.preferredCategories) || []);
      setShowOnboarding(true);
    } else {
      // focus first preferred category
      if (finalUser.preferredCategories && finalUser.preferredCategories.length > 0) {
        setFocusCategory(finalUser.preferredCategories[0]);
      }
    }
  }

  function handleLogout() {
    setUser(null);
    try {
      localStorage.removeItem(CURRENT_EMAIL_KEY);
    } catch {}
    setProfileOpen(false);
    setPage("home");
    setLoginOpen(true);
    setFocusCategory("");
    setLastSearchQuery("");
    setContinueList([]);
  }

  // HEADER SEARCH HANDLER: search → focus that category + remember query + store searchHistory
  function handleHeaderSearch(q) {
    const trimmed = (q || "").trim();
    setSearchQ(trimmed);
    setActiveCategory("");
    setPage("movies");

    if (!trimmed) {
      setLastSearchQuery("");
      setFocusCategory("");
      return;
    }

    const qLower = trimmed.toLowerCase();
    const matches = SAMPLE_MOVIES.filter(m =>
      (m.title + " " + m.desc + " " + m.genres)
        .toLowerCase()
        .includes(qLower)
    );

    const catCounts = {};
    matches.forEach(m => {
      if (!m.category) return;
      catCounts[m.category] = (catCounts[m.category] || 0) + 1;
    });

    const topCat = Object.keys(catCounts)
      .sort((a, b) => catCounts[b] - catCounts[a])[0] || "";

    setLastSearchQuery(trimmed);
    setFocusCategory(topCat);

    // store search in per-user searchHistory for future recommendations
    if (user && trimmed) {
      setUser(u => {
        if (!u) return u;
        const existing = u.searchHistory || [];
        const newList = [trimmed, ...existing.filter(x => x.toLowerCase() !== trimmed.toLowerCase())].slice(0, 20);
        return { ...u, searchHistory: newList };
      });
    }
  }

  // categories list
  const categories = Array.from(new Set(SAMPLE_MOVIES.map(m => m.category))).sort();

  // trending (base popularity + bumps + focusCategory + likes/ratings + preferredCategories)
  const bumps = loadJSON("pick_bumps", {});
  const prefCats = (user && user.preferredCategories) ? user.preferredCategories : [];

  const trending = SAMPLE_MOVIES.slice()
    .map(m => {
      const base = (bumps[m.id] || 0) + (m.popularity || 0);
      const focusBoost = focusCategory && m.category === focusCategory ? 80 : 0;
      const likedBoost = user && user.likes && user.likes[m.id] ? 40 : 0;
      const ratedBoost = user && user.ratings && user.ratings[m.id]
        ? user.ratings[m.id] * 6
        : 0;
      const prefBoost = prefCats.includes(m.category) ? 30 : 0;
      return { ...m, _score: base + focusBoost + likedBoost + ratedBoost + prefBoost };
    })
    .sort((a, b) => b._score - a._score)
    .slice(0, 6);

  // movies filtered by search + category, sorted so focusCategory & search matches & preferred categories come on top
  const moviesFiltered = SAMPLE_MOVIES
    .filter(m => {
      const matchesSearch =
        !searchQ ||
        (m.title + " " + m.desc + " " + m.genres)
          .toLowerCase()
          .includes(searchQ.toLowerCase());

      const matchesCategory =
        !activeCategory || m.category === activeCategory;

      return matchesSearch && matchesCategory;
    })
    .map(m => {
      let boost = 0;
      if (focusCategory && m.category === focusCategory) boost += 50;
      if (lastSearchQuery) {
        const txt = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
        if (txt.includes(lastSearchQuery.toLowerCase())) boost += 25;
      }
      if (prefCats.includes(m.category)) boost += 30;
      return { ...m, _score: (m.popularity || 0) + boost };
    })
    .sort((a, b) => b._score - a._score);

  // personalized recommendations: top from recs
  const youMayAlso = recs.filter(r => r).slice(0, 8);

  return (
    <div style={styles.app}>
      <Header
        user={user}
        onBrand={() => {
          setPage("home");
          setSearchQ("");
          setActiveCategory("");
          setFocusCategory("");
          setLastSearchQuery("");
        }}
        onNav={p => {
          setPage(p);
          setSearchQ("");
          setActiveCategory("");
        }}
        onProfile={() => setProfileOpen(true)}
        onLogin={() => setLoginOpen(true)}
        onSearch={handleHeaderSearch}
      />

      {/* HERO / FEATURED */}
      <div style={styles.heroWrap}>
        <HeroBanner
          item={SAMPLE_MOVIES[featuredIndex]}
          onPrev={() => setFeaturedIndex(i => (i - 1 + featuredCount) % featuredCount)}
          onNext={() => setFeaturedIndex(i => (i + 1) % featuredCount)}
          onPlay={() => viewMovie(SAMPLE_MOVIES[featuredIndex])}
          onSave={() => toggleSave(SAMPLE_MOVIES[featuredIndex].id)}
        />
      </div>

      <main style={styles.main}>
        {/* Home-only sections */}
        {page === "home" && (
          <>
            {/* continue watching OR starter recommendations for new user */}
            <ContinueWatching
              list={continueList}
              onResume={item => viewMovie(item)}
              fallbackRecs={youMayAlso}
            />

            {/* trending */}
            <SectionRow
              title="What's Trending"
              items={trending}
              onView={viewMovie}
              onLike={toggleLike}
              onSave={toggleSave}
              user={user}
            />

            {/* you may also like (personalized) */}
            <SectionRow
              title="You may also like"
              items={youMayAlso}
              onView={viewMovie}
              onLike={toggleLike}
              onSave={toggleSave}
              user={user}
            />
          </>
        )}

        {/* My Pickwise page: personalized recommendations */}
        {page === "my" && (
          <>
            <SectionRow
              title="My Pickwise"
              items={recs.slice(0, 16)}
              onView={viewMovie}
              onLike={toggleLike}
              onSave={toggleSave}
              user={user}
            />
          </>
        )}

        {/* Categories + side recommendations */}
        <div style={{ marginTop: 28 }}>
          <h3 style={{ marginTop: 0 }}>Browse by category</h3>
          <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                {categories.map(cat => (
                  <CategoryButton
                    key={cat}
                    label={cat}
                    onClick={() => {
                      setActiveCategory(cat);
                      setPage("movies");
                      setSearchQ("");
                      setFocusCategory(cat); // clicking category also focuses it
                    }}
                  />
                ))}
              </div>

              <div style={styles.grid}>
                {moviesFiltered.map(m => (
                  <MovieCard
                    key={m.id}
                    m={m}
                    user={user}
                    onView={() => viewMovie(m)}
                    onSave={() => toggleSave(m.id)}
                    onLike={() => toggleLike(m.id)}
                  />
                ))}
              </div>
            </div>

            <aside style={styles.side}>
              <h4>Category recommendations</h4>
              <SideRec user={user} onView={viewMovie} />
            </aside>
          </div>
        </div>
      </main>

      {/* Profile modal */}
      {profileOpen && (
        <Modal onClose={() => setProfileOpen(false)}>
          {user ? (
            <ProfileEditor
              user={user}
              onSave={(u) => { setUser(u); setProfileOpen(false); }}
              onLogout={handleLogout}
            />
          ) : (
            <div style={{ padding: 12 }}>
              <h3>Sign in</h3>
              <LoginForm onLogin={handleLogin} />
            </div>
          )}
        </Modal>
      )}

      {/* Login first-time */}
      {loginOpen && (
        <Modal onClose={() => setLoginOpen(false)}>
          <div style={{ padding: 12 }}>
            <h3>Welcome to Pickwise</h3>
            <LoginForm onLogin={handleLogin} />
          </div>
        </Modal>
      )}

      {/* Onboarding modal: choose favourite categories (new users) */}
      {showOnboarding && user && (
        <Modal onClose={() => setShowOnboarding(false)}>
          <OnboardingCategories
            categories={categories}
            selected={tempPrefs}
            onChange={setTempPrefs}
            onSave={() => {
              const updated = { ...user, preferredCategories: tempPrefs };
              setUser(updated);
              setShowOnboarding(false);
              if (tempPrefs.length > 0) {
                setFocusCategory(tempPrefs[0]);
              }
            }}
          />
        </Modal>
      )}

      {/* Movie detail / rating modal */}
      {selected && (
        <Modal onClose={() => setSelected(null)}>
          <div style={{ padding: 12, maxWidth: 760 }}>
            <h3 style={{ margin: 0 }}>{selected.title} ({selected.year})</h3>
            <p style={{ color: "#666" }}>{selected.genres}</p>
            <p>{selected.desc}</p>

            <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
              <button onClick={() => { alert("Playing (mock)"); recordView(selected); }}>Play</button>
              <button onClick={() => toggleLike(selected.id)}>
                {user && user.likes && user.likes[selected.id] ? "Unlike" : "Like"}
              </button>
              <button onClick={() => toggleSave(selected.id)}>
                {user && user.saved && user.saved.includes(selected.id) ? "Remove" : "Save"}
              </button>

              <div style={{ marginLeft: "auto" }}>
                <label style={{ marginRight: 8 }}>Rate:</label>
                <select
                  value={user && user.ratings && user.ratings[selected.id] ? user.ratings[selected.id] : ""}
                  onChange={(e) => setRating(selected.id, e.target.value)}
                >
                  <option value="">--</option>
                  {[5,4,3,2,1].map(s => <option key={s} value={s}>{s} ★</option>)}
                </select>
              </div>
            </div>
          </div>
        </Modal>
      )}

      <footer style={styles.footer}>Pickwise prototype — demo only</footer>
    </div>
  );
}

/* ---------- Subcomponents ---------- */

function Header({ user, onBrand, onNav, onProfile, onLogin, onSearch }) {
  const [q, setQ] = useState("");

  const avatarLetter = (user && typeof user.name === 'string' && user.name.length > 0)
    ? user.name.charAt(0).toUpperCase()
    : '👤';

  return (
    <header style={styles.header}>
      <div style={styles.left}>
        <img src="/logo.png" alt="logo" style={styles.logoImg} onClick={onBrand} />
        <div style={styles.brand} onClick={onBrand}>Pickwise</div>
      </div>

      <nav style={styles.centerNav}>
        <button style={styles.navBtn} onClick={() => onNav("home")}>Home</button>
        <button style={styles.navBtn} onClick={() => onNav("movies")}>Movies</button>
        <button style={styles.navBtn} onClick={() => onNav("my")}>My Pickwise</button>
      </nav>

      <div style={styles.right}>
        <input
          placeholder="Search..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={styles.headerSearch}
        />
        <button onClick={() => onSearch(q)} style={styles.iconBtn}>🔍</button>

        <button title="Profile" onClick={() => user ? onProfile() : onLogin()} style={styles.avatarBtn}>
          {avatarLetter}
        </button>
      </div>
    </header>
  );
}

function HeroBanner({ item, onPrev, onNext, onPlay, onSave }) {
  if (!item) return null;
  return (
    <div style={styles.hero}>
      <img src={`https://picsum.photos/seed/hero${item.posterSeed}/1600/700`} alt={item.title} style={styles.heroImg} />
      <div style={styles.heroText}>
        <h1 style={{ margin: 0 }}>{item.title}</h1>
        <p style={{ maxWidth: 600 }}>{item.desc}</p>
        <div style={{ marginTop: 14 }}>
          <button onClick={onPlay} style={styles.playBtn}>► Play</button>
          <button onClick={onSave} style={styles.saveBtn}>+ Save</button>
        </div>
      </div>
      <div style={styles.heroArrows}>
        <button onClick={onPrev} style={styles.arrowBtn}>‹</button>
        <button onClick={onNext} style={styles.arrowBtn}>›</button>
      </div>
    </div>
  );
}

function ContinueWatching({ list, onResume, fallbackRecs }) {
  // If user has actually watched something → normal "Continue watching"
  if (list && list.length > 0) {
    return (
      <section style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Continue watching</h3>
        <div style={{ display: "flex", gap: 12, overflowX: "auto" }}>
          {list.map(m => (
            <div key={m.id} style={{ minWidth: 240, background: "#fff", borderRadius: 8, overflow: "hidden" }}>
              <img src={`https://picsum.photos/seed/${m.posterSeed}/400/220`} alt="" style={{ width: "100%", height: 130, objectFit: "cover" }} />
              <div style={{ padding: 10 }}>
                <div style={{ fontWeight: 700 }}>{m.title}</div>
                <div style={{ marginTop: 8 }}>
                  <button onClick={() => onResume(m)}>Resume</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // New user: suggest some movies in this area based on recommendation list
  if (!fallbackRecs || fallbackRecs.length === 0) return null;

  return (
    <section style={{ marginTop: 16 }}>
      <h3 style={{ marginTop: 0 }}>Start watching based on your interests</h3>
      <div style={{ display: "flex", gap: 12, overflowX: "auto" }}>
        {fallbackRecs.slice(0, 8).map(m => (
          <div key={m.id} style={{ minWidth: 240, background: "#fff", borderRadius: 8, overflow: "hidden" }}>
            <img src={`https://picsum.photos/seed/${m.posterSeed}/400/220`} alt="" style={{ width: "100%", height: 130, objectFit: "cover" }} />
            <div style={{ padding: 10 }}>
              <div style={{ fontWeight: 700 }}>{m.title}</div>
              <div style={{ marginTop: 8 }}>
                <button onClick={() => onResume(m)}>Play</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionRow({ title, items = [], onView, onLike, onSave, user }) {
  if (!items || !items.length) return null;
  return (
    <section style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <div style={{ display: "flex", gap: 12, overflowX: "auto" }}>
        {items.map(m => (
          <div key={m.id} style={{ minWidth: 220, borderRadius: 8, overflow: "hidden", background: "#fff" }}>
            <img
              src={`https://picsum.photos/seed/${m.posterSeed}/400/220`}
              alt=""
              style={{ width: "100%", height: 120, objectFit: "cover" }}
              onClick={() => onView && onView(m)}
            />
            <div style={{ padding: 8 }}>
              <div style={{ fontWeight: 700 }}>{m.title}</div>
              <div style={{ color: "#666", fontSize: 13 }}>{m.genres}</div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={() => onView && onView(m)} style={styles.smallBtn}>View</button>
                <button onClick={() => onLike && onLike(m.id)} style={styles.smallBtn}>
                  {user && user.likes && user.likes[m.id] ? "♥ Liked" : "♡ Like"}
                </button>
                <button onClick={() => onSave && onSave(m.id)} style={styles.smallBtn}>
                  {user && user.saved && user.saved.includes(m.id) ? "✓ Saved" : "+ Save"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MovieCard({ m, user, onView, onSave, onLike }) {
  const liked = user && user.likes && user.likes[m.id];
  const saved = user && user.saved && user.saved.includes(m.id);
  return (
    <article style={styles.card}>
      <img
        src={`https://picsum.photos/seed/${m.posterSeed}/400/220`}
        alt={m.title}
        style={styles.cardImg}
        onClick={() => onView && onView(m)}
      />
      <div style={{ padding: 10 }}>
        <div style={{ fontWeight: 700 }}>{m.title}</div>
        <div style={{ color: "#666", fontSize: 13 }}>{m.genres}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button onClick={() => onView && onView(m)} style={styles.smallBtn}>View</button>
          <button
            onClick={() => onLike && onLike(m.id)}
            style={{ ...styles.smallBtn, background: liked ? "#fee" : "#fff" }}
          >
            {liked ? "♥ Liked" : "♡ Like"}
          </button>
          <button onClick={() => onSave && onSave(m.id)} style={styles.smallBtn}>
            {saved ? "✓ Saved" : "+ Save"}
          </button>
        </div>
      </div>
    </article>
  );
}

function SideRec({ user, onView }) {
  const likes = (user && user.likes) || {};
  const ratings = (user && user.ratings) || {};
  const history = (user && user.history) || [];
  const preferred = (user && user.preferredCategories) || [];
  const searchHistory = (user && user.searchHistory) || [];

  const catScores = {};

  // history views
  history.forEach(id => {
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (m) catScores[m.category] = (catScores[m.category] || 0) + 1;
  });

  // likes
  Object.keys(likes).forEach(idStr => {
    if (!likes[idStr]) return;
    const id = Number(idStr);
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (!m) return;
    catScores[m.category] = (catScores[m.category] || 0) + 2;
  });

  // high ratings
  Object.entries(ratings).forEach(([idStr, r]) => {
    const id = Number(idStr);
    const m = SAMPLE_MOVIES.find(x => x.id === id);
    if (!m) return;
    const rating = Number(r) || 0;
    if (rating >= 4) {
      catScores[m.category] = (catScores[m.category] || 0) + (rating / 5) * 2;
    }
  });

  // preferred categories
  preferred.forEach(cat => {
    catScores[cat] = (catScores[cat] || 0) + 1.5;
  });

  // search history contribution
  searchHistory.forEach(q => {
    const qLower = (q || "").toLowerCase();
    if (!qLower) return;
    SAMPLE_MOVIES.forEach(m => {
      const text = (m.title + " " + m.desc + " " + m.genres).toLowerCase();
      if (text.includes(qLower)) {
        catScores[m.category] = (catScores[m.category] || 0) + 0.8;
      }
    });
  });

  let topCat;
  const catKeys = Object.keys(catScores);
  if (catKeys.length) {
    topCat = catKeys.sort((a, b) => catScores[b] - catScores[a])[0];
  } else if (preferred.length) {
    topCat = preferred[0];
  } else if (SAMPLE_MOVIES.length) {
    topCat = SAMPLE_MOVIES[0].category;
  } else {
    topCat = "Picks";
  }

  // use the same recommendation logic, but keep only this category
  const baseRecs = computeRecommendations(user || {}, topCat, "");
  const recs = baseRecs.filter(m => m.category === topCat).slice(0, 6);

  return (
    <div>
      <h4 style={{ marginTop: 0 }}>{topCat} picks</h4>
      {recs.map(r => (
        <div key={r.id} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <img src={`https://picsum.photos/seed/${r.posterSeed}/120/72`} alt="" style={{ width: 100, height: 60, objectFit: "cover" }} />
          <div>
            <div style={{ fontWeight: 700 }}>{r.title}</div>
            <div style={{ fontSize: 12, color: "#666" }}>{r.genres}</div>
            <div style={{ marginTop: 8 }}>
              <button onClick={() => onView && onView(r)} style={styles.smallBtn}>View</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* Onboarding component: choose favourite categories (only after first login) */
function OnboardingCategories({ categories, selected, onChange, onSave }) {
  const toggleCat = (cat) => {
    if (selected.includes(cat)) {
      onChange(selected.filter(c => c !== cat));
    } else {
      onChange([...selected, cat]);
    }
  };

  return (
    <div style={{ padding: 12, maxWidth: 480 }}>
      <h3 style={{ marginTop: 0 }}>What kind of movies do you like?</h3>
      <p style={{ color: "#555", fontSize: 14 }}>
        Choose a few categories. We'll use this to personalize your recommendations.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0 16px" }}>
        {categories.map(cat => {
          const active = selected.includes(cat);
          return (
            <button
              key={cat}
              type="button"
              onClick={() => toggleCat(cat)}
              style={{
                padding: "8px 12px",
                borderRadius: 999,
                border: "1px solid #ccc",
                cursor: "pointer",
                background: active ? "#111" : "#fff",
                color: active ? "#fff" : "#111",
                fontSize: 13
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button onClick={onSave} style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #ddd", cursor: "pointer" }}>
          Save & Continue
        </button>
      </div>
    </div>
  );
}

/* ---------- small UI pieces (login/profile/modals) ---------- */

function Modal({ children, onClose }) {
  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modal}>
        <button onClick={onClose} style={styles.modalClose}>✕</button>
        {children}
      </div>
    </div>
  );
}

function LoginForm({ onLogin }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  return (
    <form onSubmit={e => { e.preventDefault(); if(!name||!email) return alert("Enter name & email"); onLogin(name,email); }}>
      <label style={styles.label}>Name</label>
      <input style={styles.input} value={name} onChange={e=>setName(e.target.value)} />
      <label style={styles.label}>Email</label>
      <input style={styles.input} value={email} onChange={e=>setEmail(e.target.value)} />
      <div style={{ marginTop: 12 }}>
        <button type="submit">Sign in</button>
      </div>
    </form>
  );
}

function ProfileEditor({ user, onSave, onLogout }) {
  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email || "");
  return (
    <div>
      <h3>Profile</h3>
      <label style={styles.label}>Name</label>
      <input style={styles.input} value={name} onChange={e=>setName(e.target.value)} />
      <label style={styles.label}>Email</label>
      <input style={styles.input} value={email} onChange={e=>setEmail(e.target.value)} disabled />
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => onSave({ ...user, name })}>Save</button>
        <button onClick={onLogout} style={{ marginLeft: "auto", color: "#a00" }}>Logout</button>
      </div>
    </div>
  );
}

function CategoryButton({ label, onClick }) {
  return <button onClick={onClick} style={styles.categoryBtn}>{label}</button>;
}

/* ---------- Styles ---------- */
const styles = {
  app: { fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh", background: "#fafafa", color: "#111" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 20px", borderBottom: "1px solid rgba(0,0,0,0.06)", background: "#111", color: "#fff", position: "sticky", top: 0, zIndex: 60 },
  left: { display: "flex", alignItems: "center", gap: 12 },
  logoImg: { width: 36, height: 36, objectFit: "contain", cursor: "pointer" },
  brand: { fontWeight: 800, fontSize: 18, cursor: "pointer", color: "#d7c8ff" },
  centerNav: { display: "flex", gap: 10 },
  navBtn: { background: "transparent", border: "none", color: "#ddd", padding: "8px 12px", cursor: "pointer" },
  right: { display: "flex", alignItems: "center", gap: 8 },
  headerSearch: { padding: 8, borderRadius: 6, border: "none", minWidth: 160 },
  iconBtn: { background: "transparent", border: "none", color: "#fff", padding: 8, cursor: "pointer", fontSize: 16 },
  avatarBtn: { background: "#fff", color: "#111", borderRadius: 20, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", border: "none", cursor: "pointer" },

  heroWrap: { marginBottom: 8 },
  hero: { position: "relative", height: 420, overflow: "hidden", background: "#000" },
  heroImg: { width: "100%", height: "100%", objectFit: "cover", filter: "brightness(0.45)" },
  heroText: { position: "absolute", left: 56, bottom: 48, color: "#fff", maxWidth: 700 },
  playBtn: { padding: "12px 18px", background: "#fff", color: "#000", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600 },
  saveBtn: { padding: "12px 18px", background: "rgba(255,255,255,0.12)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" },
  heroArrows: { position: "absolute", right: 18, top: "50%", transform: "translateY(-50%)", display: "flex", flexDirection: "column", gap: 8 },
  arrowBtn: { background: "rgba(0,0,0,0.4)", color: "#fff", border: "none", padding: "8px 10px", borderRadius: 6, cursor: "pointer" },

  main: { padding: 20, maxWidth: 1200, margin: "0 auto 60px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 },

  card: { minWidth: 220, border: "1px solid #eee", borderRadius: 8, overflow: "hidden", background: "#fff" },
  cardImg: { width: "100%", height: 120, objectFit: "cover", cursor: "pointer" },
  smallBtn: { padding: "6px 10px", borderRadius: 6, border: "1px solid #ddd", background: "#fff", cursor: "pointer" },

  footer: { padding: 20, textAlign: "center", color: "#666" },

  modalOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 999 },
  modal: { background: "#fff", color: "#000", borderRadius: 8, padding: 16, width: "min(90%,720px)", position: "relative" },
  modalClose: { position: "absolute", right: 8, top: 8, border: "none", background: "transparent", cursor: "pointer", fontSize: 16 },

  label: { display: "block", marginTop: 8, marginBottom: 6, fontSize: 13 },
  input: { width: "100%", padding: 8, border: "1px solid " +
      "#ddd", borderRadius: 6 },

  side: { width: 300, padding: 12, borderLeft: "1px solid #eee", position: "sticky", top: 80, height: "calc(100vh - 100px)", overflowY: "auto", background: "#fff" },
  categoryBtn: { padding: "8px 12px", borderRadius: 6, background: "#fff", border: "1px solid #ddd", cursor: "pointer" }
};
