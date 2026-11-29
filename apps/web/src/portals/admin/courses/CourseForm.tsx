import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import { CEFR_LEVELS, COURSE_STATUSES, type CourseCreateInput, courseCreateSchema } from '@lsms/shared';
import { errorMessage, fieldErrors } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { CourseDetail, LookupEmployee } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, Spinner } from '../../../components/ui/basic';
import { useToast } from '../../../components/Toast';
import { enumLabel, fullName, isoDateOf } from '../../../lib/format';

export function CourseFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const notify = useToast();
  const existing = useGet<CourseDetail>(editing ? `/admin/courses/${id}` : null);
  const teachers = useGet<LookupEmployee[]>('/admin/lookup/employees', { role: 'TEACHER' });
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<CourseCreateInput>({
    resolver: zodResolver(courseCreateSchema) as never,
    defaultValues: { status: 'DRAFT', teacherIds: [] },
  });

  useEffect(() => {
    const c = existing.data;
    if (!c) return;
    reset({
      code: c.code,
      name: c.name,
      level: c.level ?? undefined,
      description: c.description ?? '',
      startDate: isoDateOf(c.startDate),
      endDate: isoDateOf(c.endDate),
      price: c.price ?? undefined,
      maxStudents: c.maxStudents ?? undefined,
      status: c.status,
      teacherIds: c.teachers.map((t) => t.teacher.id),
      leadTeacherId: c.teachers.find((t) => t.isLead)?.teacher.id,
    } as CourseCreateInput);
  }, [existing.data, reset]);

  const watchedTeachers = watch('teacherIds');
  const teacherIds = useMemo(() => watchedTeachers ?? [], [watchedTeachers]);
  const leadId = watch('leadTeacherId');
  useEffect(() => {
    if (leadId && !teacherIds.includes(leadId)) setValue('leadTeacherId', teacherIds[0]);
  }, [teacherIds, leadId, setValue]);

  const save = useSend<CourseCreateInput, CourseDetail>(editing ? 'patch' : 'post', editing ? `/admin/courses/${id}` : '/admin/courses', {
    invalidate: ['/admin/courses', '/admin/lookup/courses'],
    onSuccess: (c) => {
      notify(editing ? 'Course updated' : 'Course created — now add its weekly schedule');
      navigate(`/admin/courses/${c.id}`);
    },
  });

  const submit = handleSubmit((values) =>
    save.mutate(
      { ...values, leadTeacherId: values.leadTeacherId || undefined },
      {
        onError: (err) => {
          Object.entries(fieldErrors(err)).forEach(([k, message]) => setError(k as keyof CourseCreateInput, { message }));
          notify(errorMessage(err), 'error');
        },
      },
    ),
  );

  if (editing && existing.isLoading) return <Spinner />;
  const numberOrUndefined = { setValueAs: (v: string) => (v === '' ? undefined : Number(v)) };

  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Organisation' },
          { label: 'Courses', to: '/admin/courses' },
          ...(existing.data ? [{ label: existing.data.code, to: `/admin/courses/${id}` }] : []),
          { label: editing ? 'Edit' : 'Add Course' },
        ]}
      />
      <PageHeader title={editing ? 'Edit course' : 'Create a course'} />
      <Card>
        <form className="form-grid" onSubmit={submit} noValidate>
          <Field label="Course name" htmlFor="c-name" required error={errors.name?.message}>
            <input id="c-name" className="input" {...register('name')} />
          </Field>
          <Field label="Code" htmlFor="c-code" required error={errors.code?.message} hint="Short unique code, e.g. GE-B1">
            <input id="c-code" className="input" {...register('code')} />
          </Field>
          <Field label="Level (CEFR)" htmlFor="c-level">
            <select id="c-level" className="select" {...register('level', { setValueAs: (v) => v || undefined })}>
              <option value="">Mixed / not set</option>
              {CEFR_LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Status" htmlFor="c-status">
            <select id="c-status" className="select" {...register('status')}>
              {COURSE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {enumLabel(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Start date" htmlFor="c-start" required error={errors.startDate && 'Choose a start date'}>
            <input id="c-start" type="date" className="input" {...register('startDate')} />
          </Field>
          <Field label="End date" htmlFor="c-end" required error={errors.endDate?.message && (errors.endDate.message.includes('after') ? errors.endDate.message : 'Choose an end date')}>
            <input id="c-end" type="date" className="input" {...register('endDate')} />
          </Field>
          <Field label="Price (£)" htmlFor="c-price" error={errors.price?.message}>
            <input id="c-price" type="number" step="0.01" min="0" className="input" {...register('price', numberOrUndefined)} />
          </Field>
          <Field label="Maximum students" htmlFor="c-max" error={errors.maxStudents?.message}>
            <input id="c-max" type="number" min="1" className="input" {...register('maxStudents', numberOrUndefined)} />
          </Field>

          <fieldset className="full" style={{ border: 0 }}>
            <legend className="field-label" style={{ marginBottom: 8 }}>
              Teachers <span className="faint">(a course can have several)</span>
            </legend>
            <div className="grid grid-3" style={{ gap: 8 }}>
              {teachers.data?.map((t) => (
                <label key={t.id} className="checkbox">
                  <input type="checkbox" value={t.id} {...register('teacherIds')} />
                  <span>
                    {fullName(t)}
                    {t.employeeProfile?.specialization && <span className="small muted"> · {t.employeeProfile.specialization}</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {teacherIds.length > 1 && (
            <Field label="Lead teacher" htmlFor="c-lead" error={errors.leadTeacherId?.message}>
              <select id="c-lead" className="select" {...register('leadTeacherId')}>
                {teachers.data
                  ?.filter((t) => teacherIds.includes(t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {fullName(t)}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          <Field label="Description" htmlFor="c-desc" className="full">
            <textarea id="c-desc" className="textarea" {...register('description')} />
          </Field>
          <div className="form-actions full">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create course'}
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
