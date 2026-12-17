import { Printer, X } from 'lucide-react';
import { money } from '../utils/format';

export default function ReceiptModal({ bill, onClose }) {
  if (!bill) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card printable-receipt">
        <div
          className="no-print"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}
        >
          <h3>Official Restaurant Receipt</h3>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print Receipt
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div style={{ textAlign: 'center', borderBottom: '1px dashed var(--border)', paddingBottom: '0.85rem', marginBottom: '0.85rem' }}>
          <h2 style={{ fontFamily: 'var(--font-serif)' }}>DineFlow Bistro & Kitchen</h2>
          <p className="muted">142 Culinary Avenue · GSTIN: 29ABCDE1234F1Z5</p>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
            <strong>{bill.billNumber}</strong> · Order {bill.orderNumber} · Table #{bill.tableNumber}
          </p>
          <p className="muted" style={{ fontSize: '0.78rem' }}>
            Guest: {bill.customerName || 'Guest'} · {new Date(bill.createdAt).toLocaleString()}
          </p>
        </div>

        <table className="data-table" style={{ marginBottom: '0.9rem' }}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Rate</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {(bill.items || []).map((item, idx) => (
              <tr key={idx}>
                <td>{item.name}</td>
                <td>{item.qty}</td>
                <td>{money(item.price)}</td>
                <td>{money(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Subtotal</span>
            <span>{money(bill.subtotal)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>GST ({bill.taxRate}%)</span>
            <span>{money(bill.taxAmount)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Service Charge ({bill.serviceChargeRate}%)</span>
            <span>{money(bill.serviceCharge)}</span>
          </div>
          {Number(bill.discountAmount) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
              <span>Discount</span>
              <span>-{money(bill.discountAmount)}</span>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 800,
              fontSize: '1.1rem',
              borderTop: '1px solid var(--border)',
              paddingTop: '0.5rem',
              marginTop: '0.25rem',
            }}
          >
            <span>Final Payable</span>
            <span>{money(bill.totalAmount)}</span>
          </div>
        </div>

        <div
          style={{
            marginTop: '1rem',
            padding: '0.7rem',
            background: 'var(--surface-alt)',
            borderRadius: '10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.85rem',
          }}
        >
          <span>
            Payment: <strong>{bill.paymentMethod}</strong>
          </span>
          <span className={`badge badge-${bill.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`}>
            {bill.paymentStatus}
          </span>
        </div>
      </div>
    </div>
  );
}
