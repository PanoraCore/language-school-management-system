import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { FaLock } from 'react-icons/fa';
import type { Permission, Role } from '@lsms/shared';
import { portalHome, useAuth } from '../auth/AuthContext';
import { EmptyState, Spinner } from '../components/ui/basic';

/** Waits for the session check, sends anonymous users to /login and forces a password change when required. */
export function RequireAuth() {
  const { user, status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Spinner label="Checking your session" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.mustChangePassword && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  return <Outlet />;
}

/** Only these roles may enter; everyone else is sent to their own portal. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) return <Navigate to={portalHome(user.role)} replace />;
  return <Outlet />;
}

/** Office pages that need a specific permission show a friendly message instead of failing API calls. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(permission)) {
    return (
      <EmptyState icon={<FaLock />}>
        Your account doesn't have access to this area. Ask an administrator if you need it.
        <div style={{ marginTop: 10 }}>
          <Link to="/admin">Back to dashboard</Link>
        </div>
      </EmptyState>
    );
  }
  return <>{children}</>;
}

export function RoleHome() {
  const { user } = useAuth();
  return <Navigate to={user ? portalHome(user.role) : '/login'} replace />;
}

export function NotFound() {
  return (
    <div style={{ padding: 40 }}>
      <EmptyState>
        Page not found. <Link to="/">Go home</Link>
      </EmptyState>
    </div>
  );
}
