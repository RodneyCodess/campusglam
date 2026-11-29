import { ClerkProvider } from '@clerk/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
// theme.css first: its font @import must lead the CSS bundle, and index.css
// must come after it so other pages keep their own --error color.
import './styles/theme.css'
import './index.css'
import App from './App.tsx'
import CurrentUserProvider from './components/CurrentUserProvider.tsx'

// Publishable keys are safe to ship to the browser. The secret key is not,
// and lives only in server/.env.
const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

if (!PUBLISHABLE_KEY) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in client/.env')
}

// BrowserRouter must wrap ClerkProvider so Clerk can navigate with React
// Router. CurrentUserProvider goes inside both because it uses each.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ClerkProvider
        publishableKey={PUBLISHABLE_KEY}
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        signInFallbackRedirectUrl="/browse"
        signUpFallbackRedirectUrl="/browse"
        afterSignOutUrl="/"
      >
        <CurrentUserProvider>
          <App />
        </CurrentUserProvider>
      </ClerkProvider>
    </BrowserRouter>
  </StrictMode>,
)

// index.html paints html and body dark inline so the first frame is never
// white. Drop that now so each page's own background (some still light)
// applies. The dark spinner in #root covers the screen until React renders.
document.documentElement.style.removeProperty('background')
document.body.style.removeProperty('background')
