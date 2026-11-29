import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import { CEFR_LEVELS, type StudentCreateInput, studentCreateSchema, studentUpdateSchema } from '@lsms/shared';
import { errorMessage, fieldErrors } from '../../../api/client';
import { useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { StudentDetail } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, Spinner } from '../../../components/ui/basic';
import { useToast } from '../../../components/Toast';
import { isoDateOf } from '../../../lib/format';
import { type PendingDocument, PendingDocumentsPicker, uploadPendingDocuments } from '../people/PersonFiles';

type FormValues = StudentCreateInput;

const text = (v: string | null | undefined) => v ?? '';

function toForm(s: StudentDetail): Partial<FormValues> {
  const p = s.studentProfile;
  return {
    firstName: s.firstName,
    lastName: s.lastName,
    email: s.email,
    phone: text(s.phone),
    dateOfBirth: p?.dateOfBirth ? isoDateOf(p.dateOfBirth) : undefined,
    nationality: text(p?.nationality),
    firstLanguage: text(p?.firstLanguage),
    cefrLevel: p?.cefrLevel ?? undefined,
    street: text(p?.street),
    city: text(p?.city),
    postcode: text(p?.postcode),
    country: text(p?.country),
    emergencyName: text(p?.emergencyName),
    emergencyRelationship: text(p?.emergencyRelationship),
    emergencyPhone: text(p?.emergencyPhone),
    emergencyEmail: text(p?.emergencyEmail),
    medicalConditions: text(p?.medicalConditions),
    allergies: text(p?.allergies),
    medications: text(p?.medications),
    medicalNotes: text(p?.medicalNotes),
    photoConsent: p?.photoConsent ?? false,
    mediaConsent: p?.mediaConsent ?? false,
    dataProcessingConsent: p?.dataProcessingConsent ?? false,
  } as Partial<FormValues>;
}

/** Add or edit a student (v1's "Student Register" page). */
export function StudentFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const notify = useToast();
  const existing = useGet<StudentDetail>(editing ? `/admin/students/${id}` : null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver((editing ? studentUpdateSchema : studentCreateSchema) as typeof studentCreateSchema) as never,
    defaultValues: { dataProcessingConsent: true },
  });

  useEffect(() => {
    if (existing.data) reset(toForm(existing.data));
  }, [existing.data, reset]);

  const [docs, setDocs] = useState<PendingDocument[]>([]);
  const invalidate = useInvalidate();
  const save = useSend<Partial<FormValues>, StudentDetail>(editing ? 'patch' : 'post', editing ? `/admin/students/${id}` : '/admin/students', {
    invalidate: ['/admin/students', '/admin/lookup/students', '/admin/dashboard'],
    onSuccess: async (s) => {
      const failed = await uploadPendingDocuments(`/admin/students/${s.id}`, docs);
      if (docs.length) await invalidate([`/admin/students/${s.id}`]);
      notify(editing ? 'Student updated' : 'Student added — they will be asked to change their password on first sign-in');
      if (failed.length) notify(`Some documents were not uploaded: ${failed.join('; ')}`, 'error');
      navigate(`/admin/students/${s.id}`);
    },
  });

  const submit = handleSubmit((values) => {
    const body = { ...values } as Partial<FormValues>;
    if (editing && !body.password) delete body.password;
    save.mutate(body, {
      onError: (err) => {
        const fields = fieldErrors(err);
        Object.entries(fields).forEach(([k, message]) => setError(k as keyof FormValues, { message }));
        notify(errorMessage(err), 'error');
      },
    });
  });

  if (editing && existing.isLoading) return <Spinner />;
  const err = (k: keyof FormValues) => errors[k]?.message as string | undefined;
  const input = (k: keyof FormValues, label: string, opts: { type?: string; required?: boolean; full?: boolean; hint?: string } = {}) => (
    <Field label={label} htmlFor={`s-${k}`} required={opts.required} error={err(k)} className={opts.full ? 'full' : ''} hint={opts.hint}>
      <input id={`s-${k}`} type={opts.type ?? 'text'} className={`input ${err(k) ? 'invalid' : ''}`} {...register(k)} />
    </Field>
  );

  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Student', to: '/admin/students' },
          ...(editing && existing.data ? [{ label: `${existing.data.firstName} ${existing.data.lastName}`, to: `/admin/students/${id}` }] : []),
          { label: editing ? 'Edit' : 'Add New Student' },
        ]}
      />
      <PageHeader title={editing ? 'Edit student' : 'Register a new student'} />
      <Card>
        <form className="form-grid" onSubmit={submit} noValidate>
          <div className="form-section-title">Personal details</div>
          {input('firstName', 'First name', { required: true })}
          {input('lastName', 'Last name', { required: true })}
          {input('email', 'Email', { type: 'email', required: true })}
          {input('phone', 'Phone', { type: 'tel' })}
          {input('dateOfBirth', 'Date of birth', { type: 'date' })}
          {input('nationality', 'Nationality')}
          {input('firstLanguage', 'First language')}
          <Field label="English level (CEFR)" htmlFor="s-cefrLevel">
            <select id="s-cefrLevel" className="select" {...register('cefrLevel', { setValueAs: (v) => v || undefined })}>
              <option value="">Not assessed</option>
              {CEFR_LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </Field>

          <div className="form-section-title">Address</div>
          {input('street', 'Street', { full: true })}
          {input('city', 'City')}
          {input('postcode', 'Postcode')}
          {input('country', 'Country')}

          <div className="form-section-title">Emergency contact</div>
          {input('emergencyName', 'Name')}
          {input('emergencyRelationship', 'Relationship')}
          {input('emergencyPhone', 'Phone', { type: 'tel' })}
          {input('emergencyEmail', 'Email', { type: 'email' })}

          <div className="form-section-title">Medical information</div>
          {input('medicalConditions', 'Conditions')}
          {input('allergies', 'Allergies')}
          {input('medications', 'Medications')}
          {input('medicalNotes', 'Notes')}

          <div className="form-section-title">Permissions</div>
          <div className="full row" style={{ gap: 20 }}>
            <label className="checkbox">
              <input type="checkbox" {...register('photoConsent')} /> Photographic permission
            </label>
            <label className="checkbox">
              <input type="checkbox" {...register('mediaConsent')} /> Media / social media permission
            </label>
            <label className="checkbox">
              <input type="checkbox" {...register('dataProcessingConsent')} /> Data processing consent
            </label>
          </div>

          <div className="form-section-title">Documents</div>
          <div className="full">
            <PendingDocumentsPicker docs={docs} onChange={setDocs} />
          </div>

          <div className="form-section-title">Sign-in</div>
          {input('password', editing ? 'New password' : 'Temporary password', {
            type: 'password',
            required: !editing,
            hint: editing ? 'Leave blank to keep the current password' : 'The student will choose their own on first sign-in',
          })}

          <div className="form-actions full">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Register student'}
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
