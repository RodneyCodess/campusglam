import { SignUp } from "@clerk/react-router";
import "../styles/auth.css";
import { clerkAppearance } from "../styles/clerkAppearance";

export default function SignUpPage() {
  return (
    <main className="auth-screen">
      <div className="auth-stack">
        <div className="auth-intro">
          <h1 className="auth-title">
            Welcome to <em>Campus Glam</em>
          </h1>
          <p className="auth-subtitle">Sign up with your @buffalo.edu email.</p>
        </div>
        <div className="auth-form">
          {/* Hash routing: every step stays on /sign-up, so refresh works. */}
          <SignUp routing="hash" appearance={clerkAppearance} />
        </div>
      </div>
    </main>
  );
}
