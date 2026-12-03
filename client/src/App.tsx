import { Route, Routes } from "react-router";
import AppLayout from "./components/AppLayout";
import LegacyProviderRedirect from "./components/LegacyProviderRedirect";
import { PROVIDER_PATH } from "./lib/routes";
import AccountPage from "./pages/AccountPage";
import RequireAuth from "./components/RequireAuth";
import RequireProvider from "./components/RequireProvider";
import BecomeProviderPage from "./pages/BecomeProviderPage";
import BookingsPage from "./pages/BookingsPage";
import BrowsePage from "./pages/BrowsePage";
import DashboardPage from "./pages/DashboardPage";
import Home from "./pages/Home";
import NotFoundPage from "./pages/NotFoundPage";
import ProviderPage from "./pages/ProviderPage";
import SignInPage from "./pages/SignInPage";
import SignUpPage from "./pages/SignUpPage";

// Every page in the app is listed here. See "How to add a new page" in
// CONTRIBUTING.md.
function App() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/" element={<Home />} />
      {/* Clerk uses hash routing (/sign-in#/factor-one), so its steps
          survive a refresh. The /* only catches old sub-path links. */}
      <Route path="/sign-in/*" element={<SignInPage />} />
      <Route path="/sign-up/*" element={<SignUpPage />} />

      {/* Signed-in pages: RequireAuth checks login, AppLayout adds the nav */}
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/browse" element={<BrowsePage />} />
          {/* Ids go in the query string (/provider?id=7) so a refresh
              works on our host. See lib/routes.ts. */}
          <Route path={PROVIDER_PATH} element={<ProviderPage />} />
          <Route
            path="/providers/:id"
            element={<LegacyProviderRedirect />}
          />
          <Route path="/bookings" element={<BookingsPage />} />
          <Route path="/become-a-provider" element={<BecomeProviderPage />} />
          <Route path="/account" element={<AccountPage />} />

          {/* Providers only */}
          <Route element={<RequireProvider />}>
            <Route path="/dashboard" element={<DashboardPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;
