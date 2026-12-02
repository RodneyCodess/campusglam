import { useAuth } from "@clerk/react-router";
import { Link, useSearchParams } from "react-router";
import LoadingScreen from "../components/LoadingScreen";
import "../styles/landing.css";

const STEPS = [
  { number: "01", text: "Browse UB students" },
  { number: "02", text: "Pick a time and book" },
  { number: "03", text: "Show up and get styled" },
];

// Landing page. Signed-out visitors get Log in / Sign up; signed-in users
// (who reach it from the nav logo) get a Browse button instead.
export default function Home() {
  const { isLoaded, isSignedIn } = useAuth();
  // Set by the Account page after deleting an account.
  const [searchParams] = useSearchParams();
  const accountDeleted = searchParams.get("account") === "deleted";

  // Wait for Clerk so the buttons don't flash from signed-out to signed-in.
  if (!isLoaded) {
    return <LoadingScreen />;
  }

  return (
    <div className="landing">
      <header className="landing-topbar">
        <div className="landing-container landing-topbar-inner">
          <Link to="/" className="landing-wordmark">
            Campus Glam
          </Link>
          <nav className="landing-topbar-actions" aria-label="Account">
            {isSignedIn ? (
              <Link to="/browse" className="landing-btn landing-btn--solid">
                Browse
              </Link>
            ) : (
              <>
                <Link
                  to="/sign-in"
                  className="landing-btn landing-btn--outline"
                >
                  Log in
                </Link>
                <Link to="/sign-up" className="landing-btn landing-btn--solid">
                  Sign up
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        {accountDeleted && (
          <div className="landing-container">
            <p className="landing-notice" role="status">
              Your account was deleted.
            </p>
          </div>
        )}
        <section className="landing-logo">
          <div className="landing-container landing-logo-wrap">
            <div className="landing-logo-frame">
              <h1 className="landing-logo-title">
                <span>Campus</span>
                <em>Glam</em>
              </h1>
              <p className="landing-label landing-logo-tagline">
                Support student-owned businesses
              </p>
            </div>
          </div>
        </section>

        <section className="landing-split" aria-labelledby="landing-book-title">
          <div className="landing-container landing-split-inner">
            <div className="landing-split-book">
              <h2 id="landing-book-title" className="landing-book-title">
                <span>Book local.</span>
                <em>Book UB.</em>
              </h2>
              <Link
                to={isSignedIn ? "/browse" : "/sign-up"}
                className="landing-btn landing-btn--solid landing-btn--large"
              >
                {isSignedIn ? "Browse" : "Sign up"}
              </Link>
              <p className="landing-label landing-book-note">
                UB students only. Sign up with your @buffalo.edu email.
              </p>
            </div>

            <div className="landing-split-steps">
              <h3 className="landing-steps-title">How it works</h3>
              <ol className="landing-steps-list">
                {STEPS.map((step) => (
                  <li key={step.number} className="landing-step">
                    <span className="landing-step-number" aria-hidden="true">
                      {step.number}
                    </span>
                    <span className="landing-step-text">{step.text}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <p className="landing-label">
            © <span className="landing-footer-name">Campus Glam</span>
          </p>
          <p className="landing-label">UB students only</p>
        </div>
      </footer>
    </div>
  );
}
