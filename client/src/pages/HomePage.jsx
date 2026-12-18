import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  CalendarDays,
  Clock,
  MapPin,
  Phone,
  QrCode,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import api from '../services/api';
import { money } from '../utils/format';
import { getMenuImageUrl, handleMenuImageError } from '../utils/menuImages';
import QrScannerModal from '../components/QrScannerModal';
import { useCart } from '../context/contexts';

export default function HomePage() {
  const [featured, setFeatured] = useState([]);
  const [tables, setTables] = useState([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const navigate = useNavigate();
  const { setSelectedTableNumber } = useCart();

  useEffect(() => {
    Promise.all([api.get('/menu?available=true'), api.get('/tables')])
      .then(([mRes, tRes]) => {
        setFeatured((mRes.data || []).slice(0, 6));
        setTables(tRes.data || []);
      })
      .catch(() => {});
  }, []);

  const availableCount = tables.filter((t) => t.status === 'available').length;

  return (
    <div className="container page-section">
      <section className="hero-banner">
        <div>
          <span className="hero-eyebrow">
            <Sparkles size={14} /> DineFlow Smart Dining
          </span>
          <h1>Artisan flavors, live kitchen sync, effortless table service.</h1>
          <p>
            Browse our chef-curated menu from your table QR code, customize every dish,
            reserve a table in seconds, and track your kitchen ticket live.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <Link to="/menu" className="btn btn-primary">
              <UtensilsCrossed size={16} /> Explore Digital Menu
            </Link>
            <button type="button" className="btn btn-secondary" onClick={() => setScannerOpen(true)}>
              <QrCode size={16} /> Scan QR Code
            </button>
            <Link to="/reservations" className="btn btn-secondary">
              <CalendarDays size={16} /> Reserve a Table
            </Link>
            <Link to="/track" className="btn btn-secondary">
              Track Live Order
            </Link>
          </div>
        </div>

        <div className="hero-panel">
          <h3 style={{ color: '#fff', marginBottom: '0.75rem' }}>Restaurant Info & Live Status</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.9rem', color: 'rgba(255,255,255,0.88)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={16} /> Open Daily: 11:00 AM – 11:30 PM
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <MapPin size={16} /> 142 Culinary Avenue, Indiranagar
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Phone size={16} /> Reservations Desk: +91 80 4123 9900
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <QrCode size={16} /> Tables Available Now: <strong>{availableCount} / {tables.length || 0}</strong>
            </span>
          </div>

          {tables.length > 0 && (
            <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid rgba(255,255,255,0.16)' }}>
              <small style={{ color: '#ffd5b3', display: 'block', marginBottom: '0.45rem', fontWeight: 700 }}>
                Simulate Table QR Scan:
              </small>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {tables.slice(0, 6).map((t) => (
                  <Link
                    key={t._id}
                    to={`/menu?table=${t.tableNumber}${t.qrToken ? `&token=${t.qrToken}` : ''}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Table {t.tableNumber}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section style={{ marginTop: '2.5rem' }}>
        <div className="page-header">
          <div>
            <h2 className="page-title">Signature Creations</h2>
            <p className="muted">Freshly prepared to order in our live kitchen</p>
          </div>
          <Link to="/menu" className="btn btn-secondary">
            View Full Menu
          </Link>
        </div>

        {featured.length === 0 ? (
          <div className="card muted">Menu items will appear here once loaded.</div>
        ) : (
          <div className="grid-3">
            {featured.map((item) => (
              <article className="food-card" key={item._id}>
                <img
                  className="food-thumb"
                  src={getMenuImageUrl(item)}
                  alt={item.name}
                  loading="lazy"
                  onError={(e) => handleMenuImageError(e, item)}
                />
                <div className="food-body">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="badge badge-info">{item.category}</span>
                    <span className={`badge ${item.isVeg ? 'badge-veg' : 'badge-nonveg'}`}>
                      {item.isVeg ? 'Veg' : 'Non-Veg'}
                    </span>
                  </div>
                  <h3>{item.name}</h3>
                  <p className="muted" style={{ fontSize: '0.84rem' }}>
                    {item.description || 'Crafted fresh with seasonal ingredients.'}
                  </p>
                  <div className="food-footer">
                    <strong style={{ fontSize: '1.05rem' }}>{money(item.price)}</strong>
                    <Link to="/menu" className="btn btn-primary btn-sm">
                      Order Now
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <QrScannerModal
        open={scannerOpen}
        tables={tables}
        onClose={() => setScannerOpen(false)}
        onTableConnected={({ table, tableNumber, token }) => {
          setSelectedTableNumber(tableNumber);
          setScannerOpen(false);
          toast.success(`Connected to Table #${table.tableNumber} (${table.location})`);
          navigate(`/menu?table=${encodeURIComponent(tableNumber)}${token ? `&token=${encodeURIComponent(token)}` : ''}`);
        }}
      />
    </div>
  );
}
