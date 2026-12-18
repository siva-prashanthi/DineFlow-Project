import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarDays,
  ClipboardList,
  FolderKanban,
  IndianRupee,
  LogOut,
  PackagePlus,
  Plus,
  QrCode,
  Radar,
  Receipt,
  RefreshCw,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import { useAuth } from '../context/contexts';
import ReceiptModal from '../components/ReceiptModal';
import { money } from '../utils/format';
import { getMenuImageUrl, handleMenuImageError } from '../utils/menuImages';
import ConfirmDialog from '../components/ConfirmDialog';
import FoodItemForm from '../components/FoodItemForm';

const DEFAULT_MENU_FORM = {
  name: '',
  category: 'Main Course',
  price: '',
  description: '',
  isAvailable: true,
  isVeg: true,
  prepTimeMinutes: 15,
  spiceLevel: 'Mild',
  imageUrl: '',
};

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [menu, setMenu] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [orders, setOrders] = useState([]);
  const [bills, setBills] = useState([]);
  const [payments, setPayments] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [users, setUsers] = useState([]);
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [trackingQuery, setTrackingQuery] = useState('');
  const [selectedTrackedOrder, setSelectedTrackedOrder] = useState(null);

  // Forms & modals
  const [menuForm, setMenuForm] = useState(DEFAULT_MENU_FORM);
  const [menuFile, setMenuFile] = useState(null);
  const [editingMenuId, setEditingMenuId] = useState(null);
  const [menuSaving, setMenuSaving] = useState(false);
  const [menuValidationError, setMenuValidationError] = useState('');
  const [foodModalOpen, setFoodModalOpen] = useState(false);

  const [catForm, setCatForm] = useState({ name: '', description: '', displayOrder: 0 });
  const [tableForm, setTableForm] = useState({ tableNumber: '', capacity: 4, location: 'Indoor', assignedWaiterId: '' });
  const [invForm, setInvForm] = useState({ itemName: '', category: 'Ingredients', quantity: '', unit: 'kg', reorderLevel: 5, costPerUnit: '', supplier: '' });
  const [staffForm, setStaffForm] = useState({ name: '', email: '', phone: '', role: 'waiter', password: '' });

  const [qrModalTable, setQrModalTable] = useState(null);
  const [receiptBill, setReceiptBill] = useState(null);
  const [adjustItem, setAdjustItem] = useState(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);

      const [ov, m, c, t, r, o, b, p, inv, u] = await Promise.all([
        api.get(`/admin/overview?${qs.toString()}`),
        api.get('/menu'),
        api.get('/categories?includeInactive=true'),
        api.get('/tables'),
        api.get('/reservations'),
        api.get('/orders'),
        api.get('/bills'),
        api.get('/bills/payments/history'),
        api.get('/inventory'),
        api.get('/admin/users'),
      ]);
      setOverview(ov.data);
      setMenu(m.data || []);
      setCategories(c.data || []);
      setTables(t.data || []);
      setReservations(r.data || []);
      setOrders(o.data || []);
      setBills(b.data || []);
      setPayments(p.data || []);
      setInventory(inv.data || []);
      setUsers(u.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load admin data');
    }
  }, [startDate, endDate]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);

    Promise.all([
      api.get(`/admin/overview?${qs.toString()}`),
      api.get('/menu'),
      api.get('/categories?includeInactive=true'),
      api.get('/tables'),
      api.get('/reservations'),
      api.get('/orders'),
      api.get('/bills'),
      api.get('/bills/payments/history'),
      api.get('/inventory'),
      api.get('/admin/users'),
    ])
      .then(([ov, m, c, t, r, o, b, p, inv, u]) => {
        if (!active) return;
        setOverview(ov.data);
        setMenu(m.data || []);
        setCategories(c.data || []);
        setTables(t.data || []);
        setReservations(r.data || []);
        setOrders(o.data || []);
        setBills(b.data || []);
        setPayments(p.data || []);
        setInventory(inv.data || []);
        setUsers(u.data || []);
      })
      .catch((err) => {
        if (active) toast.error(err.response?.data?.message || 'Failed to load admin data');
      });

    const onSocketChange = () => {
      if (active) loadAll();
    };
    socket.connect();
    socket.emit('join:role', 'admin');
    socket.on('order:new', onSocketChange);
    socket.on('order:updated', onSocketChange);
    socket.on('bill:generated', onSocketChange);
    socket.on('bill:paid', onSocketChange);

    return () => {
      active = false;
      socket.off('order:new', onSocketChange);
      socket.off('order:updated', onSocketChange);
      socket.off('bill:generated', onSocketChange);
      socket.off('bill:paid', onSocketChange);
    };
  }, [startDate, endDate, loadAll]);

  const updateAdminOrderStatus = async (orderId, status) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      toast.success(`Order status updated to ${status}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update order status');
    }
  };

  const waiters = users.filter((u) => u.role === 'waiter');

  const resetMenuEditor = () => {
    setEditingMenuId(null);
    setMenuForm({
      ...DEFAULT_MENU_FORM,
      category: categories[0]?.name || 'Main Course',
    });
    setMenuFile(null);
    setMenuValidationError('');
  };

  const openAddFoodModal = () => {
    resetMenuEditor();
    setFoodModalOpen(true);
  };

  // Menu CRUD
  const saveMenu = async (e) => {
    e.preventDefault();
    setMenuValidationError('');

    const trimmedName = String(menuForm.name || '').trim();
    const trimmedCategory = String(menuForm.category || '').trim();
    const trimmedDescription = String(menuForm.description || '').trim();
    const parsedPrice = Number(menuForm.price);
    const parsedPrep = Number(menuForm.prepTimeMinutes);

    if (!trimmedName) {
      setMenuValidationError('Food item name is required.');
      return;
    }
    if (!trimmedCategory) {
      setMenuValidationError('Food category is required.');
      return;
    }
    if (menuForm.price === '' || menuForm.price === null || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setMenuValidationError('Please enter a valid price (₹0 or higher).');
      return;
    }
    if (!trimmedDescription) {
      setMenuValidationError('Food description is required.');
      return;
    }
    if (Number.isNaN(parsedPrep) || parsedPrep < 1) {
      setMenuValidationError('Prep time must be at least 1 minute.');
      return;
    }
    if (menuFile) {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      if (!allowed.includes(menuFile.type)) {
        setMenuValidationError('Please upload a JPG, PNG, WEBP, or GIF image.');
        return;
      }
      if (menuFile.size > 5 * 1024 * 1024) {
        setMenuValidationError('Uploaded image must be 5MB or smaller.');
        return;
      }
    }

    setMenuSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', trimmedName);
      fd.append('category', trimmedCategory);
      fd.append('price', String(parsedPrice));
      fd.append('description', trimmedDescription);
      fd.append('isAvailable', String(Boolean(menuForm.isAvailable)));
      fd.append('isVeg', String(Boolean(menuForm.isVeg)));
      fd.append('prepTimeMinutes', String(parsedPrep));
      fd.append('spiceLevel', menuForm.spiceLevel || 'Mild');
      fd.append('imageUrl', String(menuForm.imageUrl || '').trim());
      if (menuFile) fd.append('image', menuFile);

      if (editingMenuId) {
        await api.put(`/menu/${editingMenuId}`, fd);
        toast.success('Food item updated');
      } else {
        await api.post('/menu', fd);
        toast.success('New food item added to menu');
      }
      resetMenuEditor();
      setFoodModalOpen(false);
      loadAll();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save dish';
      setMenuValidationError(msg);
      toast.error(msg);
    } finally {
      setMenuSaving(false);
    }
  };

  const toggleMenuAvailability = async (item) => {
    try {
      const nextState = !item.isAvailable;
      await api.patch(`/menu/${item._id}/availability`, { isAvailable: nextState });
      toast.success(`${item.name} marked ${nextState ? 'Available' : 'Unavailable'}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update availability');
    }
  };

  // Category CRUD
  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      await api.post('/categories', catForm);
      toast.success('Category added');
      setCatForm({ name: '', description: '', displayOrder: 0 });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add category');
    }
  };

  // Table CRUD
  const saveTable = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tables', {
        ...tableForm,
        tableNumber: Number(tableForm.tableNumber),
        capacity: Number(tableForm.capacity),
        assignedWaiterId: tableForm.assignedWaiterId || null,
      });
      toast.success('Table created with QR code');
      setTableForm({ tableNumber: '', capacity: 4, location: 'Indoor', assignedWaiterId: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create table');
    }
  };

  // Inventory CRUD
  const saveInventory = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory', invForm);
      toast.success('Inventory item added');
      setInvForm({ itemName: '', category: 'Ingredients', quantity: '', unit: 'kg', reorderLevel: 5, costPerUnit: '', supplier: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add stock item');
    }
  };

  const submitStockAdjust = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/inventory/${adjustItem._id}/adjust`, {
        delta: Number(adjustDelta),
        reason: adjustReason,
      });
      toast.success('Inventory stock updated');
      setAdjustItem(null);
      setAdjustDelta('');
      setAdjustReason('');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid stock adjustment');
    }
  };

  // Staff CRUD
  const saveStaff = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/users', staffForm);
      toast.success('Staff account created');
      setStaffForm({ name: '', email: '', phone: '', role: 'waiter', password: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create user');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(confirmDelete.url);
      toast.success(confirmDelete.successMsg);
      setConfirmDelete(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const maxDailySales = Math.max(1, ...(overview?.dailySales || []).map((d) => d.sales));
  const TRACKING_STEPS = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Served', 'Completed'];

  const handleAdminLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const filteredUsers = users.filter((u) => (userRoleFilter === 'all' ? true : u.role === userRoleFilter));
  const trackedOrdersList = orders.filter((o) => {
    const q = trackingQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(o.orderNumber || '').toLowerCase().includes(q) ||
      String(o.customerName || '').toLowerCase().includes(q) ||
      String(o.tableNumber || '').includes(q)
    );
  });
  const activeTracked = selectedTrackedOrder
    ? orders.find((o) => o._id === selectedTrackedOrder._id) || selectedTrackedOrder
    : trackedOrdersList[0] || null;

  return (
    <div className="dash-shell">
      <aside className="dash-sidebar">
        <div style={{ padding: '0.5rem 0.6rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <strong style={{ display: 'block' }}>Admin Suite</strong>
          <small style={{ color: 'rgba(255,255,255,0.68)' }}>{user?.name || 'Administrator'}</small>
        </div>
        {[
          ['overview', 'Dashboard', BarChart3],
          ['menu', 'Menu Management', UtensilsCrossed],
          ['categories', 'Food Categories', FolderKanban],
          ['reservations', 'Reservations', CalendarDays],
          ['tables', 'Table Management', QrCode],
          ['orders', 'Orders & Billing', Receipt],
          ['tracking', 'Order Tracking', Radar],
          ['users', 'Customer Details', Users],
          ['inventory', 'Inventory Management', Boxes],
        ].map(([key, label, Icon]) => (
          <button key={key} type="button" className={`dash-nav-btn ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
            <Icon size={16} /> {label}
          </button>
        ))}
        <button
          type="button"
          className="dash-nav-btn"
          style={{ marginTop: 'auto', color: '#fecaca' }}
          onClick={handleAdminLogout}
        >
          <LogOut size={16} /> Logout
        </button>
      </aside>

      <section className="dash-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Restaurant Administration</h1>
            <p className="muted">Full operational visibility, CRUD controls, QR management, and sales analytics.</p>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={openAddFoodModal}>
              <Plus size={15} /> Add Food Item
            </button>
            <button type="button" className="btn btn-secondary" onClick={loadAll}>
              <RefreshCw size={15} /> Refresh Data
            </button>
          </div>
        </div>

        {tab === 'overview' && overview && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
              <div className="field" style={{ minWidth: 160 }}>
                <label>From Date</label>
                <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="field" style={{ minWidth: 160 }}>
                <label>To Date</label>
                <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
              {(startDate || endDate) && (
                <button type="button" className="btn btn-secondary" onClick={() => { setStartDate(''); setEndDate(''); }}>
                  Reset Filter
                </button>
              )}
            </div>

            <div className="grid-4">
              <div className="stat-card"><div><span className="muted">Total Revenue</span><strong className="stat-value">{money(overview.totalRevenue)}</strong></div><span className="stat-icon"><IndianRupee size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Today&apos;s Sales</span><strong className="stat-value">{money(overview.todaySales)}</strong></div><span className="stat-icon"><Receipt size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Total Orders</span><strong className="stat-value">{overview.totalOrders}</strong></div><span className="stat-icon"><ClipboardList size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Pending Orders</span><strong className="stat-value">{overview.pendingOrders}</strong></div><span className="stat-icon"><UtensilsCrossed size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Available Tables</span><strong className="stat-value">{overview.availableTables} / {overview.totalTables}</strong></div><span className="stat-icon"><QrCode size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Pending Reservations</span><strong className="stat-value">{overview.pendingReservations}</strong></div><span className="stat-icon"><CalendarDays size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Total Customers</span><strong className="stat-value">{overview.totalCustomers}</strong></div><span className="stat-icon"><Users size={20} /></span></div>
              <div className="stat-card"><div><span className="muted">Low-Stock Alerts</span><strong className="stat-value">{overview.lowStockItems}</strong></div><span className="stat-icon"><AlertTriangle size={20} /></span></div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 style={{ marginBottom: '0.85rem' }}>Daily Sales Trend</h3>
                {overview.dailySales.length === 0 ? (
                  <p className="muted">No paid bills in selected period yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {overview.dailySales.map((d) => (
                      <div key={d._id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                          <span>{d._id} ({d.bills} bills)</span>
                          <strong>{money(d.sales)}</strong>
                        </div>
                        <div style={{ height: 8, background: 'var(--surface-alt)', borderRadius: 99, overflow: 'hidden', marginTop: 4 }}>
                          <div style={{ height: '100%', width: `${Math.round((d.sales / maxDailySales) * 100)}%`, background: 'var(--primary)' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card">
                <h3 style={{ marginBottom: '0.85rem' }}>Popular Food Items</h3>
                {overview.popularItems.length === 0 ? (
                  <p className="muted">No order items recorded yet.</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr><th>Dish</th><th>Qty Sold</th><th>Revenue</th></tr>
                    </thead>
                    <tbody>
                      {overview.popularItems.map((p) => (
                        <tr key={p._id}><td><strong>{p._id}</strong></td><td>{p.totalQty}</td><td>{money(p.revenue)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>
        )}

        {tab === 'menu' && (
          <section className="grid-2">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <FoodItemForm
                title={editingMenuId ? 'Edit Food Item' : 'Add Menu Dish'}
                form={menuForm}
                setForm={setMenuForm}
                file={menuFile}
                setFile={setMenuFile}
                categories={categories}
                editingId={editingMenuId}
                saving={menuSaving}
                validationError={menuValidationError}
                onSubmit={saveMenu}
                onCancel={editingMenuId ? resetMenuEditor : null}
              />

              <form className="card form-stack" onSubmit={saveCategory}>
                <h3>Add Category</h3>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input className="input" required placeholder="Category name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
                  <button type="submit" className="btn btn-primary">Add</button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {categories.map((c) => (
                    <span key={c._id} className="badge badge-info">
                      {c.name}
                      <button
                        type="button"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit', fontWeight: 800 }}
                        onClick={() => setConfirmDelete({ url: `/categories/${c._id}`, successMsg: 'Category deleted', label: c.name })}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </form>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                <h3>Menu Catalog ({menu.length})</h3>
                <button type="button" className="btn btn-primary btn-sm" onClick={openAddFoodModal}>
                  <Plus size={14} /> Add Food Item
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {menu.map((item) => (
                  <div key={item._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <img
                        src={getMenuImageUrl(item)}
                        alt={item.name}
                        style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }}
                        onError={(e) => handleMenuImageError(e, item)}
                      />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <strong>{item.name}</strong>
                          <span className={`badge ${item.isAvailable !== false ? 'badge-available' : 'badge-danger'}`}>
                            {item.isAvailable !== false ? 'Available' : 'Unavailable'}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>{item.category} · {money(item.price)}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => toggleMenuAvailability(item)}
                      >
                        {item.isAvailable !== false ? 'Mark Unavailable' : 'Mark Available'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditingMenuId(item._id);
                          setMenuFile(null);
                          setMenuValidationError('');
                          setMenuForm({
                            name: item.name,
                            category: item.category,
                            price: item.price,
                            description: item.description || '',
                            isAvailable: item.isAvailable !== false,
                            isVeg: Boolean(item.isVeg),
                            prepTimeMinutes: item.prepTimeMinutes || 15,
                            spiceLevel: item.spiceLevel || 'Mild',
                            imageUrl: item.imageUrl || '',
                          });
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete({ url: `/menu/${item._id}`, successMsg: 'Dish deleted', label: item.name })}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === 'categories' && (
          <section className="split-wide">
            <form className="card form-stack" onSubmit={saveCategory}>
              <h3>Add Food Category</h3>
              <div className="field">
                <label>Category Name *</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. Beverages"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Description</label>
                <input
                  className="input"
                  placeholder="Short description"
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Display Order</label>
                <input
                  className="input"
                  type="number"
                  value={catForm.displayOrder}
                  onChange={(e) => setCatForm({ ...catForm, displayOrder: Number(e.target.value) })}
                />
              </div>
              <button type="submit" className="btn btn-primary">Add Category</button>
            </form>

            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>Food Categories ({categories.length})</h3>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Name</th><th>Slug</th><th>Description</th><th>Order</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {categories.map((c) => (
                      <tr key={c._id}>
                        <td><strong>{c.name}</strong></td>
                        <td>{c.slug}</td>
                        <td>{c.description || '—'}</td>
                        <td>{c.displayOrder ?? 0}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirmDelete({ url: `/categories/${c._id}`, successMsg: 'Category deleted', label: c.name })}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {categories.length === 0 && (
                      <tr><td colSpan={5} className="muted">No categories yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {tab === 'tracking' && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ maxWidth: 320 }}
                placeholder="Filter by Order #, Guest Name, or Table #"
                value={trackingQuery}
                onChange={(e) => setTrackingQuery(e.target.value)}
              />
              <Link to={activeTracked ? `/track?order=${encodeURIComponent(activeTracked.orderNumber)}` : '/track'} className="btn btn-secondary btn-sm">
                <Radar size={14} /> Open Full Live Tracker Page
              </Link>
            </div>

            {activeTracked && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <h3>{activeTracked.orderNumber} · Table #{activeTracked.tableNumber}</h3>
                    <p className="muted">Guest: {activeTracked.customerName} · {new Date(activeTracked.createdAt).toLocaleString()}</p>
                  </div>
                  <span className={`badge badge-${activeTracked.status.toLowerCase()}`}>{activeTracked.status}</span>
                </div>
                {activeTracked.status === 'Cancelled' ? (
                  <div className="alert alert-danger" style={{ marginTop: '0.9rem' }}>This order has been cancelled.</div>
                ) : (
                  <div className="order-steps">
                    {TRACKING_STEPS.map((step, idx) => {
                      const curIdx = TRACKING_STEPS.indexOf(activeTracked.status);
                      return (
                        <div key={step} className={`step-node ${idx < curIdx ? 'done' : idx === curIdx ? 'current' : ''}`}>
                          {step}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="muted">Advance status:</span>
                  <select
                    className="select"
                    style={{ width: 'auto', padding: '0.35rem 0.6rem' }}
                    value={activeTracked.status}
                    onChange={(e) => updateAdminOrderStatus(activeTracked._id, e.target.value)}
                  >
                    {['Pending', 'Accepted', 'Preparing', 'Ready', 'Served', 'Completed', 'Cancelled'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="card table-wrap">
              <h3 style={{ marginBottom: '0.85rem' }}>All Orders Tracking Queue ({trackedOrdersList.length})</h3>
              <table className="data-table">
                <thead>
                  <tr><th>Order #</th><th>Table</th><th>Guest</th><th>Items</th><th>Status</th><th>Inspect</th></tr>
                </thead>
                <tbody>
                  {trackedOrdersList.map((o) => (
                    <tr key={o._id}>
                      <td><strong>{o.orderNumber}</strong></td>
                      <td>Table #{o.tableNumber}</td>
                      <td>{o.customerName}</td>
                      <td>{o.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</td>
                      <td><span className={`badge badge-${o.status.toLowerCase()}`}>{o.status}</span></td>
                      <td>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedTrackedOrder(o)}>
                          Track Progress
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'tables' && (
          <section className="grid-2">
            <form className="card form-stack" onSubmit={saveTable}>
              <h3>Add Dining Table & Generate QR</h3>
              <div className="grid-2">
                <div className="field"><label>Table Number</label><input className="input" type="number" min={1} required value={tableForm.tableNumber} onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })} /></div>
                <div className="field"><label>Seats Capacity</label><input className="input" type="number" min={1} required value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })} /></div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>Location</label>
                  <select className="select" value={tableForm.location} onChange={(e) => setTableForm({ ...tableForm, location: e.target.value })}>
                    <option>Indoor</option><option>Window</option><option>Patio</option><option>VIP Lounge</option>
                  </select>
                </div>
                <div className="field">
                  <label>Assign Waiter</label>
                  <select className="select" value={tableForm.assignedWaiterId} onChange={(e) => setTableForm({ ...tableForm, assignedWaiterId: e.target.value })}>
                    <option value="">Unassigned</option>
                    {waiters.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-primary">Create Table & QR</button>
            </form>

            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>Restaurant Tables ({tables.length})</h3>
              <div className="grid-2">
                {tables.map((t) => (
                  <div key={t._id} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>Table #{t.tableNumber}</strong>
                      <span className={`badge badge-${t.status}`}>{t.status}</span>
                    </div>
                    <p className="muted" style={{ fontSize: '0.8rem', margin: '0.35rem 0 0.65rem' }}>
                      {t.location} · {t.capacity} seats · Waiter: {t.assignedWaiterId?.name || 'None'}
                    </p>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQrModalTable(t)}>
                        <QrCode size={13} /> View QR
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete({ url: `/tables/${t._id}`, successMsg: 'Table deleted', label: `Table #${t.tableNumber}` })}>
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === 'reservations' && (
          <section className="card table-wrap">
            <h3 style={{ marginBottom: '0.85rem' }}>All Reservations ({reservations.length})</h3>
            <table className="data-table">
              <thead>
                <tr><th>Code</th><th>Guest</th><th>Phone</th><th>Table</th><th>Date & Time</th><th>Guests</th><th>Status</th><th>Update</th></tr>
              </thead>
              <tbody>
                {reservations.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.reservationCode}</strong></td>
                    <td>{r.customerName}</td>
                    <td>{r.phone}</td>
                    <td>Table #{r.tableId?.tableNumber || '—'}</td>
                    <td>{r.date} · {r.timeSlot}</td>
                    <td>{r.partySize}</td>
                    <td><span className={`badge badge-${r.status}`}>{r.status}</span></td>
                    <td>
                      <select
                        className="select"
                        style={{ padding: '0.3rem 0.5rem', width: 'auto' }}
                        value={r.status}
                        onChange={async (e) => {
                          await api.patch(`/reservations/${r._id}/status`, { status: e.target.value });
                          toast.success('Reservation updated');
                          loadAll();
                        }}
                      >
                        <option value="booked">Booked</option>
                        <option value="seated">Seated</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {tab === 'orders' && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="card table-wrap">
              <h3 style={{ marginBottom: '0.85rem' }}>Orders & Bills ({orders.length})</h3>
              <table className="data-table">
                <thead>
                  <tr><th>Order #</th><th>Table</th><th>Guest</th><th>Total</th><th>Status</th><th>Update Status</th><th>Bill</th></tr>
                </thead>
                <tbody>
                  {orders.map((o) => {
                    const matchedBill = bills.find((b) => String(b.orderId) === String(o._id)) || o.billId;
                    return (
                      <tr key={o._id}>
                        <td><strong>{o.orderNumber}</strong></td>
                        <td>Table #{o.tableNumber}</td>
                        <td>{o.customerName}</td>
                        <td>{money(o.totalAmount)}</td>
                        <td><span className={`badge badge-${o.status.toLowerCase()}`}>{o.status}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            {o.status === 'Pending' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => updateAdminOrderStatus(o._id, 'Accepted')}
                              >
                                Accept
                              </button>
                            )}
                            <select
                              className="select"
                              aria-label={`Update status for ${o.orderNumber}`}
                              style={{ padding: '0.3rem 0.5rem', width: 'auto' }}
                              value={o.status}
                              onChange={(e) => updateAdminOrderStatus(o._id, e.target.value)}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Accepted">Accepted</option>
                              <option value="Preparing">Preparing</option>
                              <option value="Ready">Ready</option>
                              <option value="Served">Served</option>
                              <option value="Completed">Completed</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </div>
                        </td>
                        <td>
                          {matchedBill ? (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceiptBill(matchedBill)}>
                              {matchedBill.billNumber} ({matchedBill.paymentStatus})
                            </button>
                          ) : <span className="muted">Unbilled</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="card table-wrap">
              <h3 style={{ marginBottom: '0.85rem' }}>Payment History ({payments.length})</h3>
              <table className="data-table">
                <thead>
                  <tr><th>Transaction ID</th><th>Order #</th><th>Amount</th><th>Method</th><th>Mode</th><th>Date</th></tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p._id}>
                      <td><strong>{p.transactionId}</strong></td>
                      <td>{p.orderId?.orderNumber || '—'}</td>
                      <td>{money(p.amount)}</td>
                      <td>{p.method}</td>
                      <td><span className={`badge ${p.mode === 'test' ? 'badge-warning' : 'badge-paid'}`}>{p.mode}</span></td>
                      <td>{new Date(p.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'inventory' && (
          <section className="split-wide">
            <form className="card form-stack" onSubmit={saveInventory}>
              <h3><PackagePlus size={18} /> Add Inventory Stock Item</h3>
              <div className="field"><label>Ingredient / Supply Name</label><input className="input" required value={invForm.itemName} onChange={(e) => setInvForm({ ...invForm, itemName: e.target.value })} /></div>
              <div className="grid-2">
                <div className="field"><label>Quantity</label><input className="input" type="number" min={0} step="0.1" required value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })} /></div>
                <div className="field"><label>Unit</label><input className="input" required value={invForm.unit} onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })} placeholder="kg, liters, pcs" /></div>
              </div>
              <div className="grid-2">
                <div className="field"><label>Reorder Alert Level</label><input className="input" type="number" min={0} step="0.1" value={invForm.reorderLevel} onChange={(e) => setInvForm({ ...invForm, reorderLevel: e.target.value })} /></div>
                <div className="field"><label>Cost / Unit (₹)</label><input className="input" type="number" min={0} step="0.01" value={invForm.costPerUnit} onChange={(e) => setInvForm({ ...invForm, costPerUnit: e.target.value })} /></div>
              </div>
              <div className="field"><label>Supplier</label><input className="input" value={invForm.supplier} onChange={(e) => setInvForm({ ...invForm, supplier: e.target.value })} /></div>
              <button type="submit" className="btn btn-primary">Add Stock Item</button>
            </form>

            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>Inventory & Low-Stock Alerts ({inventory.length})</h3>
              <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Item</th><th>Stock</th><th>Reorder</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {inventory.map((i) => (
                    <tr key={i._id}>
                      <td><strong>{i.itemName}</strong><div className="muted" style={{ fontSize: '0.78rem' }}>{i.supplier || i.category}</div></td>
                      <td>{i.quantity} {i.unit}</td>
                      <td>{i.reorderLevel} {i.unit}</td>
                      <td>
                        <span className={`badge ${i.isLowStock ? 'badge-danger' : 'badge-available'}`}>
                          {i.isLowStock ? 'Low Stock' : 'Healthy'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdjustItem(i)}>Adjust</button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete({ url: `/inventory/${i._id}`, successMsg: 'Inventory item deleted', label: i.itemName })}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </section>
        )}

        {tab === 'users' && (
          <section className="split-wide">
            <form className="card form-stack" onSubmit={saveStaff}>
              <h3>Create Staff Account</h3>
              <div className="field"><label>Full Name</label><input className="input" required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} /></div>
              <div className="field"><label>Email</label><input className="input" type="email" required value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} /></div>
              <div className="grid-2">
                <div className="field"><label>Phone</label><input className="input" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} /></div>
                <div className="field">
                  <label>Role</label>
                  <select className="select" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}>
                    <option value="waiter">Waiter</option>
                    <option value="kitchen">Kitchen Staff</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
              </div>
              <div className="field"><label>Password (min 6 chars)</label><input className="input" type="password" minLength={6} required value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} /></div>
              <button type="submit" className="btn btn-primary">Create Staff Account</button>
            </form>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                <h3>Customer Details &amp; Staff ({filteredUsers.length})</h3>
                <div className="pill-tabs">
                  {[
                    ['all', 'All'],
                    ['customer', 'Customers'],
                    ['waiter', 'Waiters'],
                    ['kitchen', 'Kitchen'],
                    ['admin', 'Admins'],
                  ].map(([roleKey, label]) => (
                    <button
                      key={roleKey}
                      type="button"
                      className={`pill-tab ${userRoleFilter === roleKey ? 'active' : ''}`}
                      onClick={() => setUserRoleFilter(roleKey)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u._id}>
                      <td><strong>{u.name}</strong></td>
                      <td>{u.email}</td>
                      <td>{u.phone || '—'}</td>
                      <td><span className="badge badge-info">{u.role}</span></td>
                      <td><span className={`badge ${u.isActive ? 'badge-available' : 'badge-danger'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={async () => {
                              await api.put(`/admin/users/${u._id}`, { isActive: !u.isActive });
                              toast.success('Account status updated');
                              loadAll();
                            }}
                          >
                            {u.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete({ url: `/admin/users/${u._id}`, successMsg: 'User deleted', label: u.name })}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </section>
        )}
      </section>

      {qrModalTable && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ textAlign: 'center', maxWidth: 380 }}>
            <h3>Table #{qrModalTable.tableNumber} QR Code</h3>
            <p className="muted" style={{ marginBottom: '0.8rem' }}>
              Scan to open Digital Menu for Table #{qrModalTable.tableNumber}
            </p>
            {qrModalTable.qrCodeDataUrl && (
              <img src={qrModalTable.qrCodeDataUrl} alt={`QR Table ${qrModalTable.tableNumber}`} style={{ margin: '0 auto 0.9rem', width: 220 }} />
            )}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <a
                className="btn btn-primary btn-sm"
                href={`/menu?table=${qrModalTable.tableNumber}${qrModalTable.qrToken ? `&token=${qrModalTable.qrToken}` : ''}`}
                target="_blank"
                rel="noreferrer"
              >
                Open QR Menu
              </a>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  const res = await api.post(`/tables/${qrModalTable._id}/regenerate-qr`);
                  setQrModalTable(res.data.table);
                  toast.success('QR token regenerated');
                  loadAll();
                }}
              >
                Regenerate QR
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQrModalTable(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {adjustItem && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="modal-card form-stack" onSubmit={submitStockAdjust} style={{ maxWidth: 420 }}>
            <h3>Adjust Stock: {adjustItem.itemName}</h3>
            <p className="muted">Current stock: {adjustItem.quantity} {adjustItem.unit}</p>
            <div className="field">
              <label>Adjustment (+ to restock, - to deduct)</label>
              <input className="input" type="number" step="0.1" required value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} placeholder="e.g. 5 or -1.5" />
            </div>
            <div className="field">
              <label>Reason</label>
              <input className="input" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="Supplier delivery / Prep usage" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setAdjustItem(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Apply Adjustment</button>
            </div>
          </form>
        </div>
      )}

      {foodModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add New Food Item">
          <div className="modal-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h3>{editingMenuId ? 'Edit Food Item' : 'Add New Food Item'}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close food item modal"
                onClick={() => {
                  setFoodModalOpen(false);
                  resetMenuEditor();
                }}
              >
                <X size={16} />
              </button>
            </div>
            <FoodItemForm
              className="form-stack"
              form={menuForm}
              setForm={setMenuForm}
              file={menuFile}
              setFile={setMenuFile}
              categories={categories}
              editingId={editingMenuId}
              saving={menuSaving}
              validationError={menuValidationError}
              onSubmit={saveMenu}
              onCancel={() => {
                setFoodModalOpen(false);
                resetMenuEditor();
              }}
            />
          </div>
        </div>
      )}

      <ReceiptModal bill={receiptBill} onClose={() => setReceiptBill(null)} />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Confirm Deletion"
        message={`Delete "${confirmDelete?.label}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
