import "../../styles/branding.css";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { useAuth } from "../../features/auth/AuthProvider";
import { useTheme } from "../../styles/useTheme";
import { useOutboxFlusher, useRealtimeSync } from "./background";
import { Icon } from "./Icon";
import { OutboxBanner } from "./OutboxBanner";
import { UpdatePrompt } from "./UpdatePrompt";
import { useShiftNotices } from "../../features/shifts/useShiftNotices";
import { useLayoutEffect } from "react";
import { todayISO } from "../../domain/clinical/dates";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function Layout() {
  const { profile, session } = useAuth();
  const theme = useTheme();
  const location = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: "instant",
    });
  }, [location.pathname]);

  useRealtimeSync(true);
  useOutboxFlusher(session?.user.id);
  useShiftNotices(session?.user.id);

  const today = todayISO();
  const isAdmin = profile?.role === "admin";
  const onPatients = location.pathname === "/patients";

  return (
    <>
      <header className="topbar app-header">
        <Link to="/" className="brand" aria-label="DP M&R home">
          <div>
            <div className="brand-title">DP M&amp;R</div>
            <div className="brand-sub">Pain Management &amp; Record</div>
          </div>
        </Link>
        <Link
          to="/"
          className="official-header-logo"
          aria-label="Department logo, home"
        >
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Department of Anaesthesia, Intensive Care and Pain Medicine"
          />
        </Link>
        <div className="topbar-right">
          <span className="date-pill">{today}</span>
          <button
            className="theme-btn"
            onClick={theme.toggle}
            aria-label={
              theme.effective === "dark"
                ? "Switch to light mode"
                : "Switch to dark mode"
            }
          >
            <Icon name={theme.effective === "dark" ? "sun" : "moon"} />
          </button>
          <Link to="/profile" className="pill-btn" aria-label="Your profile">
            <Icon name="user" />
            <span>
              {profile?.full_name ? initials(profile.full_name) : "Me"}
            </span>
          </Link>
        </div>
      </header>

      <OutboxBanner />
      {profile &&
        !profile.full_name.trim() &&
        !location.pathname.startsWith("/profile") && (
          <div className="banner banner-info" role="status">
            <span>Add your name so rounds show who recorded them.</span>
            <Link to="/profile" className="btn btn-outline btn-sm">
              Add name
            </Link>
          </div>
        )}
      <main id="main">
        <Outlet />
      </main>

      {onPatients && (
        <div className="fab-wrap">
          <Link to="/patients/new" className="fab" aria-label="Add patient">
            <Icon name="plus" />
            <span>New Patient</span>
          </Link>
        </div>
      )}

      <nav className="bottomnav app-nav" aria-label="Main">
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
        >
          <span className="nav-icon">
            <Icon name="board" />
          </span>
          <span className="nav-label">Dashboard</span>
        </NavLink>
        <NavLink
          to="/patients"
          end
          className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
        >
          <span className="nav-icon">
            <Icon name="users" />
          </span>
          <span className="nav-label">Patients</span>
        </NavLink>
        <NavLink
          to="/rounds"
          className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
        >
          <span className="nav-icon">
            <Icon name="clipboard" />
          </span>
          <span className="nav-label">Rounds</span>
        </NavLink>
        <NavLink
          to="/discharged"
          className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
        >
          <span className="nav-icon">
            <Icon name="archive" />
          </span>
          <span className="nav-label">Discharged</span>
        </NavLink>
        {isAdmin && (
          <NavLink
            to="/team"
            className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
          >
            <span className="nav-icon">
              <Icon name="users" />
            </span>
            <span className="nav-label">Team</span>
          </NavLink>
        )}
        <NavLink
          to="/shifts"
          className={({ isActive }) => `navbtn ${isActive ? "active" : ""}`}
        >
          <span className="nav-icon">
            <Icon name="calendar" />
          </span>
          <span className="nav-label">Shifts</span>
        </NavLink>
      </nav>
      <UpdatePrompt />
    </>
  );
}
