import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { CreditCard, Receipt, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import { useAuth } from '../context/contexts';
import ReceiptModal from '../components/ReceiptModal';
import { money } from '../utils/format';

const FLOW_STEPS = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Served', 'Completed'];

export default function OrderTrackingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [orderQuery, setOrderQuery] = useState(searchParams.get('order') || '');
  const [tracked, setTracked] = useState(null);
  const [history, setHistory] = useState([]);
  const [receiptBill, setReceiptBill] = useState(null);
  const [payMethod, setPayMethod] = useState('UPI');
  const [paying, setPaying] = useState(false);

  const fetchOrder = useCallback(async (orderNum) => {
    if (!orderNum) return;
    try {
      const res = await api.get(`/orders/track/${encodeURIComponent(orderNum.trim())}`);
      setTracked(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Order not found');
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get('/orders');
      setHistory(res.data || []);
    } catch {
      // Ignore if guest
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    const paramOrder = searchParams.get('order');
    if (paramOrder) {
      api
        .get(`/orders/track/${encodeURIComponent(paramOrder.trim())}`)
        .then((res) => {
          if (active) setTracked(res.data);
        })
        .catch(() => {});
    }
    if (user) {
      api
        .get('/orders')
        .then((res) => {
          if (active) setHistory(res.data || []);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [searchParams, user]);

  useEffect(() => {
    socket.connect();
    const handleUpdate = (updated) => {
      if (tracked?.order && updated?.orderNumber === tracked.order.orderNumber) {
        fetchOrder(tracked.order.orderNumber);
      }
      fetchHistory();
    };
    socket.on('order:updated', handleUpdate);
    socket.on('bill:generated', () => {
      if (tracked?.order) fetchOrder(tracked.order.orderNumber);
      fetchHistory();
    });
    socket.on('bill:paid', () => {
      if (tracked?.order) fetchOrder(tracked.order.orderNumber);
      fetchHistory();
    });
    return () => {
      socket.off('order:updated', handleUpdate);
      socket.off('bill:generated');
      socket.off('bill:paid');
    };
  }, [tracked, fetchOrder, fetchHistory]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!orderQuery.trim()) return;
    setSearchParams({ order: orderQuery.trim().toUpperCase() });
  };

  const handleTestPay = async () => {
    const bill = tracked?.order?.billId;
    if (!bill) return;
    setPaying(true);
    try {
      await api.post(`/bills/${bill._id}/pay`, {
        paymentMethod: payMethod,
        orderNumber: tracked.order.orderNumber,
      });
      toast.success(`Payment recorded (${payMethod}${payMethod !== 'Cash' ? ' - Test Mode' : ''})`);
      fetchOrder(tracked.order.orderNumber);
      fetchHistory();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const activeOrder = tracked?.order;
  const activeKot = tracked?.kot;
  const activeBill = activeOrder?.billId;
  const currentIdx = activeOrder ? FLOW_STEPS.indexOf(activeOrder.status) : -1;

  return (
    <div className="container page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Live Order Tracking & Bills</h1>
          <p className="muted">Watch kitchen preparation progress in real time and view your bill details.</p>
        </div>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ width: 240 }}
            placeholder="Order # (e.g. ORD-...)"
            value={orderQuery}
            onChange={(e) => setOrderQuery(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <Search size={15} /> Track
          </button>
        </form>
      </div>

      {activeOrder && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <div>
              <h3>
                {activeOrder.orderNumber} · Table #{activeOrder.tableNumber}
              </h3>
              <p className="muted">
                Guest: {activeOrder.customerName} {activeKot ? `· KOT: ${activeKot.kotNumber}` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <span className={`badge badge-${activeOrder.status.toLowerCase()}`}>
                {activeOrder.status}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fetchOrder(activeOrder.orderNumber)}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          {activeOrder.status === 'Cancelled' ? (
            <div className="alert alert-danger" style={{ margin: '1rem 0' }}>
              This order has been cancelled.
            </div>
          ) : (
            <div className="order-steps">
              {FLOW_STEPS.map((step, idx) => (
                <div
                  key={step}
                  className={`step-node ${
                    idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : ''
                  }`}
                >
                  {step}
                </div>
              ))}
            </div>
          )}

          <div className="grid-2">
            <div>
              <h4 style={{ marginBottom: '0.5rem' }}>Ordered Items</h4>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Qty</th>
                    <th>Price</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOrder.items.map((item, idx) => (
                    <tr key={idx}>
                      <td>
                        {item.name}
                        {item.note && <div className="muted" style={{ fontSize: '0.78rem' }}>Note: {item.note}</div>}
                      </td>
                      <td>{item.qty}</td>
                      <td>{money(item.price * item.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeOrder.specialInstructions && (
                <p className="muted" style={{ marginTop: '0.6rem' }}>
                  <strong>Kitchen Note:</strong> {activeOrder.specialInstructions}
                </p>
              )}
            </div>

            <div style={{ background: 'var(--surface-alt)', borderRadius: 12, padding: '1rem' }}>
              <h4 style={{ marginBottom: '0.65rem' }}>Order & Bill Summary</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <span>{money(activeOrder.subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>GST ({activeOrder.taxRate}%)</span>
                  <span>{money(activeOrder.taxAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Service Charge ({activeOrder.serviceChargeRate}%)</span>
                  <span>{money(activeOrder.serviceCharge)}</span>
                </div>
                {Number(activeOrder.discountAmount) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
                    <span>Discount</span>
                    <span>-{money(activeOrder.discountAmount)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.08rem', borderTop: '1px solid var(--border)', paddingTop: '0.45rem' }}>
                  <span>Total Payable</span>
                  <span>{money(activeOrder.totalAmount)}</span>
                </div>
              </div>

              {activeBill ? (
                <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <strong>{activeBill.billNumber}</strong>
                    <span className={`badge badge-${activeBill.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`}>
                      {activeBill.paymentStatus} ({activeBill.paymentMethod})
                    </span>
                  </div>

                  {activeBill.paymentStatus === 'pending' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      <div className="alert alert-warning" style={{ fontSize: '0.8rem' }}>
                        <ShieldAlert size={16} />
                        <span>
                          Test Payment Mode: Online UPI/Card payments simulate settlement without charging real funds.
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <select
                          className="select"
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value)}
                        >
                          <option value="UPI">UPI (Test Mode)</option>
                          <option value="Card">Card (Test Mode)</option>
                        </select>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={paying}
                          onClick={handleTestPay}
                        >
                          <CreditCard size={15} /> {paying ? 'Processing...' : 'Pay (Test Mode)'}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: '0.65rem' }}
                    onClick={() => setReceiptBill(activeBill)}
                  >
                    <Receipt size={14} /> View / Print Receipt
                  </button>
                </div>
              ) : (
                <p className="muted" style={{ marginTop: '0.85rem', fontSize: '0.84rem' }}>
                  Official bill will appear here once generated by your waiter.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginBottom: '0.85rem' }}>My Order History</h3>
        {!user ? (
          <p className="muted">Sign in as a customer to view all your past orders, or enter your Order # above to track a guest QR order.</p>
        ) : history.length === 0 ? (
          <p className="muted">No orders placed yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Table</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((o) => (
                  <tr key={o._id}>
                    <td><strong>{o.orderNumber}</strong></td>
                    <td>Table #{o.tableNumber}</td>
                    <td>{o.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</td>
                    <td>{money(o.totalAmount)}</td>
                    <td>
                      <span className={`badge badge-${o.status.toLowerCase()}`}>{o.status}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSearchParams({ order: o.orderNumber })}
                      >
                        Track / Bill
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReceiptModal bill={receiptBill} onClose={() => setReceiptBill(null)} />
    </div>
  );
}
