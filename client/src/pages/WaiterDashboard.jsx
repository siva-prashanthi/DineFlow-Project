import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import {
  CheckCircle,
  ClipboardList,
  CreditCard,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  Utensils,
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import { useAuth } from '../context/contexts';
import ReceiptModal from '../components/ReceiptModal';
import { money } from '../utils/format';
import ConfirmDialog from '../components/ConfirmDialog';

export default function WaiterDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('tables');
  const [tables, setTables] = useState([]);
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [showOnlyAssigned, setShowOnlyAssigned] = useState(false);

  // Order composer state (supports creating new or editing existing unbilled order)
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [tableId, setTableId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [draftItems, setDraftItems] = useState([]);
  const [menuSearch, setMenuSearch] = useState('');

  // Billing & payment state
  const [discountMap, setDiscountMap] = useState({});
  const [payMethodMap, setPayMethodMap] = useState({});
  const [receiptBill, setReceiptBill] = useState(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, mRes, oRes] = await Promise.all([
        api.get('/tables'),
        api.get('/menu?available=true'),
        api.get('/orders'),
      ]);
      setTables(tRes.data || []);
      setMenu(mRes.data || []);
      setOrders(oRes.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load waiter workspace');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/tables'), api.get('/menu?available=true'), api.get('/orders')])
      .then(([tRes, mRes, oRes]) => {
        if (!active) return;
        setTables(tRes.data || []);
        setMenu(mRes.data || []);
        setOrders(oRes.data || []);
      })
      .catch((err) => {
        if (active) toast.error(err.response?.data?.message || 'Failed to load waiter workspace');
      });

    socket.connect();
    socket.emit('join:role', 'waiter');

    const onOrderNew = (ord) => {
      toast.info(`New order ${ord?.orderNumber || ''} from Table #${ord?.tableNumber || ''}`);
      loadAll();
    };
    const onOrderUpdated = (ord) => {
      if (ord?.status === 'Ready') {
        toast.success(`Table #${ord.tableNumber} order ${ord.orderNumber} is READY to serve!`);
      }
      loadAll();
    };

    socket.on('order:new', onOrderNew);
    socket.on('order:updated', onOrderUpdated);
    socket.on('table:updated', loadAll);
    socket.on('bill:paid', loadAll);

    return () => {
      active = false;
      socket.off('order:new', onOrderNew);
      socket.off('order:updated', onOrderUpdated);
      socket.off('table:updated', loadAll);
      socket.off('bill:paid', loadAll);
    };
  }, [loadAll]);

  const visibleTables = useMemo(() => {
    if (!showOnlyAssigned) return tables;
    return tables.filter((t) => String(t.assignedWaiterId?._id || t.assignedWaiterId) === String(user?._id));
  }, [tables, showOnlyAssigned, user]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.toLowerCase().trim();
    if (!q) return menu;
    return menu.filter((m) => m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  }, [menu, menuSearch]);

  const addDraftItem = (item) => {
    setDraftItems((prev) => {
      const found = prev.find((p) => p.menuItemId === item._id);
      if (found) {
        return prev.map((p) => (p.menuItemId === item._id ? { ...p, qty: p.qty + 1 } : p));
      }
      return [...prev, { menuItemId: item._id, name: item.name, price: item.price, qty: 1, note: '' }];
    });
  };

  const updateDraftQty = (menuItemId, qty) => {
    if (qty <= 0) {
      setDraftItems((prev) => prev.filter((p) => p.menuItemId !== menuItemId));
      return;
    }
    setDraftItems((prev) => prev.map((p) => (p.menuItemId === menuItemId ? { ...p, qty } : p)));
  };

  const resetComposer = () => {
    setEditingOrderId(null);
    setTableId('');
    setCustomerName('');
    setInstructions('');
    setDraftItems([]);
  };

  const startEditOrder = (order) => {
    setEditingOrderId(order._id);
    setTableId(order.tableId?._id || order.tableId);
    setCustomerName(order.customerName || '');
    setInstructions(order.specialInstructions || '');
    setDraftItems(
      order.items.map((i) => ({
        menuItemId: i.menuItemId,
        name: i.name,
        price: i.price,
        qty: i.qty,
        note: i.note || '',
      }))
    );
    setTab('pos');
  };

  const submitOrder = async (e) => {
    e.preventDefault();
    if (!tableId || draftItems.length === 0) {
      toast.warning('Select a table and add at least one food item');
      return;
    }
    try {
      if (editingOrderId) {
        await api.patch(`/orders/${editingOrderId}/items`, {
          items: draftItems.map(({ menuItemId, qty, note }) => ({ menuItemId, qty, note })),
          specialInstructions: instructions,
        });
        toast.success('Order items updated & synced to kitchen');
      } else {
        const res = await api.post('/orders', {
          tableId,
          customerName: customerName.trim() || 'Walk-in Guest',
          specialInstructions: instructions,
          orderType: 'dine-in',
          items: draftItems.map(({ menuItemId, qty, note }) => ({ menuItemId, qty, note })),
        });
        toast.success(`Order ${res.data.order.orderNumber} & KOT ${res.data.kot.kotNumber} created`);
      }
      resetComposer();
      loadAll();
      setTab('orders');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit order');
    }
  };

  const updateTableStatus = async (id, status) => {
    try {
      await api.patch(`/tables/${id}/status`, { status });
      toast.success(`Table marked ${status}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update table');
    }
  };

  const updateOrderStatus = async (orderId, status) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      toast.success(`Order marked ${status}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Status update failed');
    }
  };

  const handleGenerateBill = async (order) => {
    try {
      const discountAmount = Number(discountMap[order._id] || 0);
      const res = await api.post('/bills', { orderId: order._id, discountAmount });
      toast.success(`Bill ${res.data.billNumber} generated`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Bill generation failed');
    }
  };

  const handleRecordPayment = async (order) => {
    const bill = order.billId;
    if (!bill) return;
    const paymentMethod = payMethodMap[order._id] || 'Cash';
    try {
      const res = await api.post(`/bills/${bill._id}/pay`, { paymentMethod, completeOrder: true });
      toast.success(`Payment recorded via ${paymentMethod}`);
      setReceiptBill(res.data.bill);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment recording failed');
    }
  };

  const draftSubtotal = draftItems.reduce((s, i) => s + i.price * i.qty, 0);

  return (
    <div className="dash-shell">
      <aside className="dash-sidebar">
        <div style={{ padding: '0.5rem 0.6rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <strong style={{ display: 'block' }}>Waiter POS</strong>
          <small style={{ color: 'rgba(255,255,255,0.68)' }}>{user?.name}</small>
        </div>
        <button type="button" className={`dash-nav-btn ${tab === 'tables' ? 'active' : ''}`} onClick={() => setTab('tables')}>
          <Utensils size={16} /> Tables Floor
        </button>
        <button type="button" className={`dash-nav-btn ${tab === 'pos' ? 'active' : ''}`} onClick={() => setTab('pos')}>
          <Plus size={16} /> {editingOrderId ? 'Edit Order' : 'Create Order'}
        </button>
        <button type="button" className={`dash-nav-btn ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <ClipboardList size={16} /> Active Orders & Bills
        </button>
      </aside>

      <section className="dash-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Waiter Operations</h1>
            <p className="muted">Manage assigned tables, take dine-in orders, track KOTs, and settle bills.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {tab === 'tables' && (
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={showOnlyAssigned}
                  onChange={(e) => setShowOnlyAssigned(e.target.checked)}
                />
                Show only my assigned tables
              </label>
              <span className="muted">
                Available: {tables.filter((t) => t.status === 'available').length} / {tables.length}
              </span>
            </div>

            <div className="grid-4">
              {visibleTables.map((t) => {
                const isMine = String(t.assignedWaiterId?._id || t.assignedWaiterId) === String(user?._id);
                return (
                  <div className="card" key={t._id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <h3>Table #{t.tableNumber}</h3>
                      <span className={`badge badge-${t.status}`}>{t.status}</span>
                    </div>
                    <p className="muted" style={{ fontSize: '0.84rem', marginBottom: '0.75rem' }}>
                      {t.location} · {t.capacity} seats
                      <br />
                      Waiter: {t.assignedWaiterId?.name || 'Unassigned'} {isMine ? '(You)' : ''}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setEditingOrderId(null);
                          setTableId(t._id);
                          setTab('pos');
                        }}
                      >
                        New Order
                      </button>
                      <select
                        className="select"
                        style={{ width: 'auto', padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                        value={t.status}
                        onChange={(e) => updateTableStatus(t._id, e.target.value)}
                      >
                        <option value="available">Available</option>
                        <option value="occupied">Occupied</option>
                        <option value="reserved">Reserved</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === 'pos' && (
          <section className="menu-layout">
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                <h3>Select Menu Items</h3>
                <input
                  className="input"
                  style={{ maxWidth: 260 }}
                  placeholder="Search menu..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                />
              </div>
              <div className="grid-3">
                {filteredMenu.map((item) => (
                  <button
                    type="button"
                    key={item._id}
                    className="card"
                    style={{ textAlign: 'left', cursor: 'pointer', padding: '0.85rem', boxShadow: 'none' }}
                    onClick={() => addDraftItem(item)}
                  >
                    <span className="badge badge-info" style={{ marginBottom: '0.35rem' }}>{item.category}</span>
                    <strong style={{ display: 'block', marginBottom: '0.2rem' }}>{item.name}</strong>
                    <span style={{ color: 'var(--primary)', fontWeight: 700 }}>{money(item.price)}</span>
                  </button>
                ))}
              </div>
            </div>

            <form className="card form-stack" onSubmit={submitOrder}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3>{editingOrderId ? 'Modify Active Order' : 'New Table Order / KOT'}</h3>
                {editingOrderId && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={resetComposer}>
                    New Instead
                  </button>
                )}
              </div>

              <div className="field">
                <label>Table</label>
                <select
                  className="select"
                  required
                  disabled={Boolean(editingOrderId)}
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                >
                  <option value="">Select Table</option>
                  {tables.map((t) => (
                    <option key={t._id} value={t._id}>
                      Table #{t.tableNumber} ({t.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Guest Name</label>
                <input
                  className="input"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="field">
                <label>Special Kitchen Instructions</label>
                <input
                  className="input"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="No garlic, extra crisp..."
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {draftItems.map((d) => (
                  <div key={d.menuItemId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.4rem' }}>
                    <div>
                      <strong style={{ fontSize: '0.86rem' }}>{d.name}</strong>
                      <div className="muted" style={{ fontSize: '0.78rem' }}>{money(d.price)} each</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateDraftQty(d.menuItemId, d.qty - 1)}>
                        <Minus size={12} />
                      </button>
                      <span>{d.qty}</span>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateDraftQty(d.menuItemId, d.qty + 1)}>
                        <Plus size={12} />
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => updateDraftQty(d.menuItemId, 0)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                {draftItems.length === 0 && <p className="muted">Tap dishes on the left to add them.</p>}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                <span>Items Subtotal</span>
                <span>{money(draftSubtotal)}</span>
              </div>

              <button type="submit" className="btn btn-primary">
                {editingOrderId ? 'Update Order & KOT' : 'Place Order & Send KOT'}
              </button>
            </form>
          </section>
        )}

        {tab === 'orders' && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {orders.length === 0 ? (
              <div className="card muted">No orders recorded yet.</div>
            ) : (
              orders.map((order) => {
                const bill = order.billId;
                return (
                  <div className="card" key={order._id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '0.6rem' }}>
                      <div>
                        <strong>{order.orderNumber}</strong> · Table #{order.tableNumber} · {order.customerName}
                        <div className="muted" style={{ fontSize: '0.82rem' }}>
                          {new Date(order.createdAt).toLocaleString()} · {order.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
                        </div>
                        {order.specialInstructions && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--warning)' }}>
                            Note: {order.specialInstructions}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className={`badge badge-${order.status.toLowerCase()}`}>{order.status}</span>
                        <strong>{money(order.totalAmount)}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                      {!order.isBilled && !['Completed', 'Cancelled'].includes(order.status) && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEditOrder(order)}>
                          Edit Items
                        </button>
                      )}
                      {order.status === 'Ready' && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => updateOrderStatus(order._id, 'Served')}>
                          <CheckCircle size={14} /> Mark Served
                        </button>
                      )}
                      {order.status === 'Served' && !order.isBilled && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateOrderStatus(order._id, 'Completed')}>
                          Complete Order
                        </button>
                      )}
                      {!['Completed', 'Cancelled'].includes(order.status) && !order.isBilled && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelOrderTarget(order)}>
                          Cancel Order
                        </button>
                      )}

                      {!bill && order.status !== 'Cancelled' && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto' }}>
                          <input
                            className="input"
                            type="number"
                            min={0}
                            style={{ width: 110, padding: '0.35rem 0.55rem' }}
                            placeholder="Discount ₹"
                            value={discountMap[order._id] || ''}
                            onChange={(e) => setDiscountMap({ ...discountMap, [order._id]: e.target.value })}
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleGenerateBill(order)}>
                            <Receipt size={14} /> Generate Bill
                          </button>
                        </div>
                      )}

                      {bill && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
                          <span className={`badge badge-${bill.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`}>
                            {bill.billNumber} · {bill.paymentStatus}
                          </span>
                          {bill.paymentStatus === 'pending' && (
                            <>
                              <select
                                className="select"
                                style={{ width: 145, padding: '0.35rem 0.55rem' }}
                                value={payMethodMap[order._id] || 'Cash'}
                                onChange={(e) => setPayMethodMap({ ...payMethodMap, [order._id]: e.target.value })}
                              >
                                <option value="Cash">Cash</option>
                                <option value="UPI">UPI (Test Mode)</option>
                                <option value="Card">Card (Test Mode)</option>
                              </select>
                              <button type="button" className="btn btn-success btn-sm" onClick={() => handleRecordPayment(order)}>
                                <CreditCard size={14} /> Record Payment
                              </button>
                            </>
                          )}
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceiptBill(bill)}>
                            <Receipt size={14} /> Receipt
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}
      </section>

      <ReceiptModal bill={receiptBill} onClose={() => setReceiptBill(null)} />
      <ConfirmDialog
        open={Boolean(cancelOrderTarget)}
        title="Cancel Order"
        message={`Cancel order ${cancelOrderTarget?.orderNumber} for Table #${cancelOrderTarget?.tableNumber}?`}
        confirmLabel="Cancel Order"
        onConfirm={async () => {
          await updateOrderStatus(cancelOrderTarget._id, 'Cancelled');
          setCancelOrderTarget(null);
        }}
        onCancel={() => setCancelOrderTarget(null)}
      />
    </div>
  );
}
