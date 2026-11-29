import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FaStar } from 'react-icons/fa';
import { type LoginInput, loginSchema } from '@lsms/shared';
import { errorMessage } from '../../api/client';
import { portalHome, useAuth } from '../../auth/AuthContext';

/** Split-screen sign-in from the v1 design. The role is taken from the account, not chosen by the user. */
export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  if (user) return <Navigate to={portalHome(user.role)} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError('');
    try {
      const signedIn = await login(values.email, values.password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith(portalHome(signedIn.role)) ? from : portalHome(signedIn.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed'));
    }
  });

  return (
    <div style={styles.page}>
      <div style={styles.left} aria-hidden>
        <div style={styles.logo}>
          <FaStar size={26} />
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>LOGO</div>
            <div style={{ fontSize: 11, opacity: 0.7 }}>Language School</div>
          </div>
        </div>
      </div>
      <div style={styles.right}>
        <form style={styles.form} onSubmit={onSubmit} noValidate>
          <h1 style={styles.title}>Welcome back</h1>
          <p className="muted" style={{ marginBottom: 22 }}>
            Sign in to your admin, teacher or student portal.
          </p>
          {error && (
            <div className="alert danger" role="alert" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" className={`input ${errors.email ? 'invalid' : ''}`} {...register('email')} />
            {errors.email && <span className="field-error">Enter a valid email address</span>}
          </div>
          <div className="field" style={{ marginBottom: 20 }}>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className={`input ${errors.password ? 'invalid' : ''}`}
              {...register('password')}
            />
            {errors.password && <span className="field-error">{errors.password.message}</span>}
          </div>
          <button type="submit" className="btn" style={{ width: '100%', padding: 11 }} disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles = {
  page: { display: 'flex', minHeight: '100vh', flexWrap: 'wrap' as const },
  left: {
    flex: '1 1 320px',
    minHeight: 180,
    background: 'var(--navy)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '14px 26px',
    borderRadius: 999,
    background: '#fff',
    color: 'var(--navy)',
  },
  right: { flex: '1 1 380px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32, background: '#fff' },
  form: { width: '100%', maxWidth: 360 },
  title: { fontSize: 26, color: 'var(--navy)', marginBottom: 4 },
};
