import { useState, type FormEvent } from 'react';
import type { CreateRoomTypePayload, RoomType } from '../../types/api';
import { toCents } from '../../utils/format';

interface Props {
  initial?: RoomType;
  submitting: boolean;
  onSubmit: (payload: CreateRoomTypePayload) => void;
  onCancel: () => void;
}

/** Create/edit form. Inventory and active flag are only editable on create (they have dedicated actions). */
export function RoomTypeForm({ initial, submitting, onSubmit, onCancel }: Props) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    capacity: String(initial?.capacity ?? 2),
    facilities: initial?.facilities.join(', ') ?? '',
    price: initial ? (initial.pricePerNightCents / 100).toFixed(2) : '',
    totalInventory: String(initial?.totalInventory ?? 1),
    imageUrl: initial?.imageUrl ?? '',
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      name: form.name.trim(),
      description: form.description.trim(),
      capacity: Number(form.capacity),
      facilities: form.facilities
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean),
      pricePerNightCents: toCents(form.price),
      totalInventory: Number(form.totalInventory),
      isActive: initial?.isActive ?? true,
      imageUrl: form.imageUrl.trim() || null,
    });
  };

  return (
    <form className="form-grid" onSubmit={submit}>
      <label>
        Name
        <input required minLength={2} value={form.name} onChange={set('name')} />
      </label>
      <label>
        Price per night
        <input type="number" required min={0} step="0.01" value={form.price} onChange={set('price')} />
      </label>
      <label>
        Capacity (guests per room)
        <input type="number" required min={1} max={20} value={form.capacity} onChange={set('capacity')} />
      </label>
      {!initial && (
        <label>
          Rooms in inventory
          <input type="number" required min={0} value={form.totalInventory} onChange={set('totalInventory')} />
        </label>
      )}
      <label className="full-row">
        Description
        <textarea required minLength={10} rows={3} value={form.description} onChange={set('description')} />
      </label>
      <label className="full-row">
        Facilities (comma separated)
        <input value={form.facilities} onChange={set('facilities')} placeholder="Wi-Fi, King bed, Balcony" />
      </label>
      <label className="full-row">
        Image URL (optional)
        <input type="url" value={form.imageUrl} onChange={set('imageUrl')} />
      </label>
      <div className="full-row actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
