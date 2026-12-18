import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  CheckCircle2,
  Clock,
  Info,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useAuth, useCart } from '../context/contexts';
import { money } from '../utils/format';
import { getMenuImageUrl, handleMenuImageError } from '../utils/menuImages';
import QrScannerModal from '../components/QrScannerModal';

export default function MenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    items: cartItems,
    selectedTableNumber,
    setSelectedTableNumber,
    addItem,
    updateQty,
    updateItemNote,
    removeItem,
    clearCart,
    subtotal,
  } = useCart();

  const [menu, setMenu] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [activeCategory, setActiveCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailItem, setDetailItem] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [tableValidation, setTableValidation] = useState({ status: 'idle', table: null, message: '' });
  const [customerName, setCustomerName] = useState(() => user?.name || '');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/menu'), api.get('/categories'), api.get('/tables')])
      .then(([mRes, cRes, tRes]) => {
        if (!active) return;
        setMenu(mRes.data || []);
        setCategories(cRes.data || []);
        setTables(tRes.data || []);
      })
      .catch(() => toast.error('Unable to load menu catalog'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const urlTable = searchParams.get('table');
  const urlToken = searchParams.get('token');
  const activeTableNum = urlTable || selectedTableNumber;

  useEffect(() => {
    if (!activeTableNum) return;
    let active = true;
    setSelectedTableNumber(activeTableNum);
    const tokenQuery = urlToken ? `?token=${encodeURIComponent(urlToken)}` : '';
    api
      .get(`/tables/by-number/${encodeURIComponent(activeTableNum)}${tokenQuery}`)
      .then((res) => {
        if (!active) return;
        setTableValidation({
          status: 'valid',
          table: res.data,
          message: `QR Verified: Table #${res.data.tableNumber} (${res.data.location}, Seats ${res.data.capacity})`,
        });
      })
      .catch((err) => {
        if (!active) return;
        setTableValidation({
          status: 'invalid',
          table: null,
          message: err.response?.data?.message || `Table #${activeTableNum} could not be validated`,
        });
      });
    return () => {
      active = false;
    };
  }, [activeTableNum, urlToken, setSelectedTableNumber]);

  const effectiveTableValidation = activeTableNum
    ? tableValidation
    : { status: 'idle', table: null, message: '' };

  const filteredMenu = useMemo(() => {
    return menu.filter((item) => {
      if (activeCategory !== 'All' && item.category !== activeCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menu, activeCategory, vegOnly, search]);

  const estimatedTax = Math.round(subtotal * 0.05 * 100) / 100;
  const estimatedService = Math.round(subtotal * 0.05 * 100) / 100;
  const estimatedTotal = Math.round((subtotal + estimatedTax + estimatedService) * 100) / 100;

  const handleTableSelect = (num) => {
    setSelectedTableNumber(num);
    if (num) {
      setSearchParams({ table: num });
    } else {
      setSearchParams({});
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!cartItems.length) {
      toast.warning('Your cart is empty. Add at least one dish.');
      return;
    }
    if (effectiveTableValidation.status !== 'valid' || !effectiveTableValidation.table) {
      toast.error('Please select or scan a valid dining table before placing your order.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `qr-${effectiveTableValidation.table.tableNumber}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      const res = await api.post('/orders', {
        tableId: effectiveTableValidation.table._id,
        tableNumber: effectiveTableValidation.table.tableNumber,
        customerName: (customerName || user?.name || '').trim() || 'Guest',
        specialInstructions,
        orderType: 'qr-order',
        idempotencyKey,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          qty: c.qty,
          note: c.note,
        })),
      });

      const placedOrder = res.data.order;
      clearCart();
      setSpecialInstructions('');
      toast.success(`Order ${placedOrder.orderNumber} sent to the kitchen!`);
      navigate(`/track?order=${encodeURIComponent(placedOrder.orderNumber)}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to place order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Digital & QR Menu</h1>
          <p className="muted">
            Browse dishes freely as a guest or signed-in diner, customize notes, and order straight to your table.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setScannerOpen(true)}
          >
            <QrCode size={15} /> Scan QR Code
          </button>
          <select
            className="select"
            style={{ width: 220 }}
            value={activeTableNum || ''}
            onChange={(e) => handleTableSelect(e.target.value)}
            aria-label="Select dining table"
          >
            <option value="">Select Table (QR / Dine-in)</option>
            {tables.map((t) => (
              <option key={t._id} value={t.tableNumber}>
                Table #{t.tableNumber} · {t.location} ({t.capacity} seats)
              </option>
            ))}
          </select>
        </div>
      </div>

      {effectiveTableValidation.status === 'valid' && (
        <div className="alert alert-success" style={{ marginBottom: '1.25rem' }}>
          <CheckCircle2 size={18} />
          <span>{effectiveTableValidation.message}</span>
        </div>
      )}
      {effectiveTableValidation.status === 'invalid' && (
        <div className="alert alert-danger" style={{ marginBottom: '1.25rem' }}>
          <Info size={18} />
          <span>{effectiveTableValidation.message}</span>
        </div>
      )}

      <div className="menu-layout">
        <div>
          <div className="card" style={{ marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ position: 'relative', flex: '1 1 240px' }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--muted)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: '2.2rem' }}
                  placeholder="Search dishes, ingredients, or categories..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={vegOnly}
                  onChange={(e) => setVegOnly(e.target.checked)}
                />
                Pure Veg Only
              </label>
            </div>

            <div className="pill-tabs">
              <button
                type="button"
                className={`pill-tab ${activeCategory === 'All' ? 'active' : ''}`}
                onClick={() => setActiveCategory('All')}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat._id}
                  className={`pill-tab ${activeCategory === cat.name ? 'active' : ''}`}
                  onClick={() => setActiveCategory(cat.name)}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="card muted">Loading delicious dishes...</div>
          ) : filteredMenu.length === 0 ? (
            <div className="card muted">No menu items match your filters.</div>
          ) : (
            <div className="grid-2">
              {filteredMenu.map((item) => {
                const inCart = cartItems.find((c) => c.menuItemId === item._id);
                return (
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
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <span className={`badge ${item.isVeg ? 'badge-veg' : 'badge-nonveg'}`}>
                            {item.isVeg ? 'Veg' : 'Non-Veg'}
                          </span>
                          {!item.isAvailable && <span className="badge badge-danger">Unavailable</span>}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <h3>{item.name}</h3>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setDetailItem(item)}
                          title="View dish details"
                        >
                          <Info size={14} />
                        </button>
                      </div>

                      <p className="muted" style={{ fontSize: '0.84rem' }}>
                        {item.description || 'Prepared fresh to order.'}
                      </p>

                      <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.78rem', color: 'var(--muted)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                          <Clock size={12} /> {item.prepTimeMinutes || 15} mins
                        </span>
                        <span>Spice: {item.spiceLevel || 'Mild'}</span>
                      </div>

                      <div className="food-footer">
                        <strong style={{ fontSize: '1.08rem' }}>{money(item.price)}</strong>
                        {inCart ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => updateQty(item._id, inCart.qty - 1)}
                            >
                              <Minus size={14} />
                            </button>
                            <strong>{inCart.qty}</strong>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => updateQty(item._id, inCart.qty + 1)}
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!item.isAvailable}
                            onClick={() => {
                              addItem(item);
                              toast.info(`${item.name} added to cart`);
                            }}
                          >
                            <Plus size={14} /> Add to Cart
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <aside className="card" style={{ position: 'sticky', top: 88 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShoppingBag size={18} /> Table Order Cart
            </h3>
            {cartItems.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearCart}>
                Clear
              </button>
            )}
          </div>

          {cartItems.length === 0 ? (
            <p className="muted" style={{ padding: '1rem 0' }}>
              Add dishes from the menu to start your table order.
            </p>
          ) : (
            <form className="form-stack" onSubmit={handlePlaceOrder}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', maxHeight: 280, overflowY: 'auto' }}>
                {cartItems.map((c) => (
                  <div
                    key={c.menuItemId}
                    style={{
                      borderBottom: '1px solid var(--border)',
                      paddingBottom: '0.6rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <strong style={{ fontSize: '0.9rem' }}>{c.name}</strong>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => removeItem(c.menuItemId)}
                        title="Remove item"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => updateQty(c.menuItemId, c.qty - 1)}
                        >
                          <Minus size={12} />
                        </button>
                        <span>{c.qty}</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => updateQty(c.menuItemId, c.qty + 1)}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <strong>{money(c.price * c.qty)}</strong>
                    </div>
                    <input
                      className="input"
                      style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem' }}
                      placeholder="Item note (e.g., extra spicy, no onion)"
                      value={c.note || ''}
                      onChange={(e) => updateItemNote(c.menuItemId, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              <div className="field">
                <label>Guest Name</label>
                <input
                  className="input"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Your name"
                />
              </div>

              <div className="field">
                <label>Kitchen Instructions</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="Allergies, serving preference, spice notes..."
                />
              </div>

              <div style={{ background: 'var(--surface-alt)', borderRadius: 10, padding: '0.8rem', fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <span>{money(subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Est. GST (5%)</span>
                  <span>{money(estimatedTax)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Est. Service Charge (5%)</span>
                  <span>{money(estimatedService)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1rem', borderTop: '1px solid var(--border)', paddingTop: '0.35rem' }}>
                  <span>Estimated Total</span>
                  <span>{money(estimatedTotal)}</span>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || effectiveTableValidation.status !== 'valid'}
              >
                {submitting ? 'Sending to Kitchen...' : 'Place Order & Generate KOT'}
              </button>
            </form>
          )}
        </aside>
      </div>

      {detailItem && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
              <h3>{detailItem.name}</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailItem(null)}>
                <X size={16} />
              </button>
            </div>
            <img
              className="food-detail-img"
              src={getMenuImageUrl(detailItem)}
              alt={detailItem.name}
              onError={(e) => handleMenuImageError(e, detailItem)}
            />
            <p className="muted" style={{ marginBottom: '0.85rem' }}>
              {detailItem.description || 'Prepared fresh by our culinary team.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
              <span className="badge badge-info">{detailItem.category}</span>
              <span className={`badge ${detailItem.isVeg ? 'badge-veg' : 'badge-nonveg'}`}>
                {detailItem.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
              </span>
              <span className="badge badge-warning">Spice: {detailItem.spiceLevel || 'Mild'}</span>
              <span className="badge badge-info">Prep: ~{detailItem.prepTimeMinutes || 15} mins</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '1.25rem' }}>{money(detailItem.price)}</strong>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!detailItem.isAvailable}
                onClick={() => {
                  addItem(detailItem);
                  toast.success(`${detailItem.name} added to cart`);
                  setDetailItem(null);
                }}
              >
                <Plus size={16} /> Add to Cart
              </button>
            </div>
          </div>
        </div>
      )}
      <QrScannerModal
        open={scannerOpen}
        tables={tables}
        onClose={() => setScannerOpen(false)}
        onTableConnected={({ table, tableNumber, token }) => {
          setSelectedTableNumber(tableNumber);
          const nextParams = { table: tableNumber };
          if (token) nextParams.token = token;
          setSearchParams(nextParams);
          setTableValidation({
            status: 'valid',
            table,
            message: `QR Verified: Table #${table.tableNumber} (${table.location}, Seats ${table.capacity})`,
          });
          setScannerOpen(false);
          toast.success(`Connected to Table #${table.tableNumber} (${table.location})`);
        }}
      />
    </div>
  );
}
