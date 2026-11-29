import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { FaBars } from 'react-icons/fa';
import { Sidebar } from './Sidebar';

/** Sidebar + scrolling main area (the v1 layout). On narrow screens the sidebar becomes a drawer. */
export function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="shell">
      <div className="shell-topbar">
        <button type="button" className="icon-btn-dark" aria-label="Open menu" onClick={() => setOpen(true)}>
          <FaBars />
        </button>
        <strong>Language School</strong>
      </div>
      <Sidebar open={open} onNavigate={() => setOpen(false)} />
      {open && <div className="modal-backdrop" style={{ zIndex: 40 }} onClick={() => setOpen(false)} />}
      <main className="shell-main" id="main">
        <Outlet />
      </main>
    </div>
  );
}
