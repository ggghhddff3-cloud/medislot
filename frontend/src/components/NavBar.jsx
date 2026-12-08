import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Private nav: dark-green sticky bar (#04201c at 94%), 64px, max-w-6xl.
// Brand = gradient plus-mark + "MediSlot" (Sora) + "CLINIC • CARE • CLARITY".
// Active tab = white pill with ink text; logged-out shows a white Login pill.
export default function NavBar() {
  const { user, role, logout } = useAuth();

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand" aria-label="MediSlot home">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>
            <span className="brand-name">MediSlot</span>
            <span className="brand-tag">CLINIC • CARE • CLARITY</span>
          </span>
        </Link>
        <nav className="nav-links" aria-label="Main">
          {user ? (
            <>
              <NavLink to="/book" className={({ isActive }) => (isActive ? 'active' : '')}>Book</NavLink>
              <NavLink to="/my-appointments" className={({ isActive }) => (isActive ? 'active' : '')}>My visits</NavLink>
              {role === 'doctor' && (
                <NavLink to="/doctor" className={({ isActive }) => (isActive ? 'active' : '')}>Doctor Panel</NavLink>
              )}
              <span className="nav-user">{user.name ? user.name.split(' ')[0] : ''}</span>
              <button type="button" className="btn ghost" onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <Link to="/" className="btn btn-pill" style={{ background: '#fff', color: '#04201c', fontWeight: 800, fontSize: 14, textDecoration: 'none', padding: '8px 16px', boxShadow: '0 2px 8px rgba(0,0,0,.2)' }}>
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
