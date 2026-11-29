import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import {
  EMPLOYEE_ROLES,
  type EmployeeCreateInput,
  employeeCreateSchema,
  employeeUpdateSchema,
  PERMISSION_LABELS,
  PERMISSIONS,
} from '@lsms/shared';
import { errorMessage, fieldErrors } from '../../../api/client';
import { useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { EmployeeDetail } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, Spinner } from '../../../components/ui/basic';
import { useToast } from '../../../components/Toast';
import { enumLabel, fullName, isoDateOf } from '../../../lib/format';
import { type PendingDocument, PendingDocumentsPicker, uploadPendingDocuments } from '../people/PersonFiles';

type FormValues = EmployeeCreateInput & { isActive?: boolean };

export function StaffFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const navigate = useNavigate();
  const notify = useToast();
  const existing = useGet<EmployeeDetail>(editing ? `/admin/employees/${id}` : null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver((editing ? employeeUpdateSchema : employeeCreateSchema) as typeof employeeCreateSchema) as never,
    defaultValues: { role: 'TEACHER', permissions: [] },
  });

  useEffect(() => {
    const e = existing.data;
    if (!e) return;
    reset({
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.email,
      phone: e.phone ?? '',
      role: e.role as FormValues['role'],
      jobTitle: e.employeeProfile?.jobTitle ?? '',
      department: e.employeeProfile?.department ?? '',
      specialization: e.employeeProfile?.specialization ?? '',
      startDate: e.employeeProfile?.startDate ? isoDateOf(e.employeeProfile.startDate) : undefined,
      permissions: e.employeeProfile?.permissions ?? [],
      isActive: e.isActive,
    } as FormValues);
  }, [existing.data, reset]);

  const role = watch('role');
  const [docs, setDocs] = useState<PendingDocument[]>([]);
  const invalidate = useInvalidate();
  const save = useSend<Partial<FormValues>, EmployeeDetail>(editing ? 'patch' : 'post', editing ? `/admin/employees/${id}` : '/admin/employees', {
    invalidate: ['/admin/employees', '/admin/lookup'],
    onSuccess: async (e) => {
      const failed = await uploadPendingDocuments(`/admin/employees/${e.id}`, docs);
      if (docs.length) await invalidate([`/admin/employees/${e.id}`]);
      notify(editing ? 'Saved' : 'Staff member added');
      if (failed.length) notify(`Some documents were not uploaded: ${failed.join('; ')}`, 'error');
      navigate(`/admin/staff/${e.id}`);
    },
  });

  const submit = handleSubmit((values) => {
    const body: Partial<FormValues> = { ...values };
    if (editing && !body.password) delete body.password;
    if (!isAdmin) {
      // only administrators may change roles or permissions
      delete body.permissions;
      if (editing) delete body.role;
    }
    if (body.role !== 'STAFF') body.permissions = isAdmin ? [] : undefined;
    save.mutate(body, {
      onError: (err) => {
        Object.entries(fieldErrors(err)).forEach(([k, message]) => setError(k as keyof FormValues, { message }));
        notify(errorMessage(err), 'error');
      },
    });
  });

  if (editing && existing.isLoading) return <Spinner />;
  const err = (k: keyof FormValues) => errors[k]?.message as string | undefined;

  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Staff', to: '/admin/staff' },
          ...(existing.data ? [{ label: fullName(existing.data), to: `/admin/staff/${id}` }] : []),
          { label: editing ? 'Edit' : 'Add New Staff' },
        ]}
      />
      <PageHeader title={editing ? 'Edit staff member' : 'Add a staff member'} />
      <Card>
        <form className="form-grid" onSubmit={submit} noValidate>
          <div className="form-section-title">Details</div>
          <Field label="First name" htmlFor="e-first" required error={err('firstName')}>
            <input id="e-first" className="input" {...register('firstName')} />
          </Field>
          <Field label="Last name" htmlFor="e-last" required error={err('lastName')}>
            <input id="e-last" className="input" {...register('lastName')} />
          </Field>
          <Field label="Email" htmlFor="e-email" required error={err('email')}>
            <input id="e-email" type="email" className="input" {...register('email')} />
          </Field>
          <Field label="Phone" htmlFor="e-phone">
            <input id="e-phone" type="tel" className="input" {...register('phone')} />
          </Field>
          <Field label="Job title" htmlFor="e-title">
            <input id="e-title" className="input" {...register('jobTitle')} />
          </Field>
          <Field label="Department" htmlFor="e-dept">
            <input id="e-dept" className="input" {...register('department')} />
          </Field>
          <Field label="Specialisation" htmlFor="e-spec" hint="For teachers, e.g. IELTS, Business English">
            <input id="e-spec" className="input" {...register('specialization')} />
          </Field>
          <Field label="Start date" htmlFor="e-start">
            <input id="e-start" type="date" className="input" {...register('startDate', { setValueAs: (v) => v || undefined })} />
          </Field>

          <div className="form-section-title">Role and access</div>
          <Field
            label="Role"
            htmlFor="e-role"
            required
            className="full"
            hint={!isAdmin ? 'Only an administrator can change roles and permissions' : undefined}
          >
            <select id="e-role" className="select" disabled={!isAdmin && editing} {...register('role')}>
              {EMPLOYEE_ROLES.filter((r) => isAdmin || r !== 'ADMIN').map((r) => (
                <option key={r} value={r}>
                  {enumLabel(r)}
                  {r === 'STAFF' ? ' (office / HR)' : ''}
                </option>
              ))}
            </select>
          </Field>
          {role === 'STAFF' && (
            <fieldset className="full" style={{ border: 0 }}>
              <legend className="field-label" style={{ marginBottom: 8 }}>
                Areas this person can manage
              </legend>
              <div className="grid grid-3" style={{ gap: 8 }}>
                {PERMISSIONS.map((p) => (
                  <label key={p} className="checkbox">
                    <input type="checkbox" value={p} disabled={!isAdmin} {...register('permissions')} /> {PERMISSION_LABELS[p]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {role === 'ADMIN' && <p className="full small muted">Administrators can access every area.</p>}
          {role === 'TEACHER' && <p className="full small muted">Teachers use the teacher portal. Assign them to courses from the course page.</p>}

          <div className="form-section-title">Documents</div>
          <div className="full">
            <PendingDocumentsPicker docs={docs} onChange={setDocs} />
          </div>

          <div className="form-section-title">Sign-in</div>
          <Field
            label={editing ? 'New password' : 'Temporary password'}
            htmlFor="e-password"
            required={!editing}
            error={err('password')}
            hint={editing ? 'Leave blank to keep the current password' : 'They will choose their own on first sign-in'}
          >
            <input id="e-password" type="password" autoComplete="new-password" className="input" {...register('password')} />
          </Field>
          {editing && (
            <Field label="Account" htmlFor="e-active">
              <label className="checkbox">
                <input id="e-active" type="checkbox" {...register('isActive')} /> Active (can sign in)
              </label>
            </Field>
          )}

          <div className="form-actions full">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
