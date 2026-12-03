import { Navigate, useLocation, useParams } from "react-router";
import { providerUrl } from "../lib/routes";

// Old /providers/:id URLs (links inside the app or still in someone's
// history) go to /provider?id=... instead. `replace` keeps the old URL out
// of the history, and the state (e.g. fromBrowse) is passed along.
export default function LegacyProviderRedirect() {
  const { id = "" } = useParams();
  const location = useLocation();
  return <Navigate to={providerUrl(id)} replace state={location.state} />;
}
