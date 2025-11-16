import React, { useEffect, useState } from 'react';

/*
Pickwise — Header + Shell Prototype
- Keeps logo from public/logo.png (your original)
- Brand renamed to "Pickwise"
- Navbar: Home | Movies (center)
- Right side: Search icon, Profile avatar, Settings gear (like screenshot)
- Login/Profile modal, Search bar integration, Home & Movies pages
- LocalStorage used for user and likes (feedback)
- Minimal inline styles for quick demo
*/

const SAMPLE_MOVIES = [
  { id:1, title:'Inception', year:2010, genres:'Action, Sci-Fi', desc:'Dream-heist thriller.' },
  { id:2, title:'Interstellar', year:2014, genres:'Adventure, Sci-Fi', desc:'Space explorers through a wormhole.' },
  { id:3, title:'The Dark Knight', year:2008, genres:'Action, Crime', desc:'Batman vs Joker.' },
  { id:4, title:'Forrest Gump', year:1994, genres:'Drama, Romance', desc:'Life of Forrest Gump.' },
  { id:5, title:'Toy Story', year:1995, genres:'Animation, Comedy', desc:'Toys come to life.' },
];

export default function App(){
  // user shape: { name, email, saved: [ids], likes: {id:true} }
  const [user, setUser] = useState(()=> {
    try { return JSON.parse(localStorage.getItem('pick_user')) || null } catch { return null }
  });
  const [page, setPage] = useState('home'); // home | movies
  const [profileOpen, setProfileOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(!Boolean(user));
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [selectedMovie, setSelectedMovie] = useState(null);

  useEffect(()=> { localStorage.setItem('pick_user', JSON.stringify(user)); }, [user]);

  // toggle save (My Pickwise)
  function toggleSave(id){
    if(!user) return alert('Please login to save items.')
    const s = new Set(user.saved || []);
    if(s.has(id)) s.delete(id); else s.add(id);
    setUser(u => ({ ...u, saved: Array.from(s) }));
  }

  function toggleLike(id){
    if(!user) return alert('Please login to like items.')
    setUser(u => {
      const likes = { ...(u.likes || {}) };
      likes[id] = !likes[id];
      return { ...u, likes };
    });
  }

  function handleLogin(name,email){
    setUser({ name, email, saved: [], likes: {} });
    setLoginOpen(false);
  }

  function handleLogout(){
    setUser(null);
    localStorage.removeItem('pick_user');
    setProfileOpen(false);
    setPage('home');
    setLoginOpen(true);
  }

  // Filter movies by search Q on Movies page
  const moviesFiltered = SAMPLE_MOVIES.filter(m =>
    !searchQ || (m.title + ' ' + m.desc + ' ' + m.genres).toLowerCase().includes(searchQ.toLowerCase())
  );

  return (
    <div style={styles.app}>
      <Header
        user={user}
        onBrandClick={()=>setPage('home')}
        activePage={page}
        onNav={(p)=>{ setPage(p); setSearchQ(''); }}
        onProfile={()=>setProfileOpen(true)}
        onLogin={()=>setLoginOpen(true)}
        onSearchToggle={()=>setSearchOpen(s => !s)}
      />

      {searchOpen && (
        <div style={styles.searchBar}>
          <input
            autoFocus
            placeholder="Search movies, genres..."
            value={searchQ}
            onChange={e=>setSearchQ(e.target.value)}
            style={styles.searchInput}
            onKeyDown={e => { if(e.key === 'Enter') setPage('movies') }}
          />
          <button onClick={()=>{ setPage('movies'); setSearchOpen(false); }} style={styles.searchBtn}>Search</button>
        </div>
      )}

      <main style={styles.main}>
        {page === 'home' && (
          <div>
            <h2 style={styles.sectionTitle}>You may also like</h2>
            <div style={styles.horizontal}>
              {SAMPLE_MOVIES.map(m =>
                <MovieCard key={m.id} m={m} user={user} onView={()=>setSelectedMovie(m)} onSave={()=>toggleSave(m.id)} onLike={()=>toggleLike(m.id)} />
              )}
            </div>
          </div>
        )}

        {page === 'movies' && (
          <div>
            <h2 style={styles.sectionTitle}>Browse Movies</h2>
            <div style={styles.grid}>
              {moviesFiltered.map(m => <MovieCard key={m.id} m={m} user={user} onView={()=>setSelectedMovie(m)} onSave={()=>toggleSave(m.id)} onLike={()=>toggleLike(m.id)} />)}
              {moviesFiltered.length===0 && <div style={{color:'#666'}}>No results for “{searchQ}”</div>}
            </div>
          </div>
        )}
      </main>

      {/* Profile modal */}
      {profileOpen && (
        <Modal onClose={()=>setProfileOpen(false)}>
          {user ? (
            <ProfileEditor user={user} onSave={u => { setUser(u); setProfileOpen(false); }} onLogout={handleLogout} />
          ) : (
            <div style={{padding:12}}>
              <h3>Login / Create Account</h3>
              <LoginForm onLogin={(n,e)=>{ handleLogin(n,e); setProfileOpen(false); }} />
            </div>
          )}
        </Modal>
      )}

      {/* Login (first-time) */}
      {loginOpen && (
        <Modal onClose={()=>setLoginOpen(false)}>
          <div style={{padding:12}}>
            <h3>Welcome to Pickwise</h3>
            <LoginForm onLogin={(n,e)=>handleLogin(n,e)} />
          </div>
        </Modal>
      )}

      {/* Movie details */}
      {selectedMovie && (
        <Modal onClose={()=>setSelectedMovie(null)}>
          <div style={{padding:12, maxWidth:760}}>
            <h3 style={{margin:0}}>{selectedMovie.title} ({selectedMovie.year})</h3>
            <p style={{color:'#666'}}>{selectedMovie.genres}</p>
            <p>{selectedMovie.desc}</p>
            <div style={{display:'flex',gap:8,marginTop:10}}>
              <button onClick={()=>alert('Play demo (mock)')}>Play</button>
              <button onClick={()=>{ toggleLike(selectedMovie.id); }}> {user && user.likes && user.likes[selectedMovie.id] ? 'Unlike' : 'Like'}</button>
              <button onClick={()=>{ toggleSave(selectedMovie.id); }}>{user && user.saved && user.saved.includes(selectedMovie.id) ? 'Added' : 'Add to My Pickwise'}</button>
            </div>
          </div>
        </Modal>
      )}

      <footer style={styles.footer}>Pickwise prototype — demo only</footer>
    </div>
  );
}

/* ---------- Components ---------- */

function Header({ user, onBrandClick, activePage, onNav, onProfile, onLogin, onSearchToggle }){
  return (
    <header style={styles.header}>
      <div style={styles.left}>
        {/* logo.png should be placed in public/logo.png */}
        <img src="/logo.png" alt="logo" style={styles.logoImg} onClick={onBrandClick} />
        <div style={styles.brand} onClick={onBrandClick}>Pickwise</div>
      </div>

      <nav style={styles.centerNav}>
        <button style={activePage==='home' ? styles.navActive : styles.navBtn} onClick={()=>onNav('home')}>Home</button>
        <button style={activePage==='movies' ? styles.navActive : styles.navBtn} onClick={()=>onNav('movies')}>Movies</button>
      </nav>

      <div style={styles.right}>
        <button title="Search" onClick={onSearchToggle} style={styles.iconBtn}>🔍</button>
        <button title="Profile" onClick={() => user ? onProfile() : onLogin()} style={styles.avatarBtn}>
          {user ? (user.name ? user.name[0].toUpperCase() : 'U') : '👤'}
        </button>
        <button title="Settings" style={styles.iconBtn}>⚙</button>
      </div>
    </header>
  );
}

function MovieCard({ m, user, onView, onSave, onLike }){
  const liked = user && user.likes && user.likes[m.id];
  const saved = user && user.saved && user.saved.includes(m.id);
  return (
    <article style={styles.card}>
      <img src={`https://picsum.photos/seed/pick${m.id}/400/220`} alt="" style={styles.cardImg} onClick={onView} />
      <div style={{padding:10}}>
        <div style={{fontWeight:700}}>{m.title}</div>
        <div style={{color:'#666', fontSize:13}}>{m.genres}</div>
        <div style={{display:'flex',gap:8,marginTop:8}}>
          <button onClick={onView} style={styles.smallBtn}>View</button>
          <button onClick={onLike} style={{...styles.smallBtn, background: liked ? '#fee' : '#fff'}}> {liked ? '♥ Liked' : '♡ Like'} </button>
          <button onClick={onSave} style={styles.smallBtn}>{saved ? '✓ Added' : '+ Save'}</button>
        </div>
      </div>
    </article>
  );
}

function Modal({ children, onClose }){
  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modal}>
        <button onClick={onClose} style={styles.modalClose}>✕</button>
        {children}
      </div>
    </div>
  );
}

function LoginForm({ onLogin }){
  const [name,setName]=useState(''); const [email,setEmail]=useState('');
  return (
    <form onSubmit={e => { e.preventDefault(); if(!name||!email) return alert('Enter name and email'); onLogin(name,email); }}>
      <label style={styles.label}>Name</label>
      <input style={styles.input} value={name} onChange={e=>setName(e.target.value)} />
      <label style={styles.label}>Email</label>
      <input style={styles.input} value={email} onChange={e=>setEmail(e.target.value)} />
      <div style={{marginTop:10}}>
        <button type="submit">Sign in</button>
      </div>
    </form>
  );
}

function ProfileEditor({ user, onSave, onLogout }){
  const [name,setName]=useState(user.name); const [email,setEmail]=useState(user.email);
  return (
    <div>
      <h3>Profile</h3>
      <label style={styles.label}>Name</label>
      <input style={styles.input} value={name} onChange={e=>setName(e.target.value)} />
      <label style={styles.label}>Email</label>
      <input style={styles.input} value={email} onChange={e=>setEmail(e.target.value)} />
      <div style={{display:'flex',gap:8,marginTop:10}}>
        <button onClick={()=>onSave({ ...user, name, email })}>Save</button>
        <button onClick={onLogout} style={{marginLeft:'auto', color:'#a00'}}>Logout</button>
      </div>
    </div>
  );
}

/* ---------- styles ---------- */
const styles = {
  app: { fontFamily:'Inter, Arial, sans-serif', minHeight:'100vh', background:'#fafafa', color:'#111' },
  header: { display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 20px', borderBottom:'1px solid #eee', background:'#111', color:'#fff' },
  left: { display:'flex', alignItems:'center', gap:12 },
  logoImg: { width:36, height:36, objectFit:'contain', cursor:'pointer' },
  brand: { fontWeight:800, fontSize:18, cursor:'pointer', color:'#d7c8ff' },
  centerNav: { display:'flex', gap:10 },
  navBtn: { background:'transparent', border:'none', color:'#ddd', padding:'8px 12px', cursor:'pointer' },
  navActive: { background:'#222', borderRadius:6, border:'none', color:'#fff', padding:'8px 12px', cursor:'pointer' },
  right: { display:'flex', alignItems:'center', gap:8 },
  iconBtn: { background:'transparent', border:'none', color:'#fff', padding:8, cursor:'pointer', fontSize:16 },
  avatarBtn: { background:'#fff', color:'#111', borderRadius:20, width:36, height:36, display:'flex', alignItems:'center', justifyContent:'center', border:'none', cursor:'pointer' },
  searchBar: { padding:'10px 20px', display:'flex', gap:8, alignItems:'center', background:'#fff' },
  searchInput: { flex:1, padding:8, border: '1px solid #ccc', borderRadius:6 },
  searchBtn: { padding:'8px 12px', borderRadius:6 },
  main: { padding:20, maxWidth:1200, margin:'0 auto' },
  sectionTitle: { margin:'12px 0' },
  horizontal: { display:'flex', gap:12, overflowX:'auto', paddingBottom:8 },
  grid: { display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(220px,1fr))', gap:12 },
  card: { minWidth:220, border:'1px solid #eee', borderRadius:8, overflow:'hidden', background:'#fff' },
  cardImg: { width:'100%', height:120, objectFit:'cover', cursor:'pointer' },
  smallBtn: { padding:'6px 10px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer' },
  footer: { padding:20, textAlign:'center', color:'#666' },
  modalOverlay: { position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:999 },
  modal: { background:'#fff', color:'#000', borderRadius:8, padding:16, width:'min(90%,720px)', position:'relative' },
  modalClose: { position:'absolute', right:8, top:8, border:'none', background:'transparent', cursor:'pointer', fontSize:16 },
  label: { display:'block', marginTop:8, marginBottom:6, fontSize:13 },
  input: { width:'100%', padding:8, border:'1px solid #ddd', borderRadius:6 }
}
