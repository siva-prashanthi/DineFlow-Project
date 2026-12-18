import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Radar,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/contexts';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const isAdmin = user?.role === 'admin';

  const handleLogout = async () => {
    await logout();
    setOpen(false);
    navigate('/', { replace: true });
  };

  return (
    <header className="navbar no-print">
      <div className="container navbar-inner">
        <Link to={isAdmin ? '/admin' : '/'} className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark">DF</span>
          <span>
            <span className="brand-title">DineFlow</span>
            <span className="brand-sub">Smart Restaurant Suite</span>
          </span>
        </Link>

        {isAdmin && (
          <nav className={`nav-links ${open ? 'open' : ''}`}>
            <NavLink to="/admin" className="nav-link" onClick={() => setOpen(false)}>
              <LayoutDashboard size={15} /> Admin Dashboard
            </NavLink>
            <NavLink to="/menu" className="nav-link" onClick={() => setOpen(false)}>
              <UtensilsCrossed size={15} /> Digital Menu
            </NavLink>
            <NavLink to="/reservations" className="nav-link" onClick={() => setOpen(false)}>
              <CalendarDays size={15} /> Reservations
            </NavLink>
            <NavLink to="/waiter" className="nav-link" onClick={() => setOpen(false)}>
              <ClipboardList size={15} /> Waiter POS
            </NavLink>
            <NavLink to="/kitchen" className="nav-link" onClick={() => setOpen(false)}>
              <ChefHat size={15} /> Kitchen KOT
            </NavLink>
            <NavLink to="/track" className="nav-link" onClick={() => setOpen(false)}>
              <Radar size={15} /> Order Tracking
            </NavLink>
          </nav>
        )}

        <div className="nav-actions">
          {isAdmin ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <span className="badge badge-info user-pill-desktop" title={user.email}>
                  {user.name.split(' ')[0]} · Admin
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleLogout}
                  title="Logout"
                >
                  <LogOut size={14} /> <span className="logout-label">Logout</span>
                </button>
              </div>
              <button
                type="button"
                className="mobile-toggle"
                aria-label="Toggle navigation"
                onClick={() => setOpen((v) => !v)}
              >
                {open ? <X size={20} /> : <MenuIcon size={20} />}
              </button>
            </>
          ) : (
            <span className="badge badge-info">Admin Portal</span>
          )}
        </div>
      </div>
    </header>
  );
}
