import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { FaChevronDown, FaChevronUp, FaSignOutAlt } from 'react-icons/fa';
import { useGet } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import { enumLabel } from '../../lib/format';
import { Avatar } from '../ui/basic';
import { filterNav, LogoMark, navFor, portalName } from './nav';

export function Sidebar({ open, onNavigate }: { open?: boolean; onNavigate?: () => void }) {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useGet<{ unread: number }>(user ? '/messages/unread-count' : null, undefined, { refetchInterval: 60_000 });
  const items = user ? filterNav(navFor(user.role), can) : [];
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      items.filter((i) => i.children?.some((c) => location.pathname.startsWith(c.path))).map((i) => [i.label, true]),
    ),
  );
  if (!user) return null;

  const home = navFor(user.role)[0].path!;
  const profilePath = user.role === 'TEACHER' ? '/teacher/profile' : user.role === 'STUDENT' ? '/student/profile' : '/admin/profile';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
      <Link to={home} className="sidebar-logo" onClick={onNavigate}>
        <LogoMark />
        <span>
          <strong>LOGO</strong>
          <small>Language School</small>
        </span>
      </Link>
      <div className="sidebar-portal">{portalName(user.role)}</div>

      <nav className="nav">
        {items.map((item) => {
          const childActive = item.children?.some((c) => location.pathname === c.path || location.pathname.startsWith(`${c.path}/`));
          if (item.path) {
            return (
              <NavLink
                key={item.label}
                to={item.path}
                end={item.path === home}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                onClick={onNavigate}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
                {item.badge === 'unread' && !!unread.data?.unread && (
                  <span className="nav-badge" aria-label={`${unread.data.unread} unread`}>
                    {unread.data.unread}
                  </span>
                )}
              </NavLink>
            );
          }
          const expanded = openMenus[item.label] ?? false;
          return (
            <div key={item.label}>
              <button
                type="button"
                className={`nav-item ${childActive ? 'active' : ''}`}
                aria-expanded={expanded}
                onClick={() => setOpenMenus((m) => ({ ...m, [item.label]: !expanded }))}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
                {expanded ? <FaChevronUp size={10} /> : <FaChevronDown size={10} />}
              </button>
              {expanded && (
                <div className="nav-sub">
                  {item.children!.map((c) => (
                    <NavLink key={c.path} to={c.path} end className={({ isActive }) => (isActive ? 'active' : '')} onClick={onNavigate}>
                      {c.label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-user">
        <Avatar user={user} size={34} />
        <div className="sidebar-user-info">
          <strong>
            {user.firstName} {user.lastName}
          </strong>
          <Link to={profilePath} onClick={onNavigate}>
            {enumLabel(user.role)} · Profile
          </Link>
        </div>
        <button type="button" className="icon-btn-dark" onClick={handleLogout} title="Sign out" aria-label="Sign out">
          <FaSignOutAlt />
        </button>
      </div>
    </aside>
  );
}
