import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth, useCart } from '../context/contexts';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setOpen(false);
    navigate('/');
  };

  const roleRoute =
    user?.role === 'admin'
      ? { to: '/admin', label: 'Admin Suite', Icon: LayoutDashboard }
      : user?.role === 'waiter'
      ? { to: '/waiter', label: 'Waiter POS', Icon: ClipboardList }
      : user?.role === 'kitchen'
      ? { to: '/kitchen', label: 'Kitchen KOT', Icon: ChefHat }
      : null;

  return (
    <header className="navbar no-print">
      <div className="container navbar-inner">
        <Link to="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark">DF</span>
          <span>
            <span className="brand-title">DineFlow</span>
            <span className="brand-sub">Smart Restaurant Suite</span>
          </span>
        </Link>

        <nav className={`nav-links ${open ? 'open' : ''}`}>
          <NavLink to="/" end className="nav-link" onClick={() => setOpen(false)}>
            Home
          </NavLink>
          <NavLink to="/menu" className="nav-link" onClick={() => setOpen(false)}>
            <UtensilsCrossed size={15} /> Menu & QR Order
          </NavLink>
          <NavLink to="/reservations" className="nav-link" onClick={() => setOpen(false)}>
            <CalendarDays size={15} /> Reservations
          </NavLink>
          <NavLink to="/track" className="nav-link" onClick={() => setOpen(false)}>
            <ShoppingBag size={15} /> Track & History
          </NavLink>
          {roleRoute && (
            <NavLink to={roleRoute.to} className="nav-link" onClick={() => setOpen(false)}>
              <roleRoute.Icon size={15} /> {roleRoute.label}
            </NavLink>
          )}
        </nav>

        <div className="nav-actions">
          <Link to="/menu" className="btn btn-secondary btn-sm" title="Cart items">
            <ShoppingBag size={15} />
            <span>{itemCount}</span>
          </Link>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span className="badge badge-info user-pill-desktop" title={user.email}>
                {user.name.split(' ')[0]} · {user.role}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout} title="Logout">
                <LogOut size={14} /> <span className="logout-label">Logout</span>
              </button>
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              Sign In
            </Link>
          )}

          <button
            type="button"
            className="mobile-toggle"
            aria-label="Toggle navigation"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}
