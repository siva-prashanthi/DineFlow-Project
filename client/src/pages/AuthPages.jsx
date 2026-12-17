import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '../context/contexts';

function redirectForRole(role) {
  if (role === 'admin') return '/admin';
  if (role === 'waiter') return '/waiter';
  if (role === 'kitchen') return '/kitchen';
  return '/menu';
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const user = await login(email, password);
      toast.success(`Welcome back, ${user.name}`);
      navigate(redirectForRole(user.role));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container page-section" style={{ maxWidth: 480 }}>
      <div className="card">
        <h2 style={{ fontFamily: 'var(--font-serif)', marginBottom: '0.35rem' }}>Sign In to DineFlow</h2>
        <p className="muted" style={{ marginBottom: '1.2rem' }}>
          Access your customer orders or staff operations workspace.
        </p>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label>Email Address</label>
            <input
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@dineflow.local"
            />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              className="input"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <LogIn size={16} /> {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: '1.1rem', padding: '0.8rem', borderRadius: 10, background: 'var(--surface-alt)', fontSize: '0.82rem' }}>
          <strong>Seeded Demo Emails (Local Dev):</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.45rem' }}>
            {[
              ['Admin', 'admin@dineflow.local'],
              ['Waiter', 'waiter@dineflow.local'],
              ['Kitchen', 'kitchen@dineflow.local'],
              ['Customer', 'customer@dineflow.local'],
            ].map(([label, mail]) => (
              <button
                key={mail}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEmail(mail)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="muted" style={{ marginTop: '1rem', textAlign: 'center' }}>
          New customer? <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 700 }}>Create an account</Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password.length < 6) {
      toast.warning('Password must be at least 6 characters');
      return;
    }
    setBusy(true);
    try {
      const user = await register(form);
      toast.success(`Account created! Welcome, ${user.name}`);
      navigate('/menu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container page-section" style={{ maxWidth: 480 }}>
      <div className="card">
        <h2 style={{ fontFamily: 'var(--font-serif)', marginBottom: '0.35rem' }}>Customer Registration</h2>
        <p className="muted" style={{ marginBottom: '1.2rem' }}>
          Save your order history, reservations, and digital receipts.
        </p>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label>Full Name</label>
            <input
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Email Address</label>
            <input
              className="input"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Phone Number</label>
            <input
              className="input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Password (min 6 characters)</label>
            <input
              className="input"
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <UserPlus size={16} /> {busy ? 'Creating account...' : 'Register'}
          </button>
        </form>

        <p className="muted" style={{ marginTop: '1rem', textAlign: 'center' }}>
          Already registered? <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 700 }}>Sign in</Link>
        </p>
      </div>
    </div>
  );
}
