import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/contexts';

export function AdminLoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMsg('Please enter both Admin Username and Admin Password.');
      return;
    }

    setBusy(true);
    try {
      const adminUser = await login(cleanUsername, password);
      toast.success(`Welcome back, ${adminUser.name}`);
      navigate('/admin', { replace: true });
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Invalid admin credentials';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="container page-section"
      style={{
        minHeight: 'calc(100vh - 140px)',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 440, padding: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <span className="stat-icon">
            <ShieldCheck size={22} />
          </span>
          <div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.65rem' }}>Admin Login</h1>
            <p className="muted" style={{ fontSize: '0.84rem' }}>
              DineFlow – Smart Restaurant Suite
            </p>
          </div>
        </div>

        <p className="muted" style={{ marginBottom: '1.25rem' }}>
          Sign in with your administrator credentials to manage orders, menu, tables, reservations, inventory, and reports.
        </p>

        {errorMsg && (
          <div className="alert alert-danger" style={{ marginBottom: '1rem', fontSize: '0.85rem' }}>
            <span>{errorMsg}</span>
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="admin-username">Admin Username</label>
            <div style={{ position: 'relative' }}>
              <User
                size={16}
                style={{ position: 'absolute', left: 12, top: 12, color: 'var(--muted)' }}
              />
              <input
                id="admin-username"
                name="username"
                className="input"
                style={{ paddingLeft: '2.25rem' }}
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin@dineflow.local"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="admin-password">Admin Password</label>
            <div style={{ position: 'relative' }}>
              <Lock
                size={16}
                style={{ position: 'absolute', left: 12, top: 12, color: 'var(--muted)' }}
              />
              <input
                id="admin-password"
                name="password"
                className="input"
                style={{ paddingLeft: '2.25rem' }}
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={busy}>
            <LogIn size={16} /> {busy ? 'Authenticating...' : 'Login'}
          </button>
        </form>
      </div>
    </div>
  );
}
