import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { staffApi } from '../../api/endpoints';
import { Drawer } from '../../components/Drawer';
import { Alert, EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { usePageParam } from '../../hooks/usePageParam';
import type { CreateRoomTypePayload, RoomType } from '../../types/api';
import { formatMoney } from '../../utils/format';
import { RoomTypeForm } from './RoomTypeForm';

type Editing = { mode: 'create' } | { mode: 'edit'; room: RoomType } | null;

function InventoryEditor({ room, onSave, saving }: { room: RoomType; onSave: (n: number) => void; saving: boolean }) {
  const [value, setValue] = useState(String(room.totalInventory));
  const changed = Number(value) !== room.totalInventory;
  return (
    <div className="inline-form">
      <input
        type="number"
        min={0}
        aria-label={`Inventory for ${room.name}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button" className="btn btn-secondary btn-sm" disabled={!changed || saving} onClick={() => onSave(Number(value))}>
        Save
      </button>
    </div>
  );
}

export function RoomManagementPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = usePageParam();
  const [editing, setEditing] = useState<Editing>(null);
  const closeEditor = useCallback(() => setEditing(null), []);

  const query = useQuery({
    queryKey: ['staff-room-types', page],
    queryFn: () => staffApi.roomTypes({ page, limit: 10, sort: 'name_asc' }),
    placeholderData: keepPreviousData,
  });

  const refresh = (text: string) => {
    toast.success(text);
    void queryClient.invalidateQueries({ queryKey: ['staff-room-types'] });
    void queryClient.invalidateQueries({ queryKey: ['room-types'] });
  };
  const onError = (err: unknown) => toast.error(errorMessage(err), { title: 'Update failed' });
  const openEditor = (next: Editing) => {
    save.reset();
    setEditing(next);
  };

  const save = useMutation({
    mutationFn: (payload: CreateRoomTypePayload) => {
      if (editing?.mode === 'edit') {
        // Inventory and active flag have their own guarded endpoints.
        const { name, description, capacity, facilities, pricePerNightCents, imageUrl } = payload;
        return staffApi.updateRoomType(editing.room.id, { name, description, capacity, facilities, pricePerNightCents, imageUrl });
      }
      return staffApi.createRoomType(payload);
    },
    onSuccess: (room) => {
      setEditing(null);
      refresh(`Saved ${room.name}.`);
    },
  });

  const toggle = useMutation({
    mutationFn: (room: RoomType) => staffApi.setRoomTypeActive(room.id, !room.isActive),
    onSuccess: (room) => refresh(`${room.name} is now ${room.isActive ? 'active' : 'inactive'}.`),
    onError,
  });

  const inventory = useMutation({
    mutationFn: ({ id, total }: { id: string; total: number }) => staffApi.setInventory(id, total),
    onSuccess: (room) => refresh(`${room.name} inventory set to ${room.totalInventory}.`),
    onError,
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Room management</h1>
          <p>Room types, nightly rates and the number of rooms available to sell.</p>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn btn-primary" onClick={() => openEditor({ mode: 'create' })}>
            + New room type
          </button>
        </div>
      </div>


      {editing && (
        <Drawer title={editing.mode === 'edit' ? `Edit ${editing.room.name}` : 'New room type'} onClose={closeEditor}>
          {save.isError && <Alert kind="error">{errorMessage(save.error)}</Alert>}
          <RoomTypeForm
            key={editing.mode === 'edit' ? editing.room.id : 'new'}
            initial={editing.mode === 'edit' ? editing.room : undefined}
            submitting={save.isPending}
            onSubmit={(p) => save.mutate(p)}
            onCancel={() => setEditing(null)}
          />
        </Drawer>
      )}

      <QueryState query={query} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No room types yet." icon="⌂" />}>
        {({ items, meta }) => (
          <>
            <div className="table-wrap">
              <table className="responsive">
                <thead>
                  <tr>
                    <th>Room type</th>
                    <th>Capacity</th>
                    <th>Price / night</th>
                    <th>Inventory</th>
                    <th>Status</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((room) => (
                    <tr key={room.id} className={room.isActive ? '' : 'row-muted'}>
                      <td data-label="Room type">
                        <span className="cell-primary">{room.name}</span>
                      </td>
                      <td data-label="Capacity">{room.capacity} guests</td>
                      <td data-label="Price / night">{formatMoney(room.pricePerNightCents, room.currency)}</td>
                      <td data-label="Inventory">
                        <InventoryEditor
                          key={room.totalInventory}
                          room={room}
                          saving={inventory.isPending}
                          onSave={(total) => inventory.mutate({ id: room.id, total })}
                        />
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${room.isActive ? 'badge-active' : 'badge-inactive'}`}>
                          {room.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td data-label="" className="cell-actions">
                        <div className="actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditor({ mode: 'edit', room })}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${room.isActive ? 'btn-secondary' : 'btn-primary'}`}
                            disabled={toggle.isPending}
                            onClick={() => toggle.mutate(room)}
                          >
                            {room.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
