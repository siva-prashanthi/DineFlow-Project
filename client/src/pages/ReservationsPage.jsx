import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CalendarDays, CheckCircle2, Search } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/contexts';
import ConfirmDialog from '../components/ConfirmDialog';

const TIME_SLOTS = ['12:00', '13:30', '15:00', '18:30', '19:30', '20:30', '21:30'];

export default function ReservationsPage() {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [tables, setTables] = useState([]);
  const [myReservations, setMyReservations] = useState([]);
  const [form, setForm] = useState({
    customerName: user?.name || '',
    phone: user?.phone || '',
    date: today,
    timeSlot: '19:30',
    partySize: 2,
    tableId: '',
    specialRequests: '',
  });
  const [confirmed, setConfirmed] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [foundRes, setFoundRes] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const tRes = await api.get('/tables');
      setTables(tRes.data || []);
      if (user) {
        const rRes = await api.get('/reservations');
        setMyReservations(rRes.data || []);
      }
    } catch {
      // Ignore if unauthenticated for history
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    api
      .get('/tables')
      .then((tRes) => {
        if (active) setTables(tRes.data || []);
      })
      .catch(() => {});
    if (user) {
      api
        .get('/reservations')
        .then((rRes) => {
          if (active) setMyReservations(rRes.data || []);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [user]);

  const handleBook = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        partySize: Number(form.partySize),
        tableId: form.tableId || undefined,
      };
      const res = await api.post('/reservations', payload);
      setConfirmed(res.data);
      toast.success(`Table reserved! Code: ${res.data.reservationCode}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reservation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    try {
      const res = await api.get(`/reservations/lookup/${encodeURIComponent(lookupCode.trim())}`);
      setFoundRes(res.data);
    } catch (err) {
      setFoundRes(null);
      toast.error(err.response?.data?.message || 'Reservation not found');
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await api.patch(`/reservations/${cancelTarget._id}/status`, {
        status: 'cancelled',
        reservationCode: cancelTarget.reservationCode,
        phone: cancelTarget.phone || lookupPhone,
      });
      toast.success('Reservation cancelled');
      setCancelTarget(null);
      if (foundRes && foundRes._id === cancelTarget._id) {
        setFoundRes({ ...foundRes, status: 'cancelled' });
      }
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not cancel reservation');
    }
  };

  return (
    <div className="container page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Table Reservations</h1>
          <p className="muted">Reserve your dining table in advance or manage an existing booking code.</p>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <CalendarDays size={18} color="var(--primary)" /> Book a Table
          </h3>

          {confirmed && (
            <div className="alert alert-success" style={{ marginBottom: '1rem', flexDirection: 'column', alignItems: 'flex-start' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CheckCircle2 size={18} /> Reservation Confirmed!
              </span>
              <span>
                Booking Code: <strong>{confirmed.reservationCode}</strong> · Table #{confirmed.tableId?.tableNumber} on{' '}
                {confirmed.date} at {confirmed.timeSlot}
              </span>
            </div>
          )}

          <form className="form-stack" onSubmit={handleBook}>
            <div className="grid-2">
              <div className="field">
                <label>Full Name</label>
                <input
                  className="input"
                  required
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Phone Number</label>
                <input
                  className="input"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="field">
                <label>Date</label>
                <input
                  className="input"
                  type="date"
                  min={today}
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Time Slot</label>
                <select
                  className="select"
                  value={form.timeSlot}
                  onChange={(e) => setForm({ ...form, timeSlot: e.target.value })}
                >
                  {TIME_SLOTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Party Size</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={12}
                  required
                  value={form.partySize}
                  onChange={(e) => setForm({ ...form, partySize: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label>Preferred Table (Optional — auto-assigned if blank)</label>
              <select
                className="select"
                value={form.tableId}
                onChange={(e) => setForm({ ...form, tableId: e.target.value })}
              >
                <option value="">Auto-assign best available table</option>
                {tables
                  .filter((t) => t.capacity >= Number(form.partySize || 1))
                  .map((t) => (
                    <option key={t._id} value={t._id}>
                      Table #{t.tableNumber} · {t.location} ({t.capacity} seats)
                    </option>
                  ))}
              </select>
            </div>

            <div className="field">
              <label>Special Requests</label>
              <textarea
                className="textarea"
                rows={2}
                value={form.specialRequests}
                onChange={(e) => setForm({ ...form, specialRequests: e.target.value })}
                placeholder="Birthday setup, high chair, quiet corner..."
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Confirming...' : 'Confirm Reservation'}
            </button>
          </form>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <Search size={18} color="var(--primary)" /> Check or Cancel by Code
            </h3>
            <form className="form-stack" onSubmit={handleLookup}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  className="input"
                  placeholder="Enter booking code (e.g. RES-DEMO01)"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary">
                  Find
                </button>
              </div>
            </form>

            {foundRes && (
              <div style={{ marginTop: '1rem', padding: '0.9rem', borderRadius: 12, background: 'var(--surface-alt)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <strong>{foundRes.reservationCode}</strong>
                  <span className={`badge badge-${foundRes.status}`}>{foundRes.status}</span>
                </div>
                <p className="muted" style={{ marginBottom: '0.5rem' }}>
                  {foundRes.customerName} · Table #{foundRes.tableId?.tableNumber} · {foundRes.partySize} guests
                  <br />
                  {foundRes.date} at {foundRes.timeSlot}
                </p>
                {foundRes.status === 'booked' && (
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    {!user && (
                      <input
                        className="input"
                        style={{ flex: '1 1 160px' }}
                        placeholder="Confirm phone to cancel"
                        value={lookupPhone}
                        onChange={(e) => setLookupPhone(e.target.value)}
                      />
                    )}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setCancelTarget(foundRes)}
                    >
                      Cancel Booking
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginBottom: '0.75rem' }}>My Reservation History</h3>
            {!user ? (
              <p className="muted">Sign in to view your saved reservation history across visits.</p>
            ) : myReservations.length === 0 ? (
              <p className="muted">You have not made any reservations yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {myReservations.map((r) => (
                  <div
                    key={r._id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      padding: '0.75rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <div>
                      <strong>{r.reservationCode}</strong> · Table #{r.tableId?.tableNumber || '—'}
                      <div className="muted" style={{ fontSize: '0.82rem' }}>
                        {r.date} at {r.timeSlot} · {r.partySize} guests
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className={`badge badge-${r.status}`}>{r.status}</span>
                      {r.status === 'booked' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setCancelTarget(r)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Reservation"
        message={`Are you sure you want to cancel reservation ${cancelTarget?.reservationCode}?`}
        confirmLabel="Yes, Cancel"
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
