import { useEffect, useMemo, useRef } from 'react';
import { getMenuImageUrl, handleMenuImageError } from '../utils/menuImages';

export default function FoodItemForm({
  form,
  setForm,
  file,
  setFile,
  categories,
  editingId,
  saving,
  validationError,
  onSubmit,
  onCancel,
  title,
  className = 'card form-stack',
}) {
  const fileInputRef = useRef(null);

  const filePreviewUrl = useMemo(() => {
    if (!file) return '';
    return URL.createObjectURL(file);
  }, [file]);

  useEffect(() => {
    return () => {
      if (filePreviewUrl) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

  useEffect(() => {
    if (!file && fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [file, editingId]);

  const previewSrc = filePreviewUrl || (form.imageUrl ? getMenuImageUrl(form) : '');

  return (
    <form className={className} onSubmit={onSubmit} noValidate>
      {title && <h3>{title}</h3>}

      {validationError && (
        <div className="alert alert-danger" style={{ fontSize: '0.84rem' }}>
          <span>{validationError}</span>
        </div>
      )}

      <div className="field">
        <label>Dish Name *</label>
        <input
          className="input"
          required
          placeholder="e.g., Truffle Mushroom Kulcha"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Category *</label>
          <select
            className="select"
            required
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            {categories.length === 0 && <option value="Main Course">Main Course</option>}
            {categories.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Price (₹) *</label>
          <input
            className="input"
            type="number"
            min={0}
            step="0.01"
            required
            placeholder="e.g., 240"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Availability *</label>
          <select
            className="select"
            value={form.isAvailable ? 'true' : 'false'}
            onChange={(e) => setForm({ ...form, isAvailable: e.target.value === 'true' })}
          >
            <option value="true">Available</option>
            <option value="false">Unavailable</option>
          </select>
        </div>

        <div className="field">
          <label>Spice Level</label>
          <select
            className="select"
            value={form.spiceLevel}
            onChange={(e) => setForm({ ...form, spiceLevel: e.target.value })}
          >
            <option>None</option>
            <option>Mild</option>
            <option>Medium</option>
            <option>Hot</option>
          </select>
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Prep Time (mins)</label>
          <input
            className="input"
            type="number"
            min={1}
            value={form.prepTimeMinutes}
            onChange={(e) => setForm({ ...form, prepTimeMinutes: e.target.value })}
          />
        </div>

        <div className="field" style={{ justifyContent: 'flex-end' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, paddingBottom: '0.55rem' }}>
            <input
              type="checkbox"
              checked={form.isVeg}
              onChange={(e) => setForm({ ...form, isVeg: e.target.checked })}
            />
            Vegetarian Dish
          </label>
        </div>
      </div>

      <div className="field">
        <label>Description *</label>
        <textarea
          className="textarea"
          rows={2}
          required
          placeholder="Describe ingredients, preparation, and flavor notes..."
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </div>

      <div className="field">
        <label>Upload Food Image (JPG, PNG, WEBP, GIF · max 5MB)</label>
        <input
          ref={fileInputRef}
          className="input"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
      </div>

      <div className="field">
        <label>Or Image URL (optional)</label>
        <input
          className="input"
          value={form.imageUrl}
          onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
          placeholder="/uploads/menu/..."
        />
      </div>

      {previewSrc && (
        <div className="field">
          <label>Image Preview</label>
          <img
            src={previewSrc}
            alt={form.name || 'Food preview'}
            style={{
              width: '100%',
              aspectRatio: '16 / 10',
              objectFit: 'cover',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--surface-alt)',
            }}
            onError={(e) => {
              if (!filePreviewUrl) handleMenuImageError(e, form);
            }}
          />
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : editingId ? 'Update Dish' : 'Save Food Item'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>
            {editingId ? 'Cancel Edit' : 'Cancel'}
          </button>
        )}
      </div>
    </form>
  );
}
