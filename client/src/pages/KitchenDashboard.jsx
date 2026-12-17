import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Check, ChefHat, Clock, Flame, RefreshCw, Utensils } from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';

export default function KitchenDashboard() {
  const [tab, setTab] = useState('active');
  const [kots, setKots] = useState([]);
  const [menu, setMenu] = useState([]);
  const [liveConnected, setLiveConnected] = useState(() => socket.connected);
  const [now, setNow] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    try {
      const [kRes, mRes] = await Promise.all([api.get('/kots'), api.get('/menu')]);
      setKots(kRes.data || []);
      setMenu(mRes.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load kitchen queue');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/kots'), api.get('/menu')])
      .then(([kRes, mRes]) => {
        if (!active) return;
        setKots(kRes.data || []);
        setMenu(mRes.data || []);
      })
      .catch((err) => {
        if (active) toast.error(err.response?.data?.message || 'Failed to load kitchen queue');
      });

    const timer = setInterval(() => setNow(Date.now()), 30000);
    socket.connect();
    socket.emit('join:role', 'kitchen');

    const onConnect = () => setLiveConnected(true);
    const onDisconnect = () => setLiveConnected(false);
    const onNewKot = (kot) => {
      toast.info(`New KOT ${kot?.kotNumber || ''} for Table #${kot?.tableNumber || ''}!`);
      loadData();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('kot:new', onNewKot);
    socket.on('kot:updated', loadData);
    socket.on('order:updated', loadData);

    return () => {
      active = false;
      clearInterval(timer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('kot:new', onNewKot);
      socket.off('kot:updated', loadData);
      socket.off('order:updated', loadData);
    };
  }, [loadData]);

  const updateKotStatus = async (kotId, status) => {
    try {
      await api.patch(`/kots/${kotId}/status`, { status });
      toast.success(`KOT updated to ${status}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update KOT status');
    }
  };

  const toggleDishAvailability = async (item) => {
    try {
      await api.patch(`/menu/${item._id}/availability`, { isAvailable: !item.isAvailable });
      toast.success(`${item.name} marked ${!item.isAvailable ? 'available' : 'unavailable'}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    }
  };

  const activeKots = kots.filter((k) => ['Pending', 'Accepted', 'Preparing', 'Ready'].includes(k.status));
  const completedKots = kots.filter((k) => ['Served', 'Completed', 'Cancelled'].includes(k.status));

  return (
    <div className="dash-shell">
      <aside className="dash-sidebar">
        <div style={{ padding: '0.5rem 0.6rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <strong style={{ display: 'block' }}>Kitchen Display</strong>
          <small style={{ color: liveConnected ? '#86efac' : '#fde68a' }}>
            {liveConnected ? '● Live Socket Connected' : '○ Reconnecting...'}
          </small>
        </div>
        <button type="button" className={`dash-nav-btn ${tab === 'active' ? 'active' : ''}`} onClick={() => setTab('active')}>
          <Flame size={16} /> Active Queue ({activeKots.length})
        </button>
        <button type="button" className={`dash-nav-btn ${tab === 'completed' ? 'active' : ''}`} onClick={() => setTab('completed')}>
          <Check size={16} /> Completed ({completedKots.length})
        </button>
        <button type="button" className={`dash-nav-btn ${tab === 'availability' ? 'active' : ''}`} onClick={() => setTab('availability')}>
          <Utensils size={16} /> Dish Availability
        </button>
      </aside>

      <section className="dash-content">
        <div className="page-header">
          <div>
            <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <ChefHat size={28} color="var(--primary)" /> Kitchen Display System (KOT)
            </h1>
            <p className="muted">New orders appear here automatically in real time as they are placed.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={loadData}>
            <RefreshCw size={15} /> Sync
          </button>
        </div>

        {tab === 'active' && (
          activeKots.length === 0 ? (
            <div className="card muted">All caught up! No pending kitchen tickets right now.</div>
          ) : (
            <div className="grid-3">
              {activeKots.map((kot) => {
                const minsAgo = Math.max(0, Math.round((now - new Date(kot.createdAt).getTime()) / 60000));
                return (
                  <article className="card" key={kot._id} style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong>{kot.kotNumber}</strong>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {kot.orderNumber} · Table #{kot.tableNumber}
                        </div>
                      </div>
                      <span className={`badge badge-${kot.status.toLowerCase()}`}>{kot.status}</span>
                    </div>

                    <div className="muted" style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Clock size={13} /> Placed {minsAgo} min ago ({new Date(kot.createdAt).toLocaleTimeString()})
                    </div>

                    <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      {kot.items.map((item, idx) => (
                        <li key={idx}>
                          <strong>{item.qty}×</strong> {item.name}
                          {item.note && (
                            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--warning)' }}>
                              Note: {item.note}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>

                    {kot.specialInstructions && (
                      <div className="alert alert-warning" style={{ padding: '0.55rem 0.7rem', fontSize: '0.82rem' }}>
                        Instructions: {kot.specialInstructions}
                      </div>
                    )}

                    <div style={{ marginTop: 'auto', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      {kot.status === 'Pending' && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => updateKotStatus(kot._id, 'Accepted')}>
                          Accept Order
                        </button>
                      )}
                      {['Pending', 'Accepted'].includes(kot.status) && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateKotStatus(kot._id, 'Preparing')}>
                          Start Preparing
                        </button>
                      )}
                      {['Accepted', 'Preparing'].includes(kot.status) && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => updateKotStatus(kot._id, 'Ready')}>
                          Mark Ready
                        </button>
                      )}
                      {kot.status === 'Ready' && (
                        <span className="muted" style={{ fontSize: '0.82rem' }}>Waiting for waiter pickup</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}

        {tab === 'completed' && (
          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>KOT #</th>
                  <th>Order #</th>
                  <th>Table</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {completedKots.map((k) => (
                  <tr key={k._id}>
                    <td><strong>{k.kotNumber}</strong></td>
                    <td>{k.orderNumber}</td>
                    <td>Table #{k.tableNumber}</td>
                    <td>{k.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</td>
                    <td><span className={`badge badge-${k.status.toLowerCase()}`}>{k.status}</span></td>
                    <td>{new Date(k.updatedAt).toLocaleString()}</td>
                  </tr>
                ))}
                {completedKots.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">No completed KOTs yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'availability' && (
          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dish</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {menu.map((item) => (
                  <tr key={item._id}>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.category}</td>
                    <td>
                      <span className={`badge ${item.isAvailable ? 'badge-available' : 'badge-danger'}`}>
                        {item.isAvailable ? 'Available' : 'Out of Stock'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${item.isAvailable ? 'btn-danger' : 'btn-success'}`}
                        onClick={() => toggleDishAvailability(item)}
                      >
                        Mark {item.isAvailable ? 'Unavailable' : 'Available'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
