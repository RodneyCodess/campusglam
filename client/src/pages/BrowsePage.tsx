import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { listProviders } from "../api/providers";
import { useApi } from "../hooks/useApi";
import "../styles/browse.css";
import {
  CAMPUS_AREAS,
  CAMPUS_AREA_LABELS,
  type CampusArea,
  type ProviderListItem,
} from "../types/provider";

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_MIN = 2;
const SEARCH_MAX = 50;
const NEW_PROVIDER_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const PRICE_OPTIONS = [
  { label: "Any", value: null },
  { label: "Under $20", value: 20 },
  { label: "Under $40", value: 40 },
  { label: "Under $60", value: 60 },
] as const;

type PriceValue = (typeof PRICE_OPTIONS)[number]["value"];

const CATEGORY_LABELS: Record<string, string> = {
  braids: "Braids",
  makeup: "Makeup",
  nails: "Nails",
  lashes: "Lashes",
  haircut: "Haircut",
  skincare: "Skincare",
  hair: "Hair",
  locs: "Locs",
  other: "Other",
};

// Reads the filters from the URL, ignoring values the UI can't show.
function readFilters(params: URLSearchParams) {
  const q = (params.get("q") ?? "").slice(0, SEARCH_MAX);
  const rawArea = params.get("area");
  const area = CAMPUS_AREAS.includes(rawArea as CampusArea)
    ? (rawArea as CampusArea)
    : null;
  const rawPrice = Number(params.get("max_price"));
  const maxPrice: PriceValue =
    PRICE_OPTIONS.find((option) => option.value === rawPrice)?.value ?? null;
  return { q, area, maxPrice };
}

export default function BrowsePage() {
  const api = useApi();
  const [searchParams, setSearchParams] = useSearchParams();
  const { q: urlQ, area, maxPrice } = readFilters(searchParams);

  // The search box updates instantly; the URL (and the request) follow after
  // a pause in typing.
  const [searchText, setSearchText] = useState(urlQ);
  // When the URL's q changes from outside (back button, Clear filters), show
  // it in the box. Done during render rather than in an effect, as React
  // recommends for state that follows a prop.
  const [syncedQ, setSyncedQ] = useState(urlQ);
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    if (searchText.trim() !== urlQ) {
      setSearchText(urlQ);
    }
  }

  const [filtersOpen, setFiltersOpen] = useState(false);

  const [providers, setProviders] = useState<ProviderListItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  // Each request gets a number; responses from older requests are dropped,
  // so quick filter changes can't show stale results.
  const latestRequest = useRef(0);

  // q is only sent once it's long enough; the server rejects shorter ones.
  const apiQ = urlQ.trim().length >= SEARCH_MIN ? urlQ.trim() : undefined;
  const searchTooShort = searchText.trim().length === 1;
  const hasActiveFilters = urlQ !== "" || area !== null || maxPrice !== null;
  const activeFilterCount = (area ? 1 : 0) + (maxPrice ? 1 : 0);

  const updateParams = useCallback(
    (changes: Record<string, string | null>) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") {
            next.delete(key);
          } else {
            next.set(key, value);
          }
        }
        return next;
      });
    },
    [setSearchParams],
  );

  // Debounce: copy the search box into the URL 300ms after typing stops.
  useEffect(() => {
    const next = searchText.trim();
    if (next === urlQ) {
      return;
    }
    const timer = setTimeout(
      () => updateParams({ q: next }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [searchText, urlQ, updateParams]);

  const loadPage = useCallback(
    async (offset: number) => {
      const requestId = ++latestRequest.current;
      if (offset === 0) {
        setStatus("loading");
        setProviders([]);
        setHasMore(false);
      } else {
        setLoadingMore(true);
      }
      setLoadMoreFailed(false);

      try {
        const page = await listProviders(api, {
          q: apiQ,
          area: area ?? undefined,
          max_price: maxPrice ?? undefined,
          limit: PAGE_SIZE,
          offset,
        });
        if (requestId !== latestRequest.current) {
          return;
        }
        setProviders((prev) => {
          if (offset === 0) {
            return page.providers;
          }
          // The daily order changes at midnight; skip anyone already shown.
          const shown = new Set(prev.map((provider) => provider.id));
          return [
            ...prev,
            ...page.providers.filter((provider) => !shown.has(provider.id)),
          ];
        });
        setHasMore(page.providers.length === PAGE_SIZE);
        setStatus("ready");
      } catch {
        if (requestId !== latestRequest.current) {
          return;
        }
        if (offset === 0) {
          setStatus("error");
        } else {
          setLoadMoreFailed(true);
        }
      } finally {
        if (requestId === latestRequest.current) {
          setLoadingMore(false);
        }
      }
    },
    [api, apiQ, area, maxPrice],
  );

  // Start over from the first page whenever the search or filters change.
  useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    // Enter searches right away instead of waiting for the debounce.
    updateParams({ q: searchText.trim() });
  }

  function clearSearch() {
    setSearchText("");
    updateParams({ q: null });
  }

  function clearAll() {
    setSearchText("");
    setSearchParams(new URLSearchParams());
  }

  return (
    <div className="browse">
      <header className="browse-header">
        <h1 className="browse-title">Browse UB students</h1>
        <p className="browse-subtitle">
          Cuts, braids, nails, lashes and more, from students near you.
        </p>
      </header>

      <form
        className="browse-search"
        role="search"
        onSubmit={handleSearchSubmit}
      >
        <label htmlFor="browse-search-input" className="browse-visually-hidden">
          Search providers or services
        </label>
        <div className="browse-search-field">
          <input
            id="browse-search-input"
            className="browse-search-input"
            type="search"
            placeholder="Search providers or services"
            autoComplete="off"
            maxLength={SEARCH_MAX}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            aria-describedby={searchTooShort ? "browse-search-hint" : undefined}
          />
          {searchText !== "" && (
            <button
              type="button"
              className="browse-search-clear"
              onClick={clearSearch}
              aria-label="Clear search"
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
        {searchTooShort && (
          <p id="browse-search-hint" className="browse-search-hint">
            Type at least 2 characters to search.
          </p>
        )}
      </form>

      <button
        type="button"
        className="browse-filters-toggle"
        aria-expanded={filtersOpen}
        aria-controls="browse-filters"
        onClick={() => setFiltersOpen((open) => !open)}
      >
        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
      </button>

      <div className="browse-layout">
        <aside
          id="browse-filters"
          className={`browse-filters${filtersOpen ? " browse-filters--open" : ""}`}
          aria-label="Filters"
        >
          <div className="browse-filter-group">
            <label htmlFor="browse-area" className="browse-filter-label">
              Location
            </label>
            <select
              id="browse-area"
              className="browse-select"
              value={area ?? ""}
              onChange={(event) => updateParams({ area: event.target.value })}
            >
              <option value="">Any area</option>
              {CAMPUS_AREAS.map((value) => (
                <option key={value} value={value}>
                  {CAMPUS_AREA_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="browse-filter-group browse-fieldset">
            <legend className="browse-filter-label">Price</legend>
            <div className="browse-price-options">
              {PRICE_OPTIONS.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className="browse-option"
                  aria-pressed={maxPrice === option.value}
                  onClick={() =>
                    updateParams({
                      max_price:
                        option.value === null ? null : String(option.value),
                    })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <button
            type="button"
            className="browse-clear-filters"
            onClick={clearAll}
            disabled={!hasActiveFilters && searchText === ""}
          >
            Clear filters
          </button>
        </aside>

        <section className="browse-results" aria-label="Providers">
          <p className="browse-visually-hidden" aria-live="polite">
            {status === "loading"
              ? "Loading providers"
              : status === "error"
                ? "Couldn't load providers"
                : `${providers.length} providers shown`}
          </p>

          {status === "loading" && (
            <ul className="browse-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <li key={index} className="browse-card browse-card--skeleton">
                  <div className="browse-card-media" />
                  <div className="browse-card-body">
                    <div className="browse-skeleton-line" />
                    <div className="browse-skeleton-line browse-skeleton-line--short" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {status === "error" && (
            <div className="browse-message" role="alert">
              <p>
                Couldn't load providers. Check your connection and try again.
              </p>
              <button
                type="button"
                className="browse-button"
                onClick={() => void loadPage(0)}
              >
                Retry
              </button>
            </div>
          )}

          {status === "ready" && providers.length === 0 && (
            <div className="browse-message">
              {hasActiveFilters ? (
                <>
                  <p>No results. Try changing your search or filters.</p>
                  <button
                    type="button"
                    className="browse-button"
                    onClick={clearAll}
                  >
                    Clear
                  </button>
                </>
              ) : (
                <p>No providers yet. Check back soon.</p>
              )}
            </div>
          )}

          {status === "ready" && providers.length > 0 && (
            <>
              <ul className="browse-grid">
                {providers.map((provider) => (
                  <li key={provider.id}>
                    <ProviderCard provider={provider} />
                  </li>
                ))}
              </ul>

              {loadMoreFailed && (
                <p className="browse-load-error" role="alert">
                  Couldn't load more providers.
                </p>
              )}
              {(hasMore || loadMoreFailed) && (
                <div className="browse-load-more">
                  <button
                    type="button"
                    className="browse-button"
                    onClick={() => void loadPage(providers.length)}
                    disabled={loadingMore}
                  >
                    {loadingMore
                      ? "Loading…"
                      : loadMoreFailed
                        ? "Try again"
                        : "Load more"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ProviderCard({ provider }: { provider: ProviderListItem }) {
  const name = provider.business_name || provider.full_name;
  const isNew =
    Date.now() - new Date(provider.created_at).getTime() <
    NEW_PROVIDER_DAYS * DAY_MS;

  return (
    <Link to={`/providers/${provider.id}`} className="browse-card">
      <div className="browse-card-media">
        {provider.photo_url ? (
          <img
            className="browse-card-photo"
            src={provider.photo_url}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className="browse-monogram" aria-hidden="true">
            {initials(name)}
          </span>
        )}
        {isNew && <span className="browse-badge">New</span>}
      </div>

      <div className="browse-card-body">
        <h2 className="browse-card-name">{name}</h2>
        {provider.campus_area && (
          <p className="browse-card-area">
            {CAMPUS_AREA_LABELS[provider.campus_area]}
          </p>
        )}
        <p className="browse-card-rating">{ratingText(provider)}</p>

        {provider.categories.length > 0 && (
          <ul className="browse-chips" aria-label="Services offered">
            {provider.categories.slice(0, 3).map((category) => (
              <li key={category} className="browse-chip">
                {CATEGORY_LABELS[category] ?? category}
              </li>
            ))}
          </ul>
        )}

        <p className="browse-card-price">
          From {formatPrice(provider.min_price)}
        </p>
      </div>
    </Link>
  );
}

// "Crown & Coil" -> "CC", "Fade Lab" -> "FL", "Jordan" -> "J"
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word))
    .slice(0, 2)
    .map((word) => word.match(/[A-Za-z0-9]/)![0].toUpperCase())
    .join("");
}

// "4.3 · 3 reviews", "5.0 · 1 review", or "No reviews yet" (never 0 stars).
function ratingText({ rating_avg, review_count }: ProviderListItem): string {
  if (rating_avg === null || review_count === 0) {
    return "No reviews yet";
  }
  const noun = review_count === 1 ? "review" : "reviews";
  return `${rating_avg.toFixed(1)} · ${review_count} ${noun}`;
}

// "25.00" -> "$25", "19.99" -> "$19.99"
function formatPrice(price: string): string {
  const amount = Number(price);
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}
