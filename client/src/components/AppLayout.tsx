import { SignOutButton } from "@clerk/react-router";
import { NavLink, Outlet } from "react-router";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { useNeedsConfirmationCount } from "../hooks/useNeedsConfirmationCount";

// The frame around every signed-in page: a top bar, plus a bottom tab bar on
// phones. The current page renders where <Outlet /> is.
export default function AppLayout() {
  const { user, error } = useCurrentUser();
  // Bookings that are over and waiting for "Was this completed?".
  const toConfirm = useNeedsConfirmationCount(Boolean(user));

  // While their business is shut down, there's no Dashboard (reopening is
  // on the Account page) and no "Become a provider" either.
  const closed = Boolean(user?.business_closed);
  const links = [
    { to: "/browse", label: "Browse" },
    { to: "/bookings", label: "My bookings", count: toConfirm },
    ...(closed
      ? []
      : [
          user?.is_provider
            ? { to: "/dashboard", label: "Dashboard" }
            : { to: "/become-a-provider", label: "Become a provider" },
        ]),
  ];

  // NavLink adds the "active" class when its page is open (styled gold).
  const navLinks = links.map((link) => (
    <NavLink key={link.to} to={link.to} className="nav-link">
      {link.label}
      {"count" in link && link.count ? (
        <span className="nav-count">
          <span aria-hidden="true">{link.count}</span>
          <span className="nav-visually-hidden">
            , {link.count} {link.count === 1 ? "needs" : "need"} your
            confirmation
          </span>
        </span>
      ) : null}
    </NavLink>
  ));

  return (
    <div className="app-layout">
      <header className="top-bar">
        <NavLink to="/" className="logo">
          Campus Glam
        </NavLink>
        <nav className="top-links">{navLinks}</nav>
        <div className="user-menu">
          {user && (
            <span className="user-menu-name">
              {user.full_name || user.email}
            </span>
          )}
          <NavLink to="/account" className="user-menu-link">
            Account
          </NavLink>
          <SignOutButton />
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <main className="page">
        <Outlet />
      </main>

      <nav className="bottom-tabs">{navLinks}</nav>
    </div>
  );
}
