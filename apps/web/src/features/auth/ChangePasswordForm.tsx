import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { type ChangePasswordInput, changePasswordSchema } from '@lsms/shared';
import { api, errorMessage, fieldErrors } from '../../api/client';
import { portalHome, useAuth } from '../../auth/AuthContext';
import { Card, Field } from '../../components/ui/basic';
import { useToast } from '../../components/Toast';

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const { user, setUser } = useAuth();
  const notify = useToast();
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setError('');
    try {
      await api.post('/auth/change-password', values);
      if (user) setUser({ ...user, mustChangePassword: false });
      notify('Password changed');
      reset();
      onDone?.();
    } catch (err) {
      const fields = fieldErrors(err);
      if (fields.currentPassword) setFieldError('currentPassword', { message: fields.currentPassword });
      else setError(errorMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="stack" style={{ gap: 14, maxWidth: 380 }}>
      {error && <div className="alert danger">{error}</div>}
      <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword?.message}>
        <input id="currentPassword" type="password" autoComplete="current-password" className="input" {...register('currentPassword')} />
      </Field>
      <Field label="New password" htmlFor="newPassword" error={errors.newPassword?.message} hint="At least 8 characters with a letter and a number">
        <input id="newPassword" type="password" autoComplete="new-password" className="input" {...register('newPassword')} />
      </Field>
      <div>
        <button type="submit" className="btn" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Change password'}
        </button>
      </div>
    </form>
  );
}

/** Shown after first sign-in with a password someone else set. */
export function ChangePasswordPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 20 }}>
      <Card title="Choose a new password" className="" bodyClassName="">
        <p className="muted" style={{ marginBottom: 16, maxWidth: 380 }}>
          Your account was set up with a temporary password. Please choose your own before continuing.
        </p>
        <ChangePasswordForm onDone={() => user && navigate(portalHome(user.role), { replace: true })} />
      </Card>
    </div>
  );
}
