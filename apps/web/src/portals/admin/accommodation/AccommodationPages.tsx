import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaEdit, FaImage, FaPlus, FaTrash } from 'react-icons/fa';
import { type AccommodationInput, accommodationSchema, PLACEMENT_STATUSES, type PlacementInput } from '@lsms/shared';
import { api, errorMessage } from '../../../api/client';
import { toFormData, useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { AccommodationDetail, AccommodationListItem, LookupStudent, Paginated, Placement } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, Field, PageHeader, PersonName, QueryState, Spinner, StatusBadge } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';
import { useFileUrl } from '../../../components/ui/files';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { addDays, enumLabel, formatDate, fullName, isoDateOf, money, todayIso } from '../../../lib/format';

function Thumb({ fileId, size = 48 }: { fileId?: string; size?: number }) {
  const url = useFileUrl(fileId ?? null);
  return (
    <span className="avatar" style={{ width: size, height: size, borderRadius: 8 }}>
      {url ? <img src={url} alt="" /> : <FaImage />}
    </span>
  );
}

export function AccommodationListPage() {
  const navigate = useNavigate();
  const list = useListState({ sort: 'propertyName', order: 'asc' });
  const rows = useGet<Paginated<AccommodationListItem>>('/admin/accommodation', list.params);
  const columns: Column<AccommodationListItem>[] = [
    {
      key: 'name',
      header: 'Property',
      sortKey: 'propertyName',
      render: (a) => (
        <span className="row" style={{ flexWrap: 'nowrap' }}>
          <Thumb fileId={a.images[0]?.fileId} />
          <span>
            <strong style={{ display: 'block' }}>{a.propertyName}</strong>
            <span className="small muted">{[a.street, a.city].filter(Boolean).join(', ')}</span>
          </span>
        </span>
      ),
    },
    { key: 'type', header: 'Type', render: (a) => a.roomType ?? '—' },
    { key: 'price', header: 'Per week', sortKey: 'pricePerWeek', className: 'num', render: (a) => (a.pricePerWeek !== null ? money(a.pricePerWeek) : '—') },
    {
      key: 'occupancy',
      header: 'Staying now',
      render: (a) => (
        <span>
          {a.currentOccupants.length} / {a.capacity}{' '}
          <span className="small muted">{a.currentOccupants.map((s) => s.firstName).join(', ')}</span>
        </span>
      ),
    },
    { key: 'available', header: 'Availability', render: (a) => (a.available ? <Badge tone="success">Space available</Badge> : <Badge tone="danger">Full</Badge>) },
  ];
  return (
    <>
      <Breadcrumb items={[{ label: 'Accommodation' }, { label: 'Accommodations List' }]} />
      <PageHeader
        title="Accommodation"
        actions={
          <Link to="/admin/accommodation/new" className="btn">
            <FaPlus /> Add property
          </Link>
        }
      />
      <Card>
        <div style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search property, area or landlord…" />
        </div>
        <DataTable
          rows={rows.data?.items}
          columns={columns}
          rowKey={(a) => a.id}
          sort={list.sort}
          onSort={list.setSort}
          onRowClick={(a) => navigate(`/admin/accommodation/${a.id}`)}
          loading={rows.isLoading}
          error={rows.error}
        />
        {rows.data && <Pagination page={list.page} pageSize={list.pageSize} total={rows.data.total} onPage={list.setPage} />}
      </Card>
    </>
  );
}

export function AccommodationFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const notify = useToast();
  const existing = useGet<AccommodationDetail>(editing ? `/admin/accommodation/${id}` : null);
  const { register, handleSubmit, reset, formState } = useForm<AccommodationInput>({
    resolver: zodResolver(accommodationSchema) as never,
    defaultValues: { capacity: 1 },
  });
  useEffect(() => {
    const a = existing.data;
    if (a) {
      reset({
        ...(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v ?? ''])) as unknown as AccommodationInput),
        capacity: a.capacity,
        pricePerWeek: a.pricePerWeek ?? undefined,
        availableFrom: a.availableFrom ? isoDateOf(a.availableFrom) : undefined,
      });
    }
  }, [existing.data, reset]);
  const save = useSend<AccommodationInput, AccommodationDetail>(editing ? 'patch' : 'post', editing ? `/admin/accommodation/${id}` : '/admin/accommodation', {
    invalidate: ['/admin/accommodation'],
    onSuccess: (a) => {
      notify('Saved');
      navigate(`/admin/accommodation/${a.id}`);
    },
  });
  if (editing && existing.isLoading) return <Spinner />;
  const text = (k: keyof AccommodationInput, label: string, opts: { type?: string; full?: boolean; required?: boolean } = {}) => (
    <Field label={label} htmlFor={`a-${k}`} className={opts.full ? 'full' : ''} required={opts.required} error={formState.errors[k]?.message as string}>
      <input
        id={`a-${k}`}
        type={opts.type ?? 'text'}
        className="input"
        {...register(k, opts.type === 'number' ? { setValueAs: (v) => (v === '' ? undefined : Number(v)) } : undefined)}
      />
    </Field>
  );
  return (
    <>
      <Breadcrumb items={[{ label: 'Accommodation', to: '/admin/accommodation' }, { label: editing ? 'Edit' : 'Add Accommodation' }]} />
      <PageHeader title={editing ? 'Edit property' : 'Add a property'} />
      <Card>
        <form className="form-grid" noValidate onSubmit={handleSubmit((v) => save.mutate(v, { onError: (e) => notify(errorMessage(e), 'error') }))}>
          {text('propertyName', 'Property name', { required: true, full: true })}
          {text('street', 'Street')}
          {text('city', 'City')}
          {text('postcode', 'Postcode')}
          {text('country', 'Country')}
          {text('roomType', 'Room type')}
          {text('capacity', 'Capacity (students)', { type: 'number', required: true })}
          {text('pricePerWeek', 'Price per week (£)', { type: 'number' })}
          {text('availableFrom', 'Available from', { type: 'date' })}
          {text('amenities', 'Amenities', { full: true })}
          <Field label="Description" htmlFor="a-description" className="full">
            <textarea id="a-description" className="textarea" {...register('description')} />
          </Field>
          <div className="form-section-title">Landlord / host</div>
          {text('landlordName', 'Name')}
          {text('landlordPhone', 'Phone')}
          {text('landlordEmail', 'Email', { type: 'email' })}
          <div className="form-actions full">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={save.isPending}>
              Save
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}

function Gallery({ acc }: { acc: AccommodationDetail }) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const input = useRef<HTMLInputElement>(null);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      await api.post(`/admin/accommodation/${acc.id}/images`, toFormData({}, Array.from(files)));
      await invalidate(['/admin/accommodation']);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };
  const remove = async (fileId: string) => {
    try {
      await api.delete(`/admin/accommodation/${acc.id}/images/${fileId}`);
      await invalidate(['/admin/accommodation']);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };
  return (
    <Card
      title="Photos"
      actions={
        <>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
            <FaPlus /> Add photos
          </button>
          <input ref={input} type="file" accept="image/*" multiple hidden aria-label="Add photos" onChange={(e) => upload(e.target.files)} />
        </>
      }
    >
      {acc.images.length === 0 ? (
        <EmptyState icon={<FaImage />}>No photos yet</EmptyState>
      ) : (
        <div className="row">
          {acc.images.map((img) => (
            <span key={img.fileId} style={{ position: 'relative' }}>
              <Thumb fileId={img.fileId} size={110} />
              <button type="button" className="icon-btn danger" style={{ position: 'absolute', top: 4, right: 4, background: '#fff' }} aria-label="Remove photo" onClick={() => remove(img.fileId)}>
                <FaTrash />
              </button>
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

export function AccommodationDetailPage() {
  const { id } = useParams();
  const base = `/admin/accommodation/${id}`;
  const acc = useGet<AccommodationDetail>(base);
  const navigate = useNavigate();
  const notify = useToast();
  const [placing, setPlacing] = useState<Placement | 'new' | null>(null);
  const [removingPlacement, setRemovingPlacement] = useState<Placement | null>(null);
  const [removing, setRemoving] = useState(false);
  const removePlacement = useSend<string>('delete', (pid) => `${base}/placements/${pid}`, { invalidate: ['/admin/accommodation'] });
  const removeProperty = useSend<void, { deactivated?: boolean }>('delete', base, {
    invalidate: ['/admin/accommodation'],
    onSuccess: (r) => {
      notify(r.deactivated ? 'Property deactivated (it has stay history)' : 'Property deleted');
      navigate('/admin/accommodation');
    },
  });

  return (
    <QueryState query={acc}>
      {(a) => (
        <>
          <Breadcrumb items={[{ label: 'Accommodation', to: '/admin/accommodation' }, { label: a.propertyName }]} />
          <PageHeader
            title={a.propertyName}
            subtitle={[a.street, a.city, a.postcode].filter(Boolean).join(', ')}
            actions={
              <>
                <Link to={`${base}/edit`} className="btn btn-sm">
                  <FaEdit /> Edit
                </Link>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setRemoving(true)}>
                  <FaTrash /> Remove
                </button>
              </>
            }
          />
          <div className="grid grid-2">
            <Card title="Details">
              <dl className="dl">
                <dt>Type</dt>
                <dd>{a.roomType ?? '—'}</dd>
                <dt>Capacity</dt>
                <dd>{a.capacity} students</dd>
                <dt>Price</dt>
                <dd>{a.pricePerWeek !== null ? `${money(a.pricePerWeek)} per week` : '—'}</dd>
                <dt>Available from</dt>
                <dd>{formatDate(a.availableFrom)}</dd>
                <dt>Amenities</dt>
                <dd>{a.amenities ?? '—'}</dd>
                <dt>Host</dt>
                <dd>
                  {a.landlordName ?? '—'} {a.landlordPhone && `· ${a.landlordPhone}`} {a.landlordEmail && `· ${a.landlordEmail}`}
                </dd>
              </dl>
              {a.description && <p style={{ marginTop: 12 }}>{a.description}</p>}
            </Card>
            <Gallery acc={a} />
            <Card
              title="Student stays"
              className="span-2"
              actions={
                <button type="button" className="btn btn-sm" onClick={() => setPlacing('new')}>
                  <FaPlus /> Place a student
                </button>
              }
            >
              {a.placements.length === 0 ? (
                <EmptyState>No one has stayed here yet</EmptyState>
              ) : (
                <div className="list">
                  {a.placements.map((p) => (
                    <div key={p.id} className="list-row">
                      {p.student && (
                        <Link to={`/admin/students/${p.studentId}`}>
                          <PersonName user={p.student} sub={p.student.studentProfile?.studentNumber} />
                        </Link>
                      )}
                      <span className="muted">
                        {formatDate(p.startDate)} – {formatDate(p.endDate)} {p.notes && `· ${p.notes}`}
                      </span>
                      <StatusBadge value={p.status} />
                      <span className="row" style={{ gap: 2 }}>
                        <button type="button" className="icon-btn" aria-label="Edit stay" onClick={() => setPlacing(p)}>
                          <FaEdit />
                        </button>
                        <button type="button" className="icon-btn danger" aria-label="Delete stay" onClick={() => setRemovingPlacement(p)}>
                          <FaTrash />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          {placing && <PlacementForm accommodationId={a.id} placement={placing === 'new' ? null : placing} onClose={() => setPlacing(null)} />}
          {removingPlacement && (
            <ConfirmDialog
              message="Delete this stay? (Invoiced stays can only be cancelled.)"
              onCancel={() => setRemovingPlacement(null)}
              onConfirm={() =>
                removePlacement.mutate(removingPlacement.id, {
                  onSuccess: () => setRemovingPlacement(null),
                  onError: (e) => {
                    setRemovingPlacement(null);
                    notify(errorMessage(e), 'error');
                  },
                })
              }
            />
          )}
          {removing && (
            <ConfirmDialog
              message="Properties with past stays are deactivated instead of deleted."
              confirmLabel="Remove"
              onCancel={() => setRemoving(false)}
              onConfirm={() => removeProperty.mutate(undefined, { onError: (e) => notify(errorMessage(e), 'error') })}
            />
          )}
        </>
      )}
    </QueryState>
  );
}

function PlacementForm({ accommodationId, placement, onClose }: { accommodationId: string; placement: Placement | null; onClose: () => void }) {
  const notify = useToast();
  const students = useGet<LookupStudent[]>(placement ? null : '/admin/lookup/students');
  const [form, setForm] = useState<PlacementInput>({
    studentId: placement?.studentId ?? '',
    startDate: placement ? isoDateOf(placement.startDate) : todayIso(),
    endDate: placement ? isoDateOf(placement.endDate) : addDays(todayIso(), 27),
    status: placement?.status ?? 'BOOKED',
    notes: placement?.notes ?? '',
  });
  const base = `/admin/accommodation/${accommodationId}/placements`;
  const save = useSend<PlacementInput>(placement ? 'patch' : 'post', placement ? `${base}/${placement.id}` : base, {
    invalidate: ['/admin/accommodation', '/admin/students'],
    onSuccess: () => {
      notify('Stay saved');
      onClose();
    },
  });
  const weeks = Math.round((Date.parse(form.endDate) - Date.parse(form.startDate)) / (7 * 86_400_000) * 10) / 10;
  return (
    <Modal
      title={placement ? 'Edit stay' : 'Place a student'}
      onClose={onClose}
      footer={
        <button type="button" className="btn" disabled={!form.studentId || save.isPending} onClick={() => save.mutate(form, { onError: (e) => notify(errorMessage(e), 'error') })}>
          Save
        </button>
      }
    >
      <div className="form-grid">
        {!placement && (
          <Field label="Student" htmlFor="pl-student" required className="full">
            <select id="pl-student" className="select" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
              <option value="">Choose…</option>
              {students.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {fullName(s)} ({s.studentProfile?.studentNumber})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Arrives" htmlFor="pl-start">
          <input id="pl-start" type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </Field>
        <Field label="Leaves" htmlFor="pl-end" hint={weeks > 0 ? `${weeks} weeks` : undefined}>
          <input id="pl-end" type="date" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </Field>
        <Field label="Status" htmlFor="pl-status">
          <select id="pl-status" className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PlacementInput['status'] })}>
            {PLACEMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes" htmlFor="pl-notes">
          <input id="pl-notes" className="input" value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
