import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, useNavigate, useParams, useLocation, Navigate } from 'react-router-dom';
import Login from './Login.jsx';
import AdminDB from './AdminDB.jsx';
import Deck from './Deck.jsx';
import ProfileEdit from './ProfileEdit.jsx';
import NotificationWall from './NotificationWall.jsx';
import PagesHub from './pages/PagesHub.jsx';
import CreatePage from './pages/CreatePage.jsx';
import PageHome from './pages/PageHome.jsx';

function ProtectedAdminRoute({ children }) {
  const userStr = localStorage.getItem('user');
  if (!userStr) return <Navigate to="/login" replace />;
  try {
    const user = JSON.parse(userStr);
    const isAdmin = user.name === "Admin" || user.Name === "Admin" || user.uname === "Admin";
    if (isAdmin) return children;
    else return <Navigate to="/deck" replace />;
  } catch {
    return <Navigate to="/login" replace />;
  }
}

function ProtectedRoute({ children }) {
  const location = useLocation();
  const userStr = localStorage.getItem('user');
  if (!userStr) {
    // remember a page link (for example a page shared on WhatsApp) so that after login the person lands on it
    try { if (/^\/pages?(\/|$)/.test(location.pathname)) sessionStorage.setItem('clandeck_next', location.pathname + location.search); } catch { /* ignore */ }
    return <Navigate to="/login" replace />;
  }
  return children;
}

function DeckWrapper() {
  const navigate = useNavigate();
  return (
    <Deck 
      onGoProfile={() => navigate('/profile-edit')}
      onGoDeck={() => navigate('/deck')}
      onGoNotifications={() => navigate('/notifications')}
      onGo={(path) => navigate(path)}
      onLogout={() => { localStorage.clear(); navigate('/login'); }}
    />
  );
}

function ProfileEditWrapper() {
  const navigate = useNavigate();
  return (
    <ProfileEdit 
      onGoDeck={() => navigate('/deck')}
      onGoNotifications={() => navigate('/notifications')}
      onGoProfile={() => navigate('/profile-edit')}
      onLogout={() => { localStorage.clear(); navigate('/login'); }}
    />
  );
}

function NotificationWallWrapper() {
  const navigate = useNavigate();
  return (
    <NotificationWall
      onGoDeck={() => navigate('/deck')}
      onGoProfile={() => navigate('/profile-edit')}
      onLogout={() => { localStorage.clear(); navigate('/login'); }}
    />
  );
}

function PagesHubWrapper() { const navigate = useNavigate(); return <PagesHub go={(p) => navigate(p)} />; }
function CreatePageWrapper() { const navigate = useNavigate(); return <CreatePage go={(p) => navigate(p)} />; }
function PageHomeWrapper() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const { search } = useLocation();
  return <PageHome key={slug} slug={slug} code={new URLSearchParams(search).get('t') || ''} go={(p) => navigate(p)} />;
}

function LoginWrapper() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const handleLoginSuccess = (userData) => {
    setUser(userData);
    const isAdmin = userData.name === "Admin" || userData.Name === "Admin" || userData.uname === "Admin";
    let next = '';
    try { next = sessionStorage.getItem('clandeck_next') || ''; sessionStorage.removeItem('clandeck_next'); } catch { /* ignore */ }
    if (isAdmin) navigate('/admin');
    else if (/^\/pages?(\/|$)/.test(next)) navigate(next);
    else navigate('/deck');
  };
  const handleGoConstruction = () => navigate('/construction');
  return <Login onLoginSuccess={handleLoginSuccess} onGoConstruction={handleGoConstruction} />;
}

const Construction = () => {
  const navigate = useNavigate();
  return (
    <div style={{padding:40, fontFamily:'sans-serif'}}>
      <h1>Construction Page</h1>
      <button onClick={()=>navigate('/login')} style={{color:'blue', cursor:'pointer', background:'none', border:'none'}}>← Back to Login</button>
    </div>
  );
};

export default function App() {
  return (
    <Router>
      <Routes>
        {/* LOGIN - both / and /login work */}
        <Route path="/" element={<LoginWrapper />} />
        <Route path="/login" element={<LoginWrapper />} />
        
        <Route path="/admin" element={<ProtectedAdminRoute><AdminDB /></ProtectedAdminRoute>} />
        <Route path="/admindb" element={<ProtectedAdminRoute><AdminDB /></ProtectedAdminRoute>} />
        
        <Route path="/deck" element={<ProtectedRoute><DeckWrapper /></ProtectedRoute>} />
        <Route path="/profile-edit" element={<ProtectedRoute><ProfileEditWrapper /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><NotificationWallWrapper /></ProtectedRoute>} />
        <Route path="/pages" element={<ProtectedRoute><PagesHubWrapper /></ProtectedRoute>} />
        <Route path="/pages/new" element={<ProtectedRoute><CreatePageWrapper /></ProtectedRoute>} />
        <Route path="/page/:slug" element={<ProtectedRoute><PageHomeWrapper /></ProtectedRoute>} />
        <Route path="/profile" element={<Navigate to="/profile-edit" replace />} />
        
        <Route path="/construction" element={<Construction />} />
      </Routes>
    </Router>
  );
}