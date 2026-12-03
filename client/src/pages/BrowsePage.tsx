import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { listProviders } from "../api/providers";
import CardMedia from "../components/CardMedia";
import { providerUrl } from "../lib/routes";
import { useApi } from "../hooks/useApi";
import { categoryLabel } from "../lib/categories";
import {
  formatPrice,
  isNewProvider,
  ratingText,
} from "../lib/format";
import "../styles/browse.css";
import {
  CAMPUS_AREA_LABELS,
  type CampusArea,
  type ProviderListItem,
} from "../types/provider";

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;
const PRICE_DEBOUNCE_MS = 300;
const PRICE_MAX_LENGTH = 8; // room for "1000.00"
const SEARCH_MIN = 2;
const SEARCH_MAX = 50;

// The Location filter's choices. No "both" choice: the server already
// includes providers who serve both campuses under each one.
const FILTER_AREAS: readonly CampusArea[] = ["north_campus", "south_campus"];

// The Service filter's chips, in display order. Each one is a value of a
// GET /api/providers list parameter: `haircut` (mens, womens) or `category`
// (SERVICE_CATEGORIES in server/src/validation/services.ts). Selected chips
// are ORed together by the server.
const SERVICE_FILTERS = [
  {
    id: "haircut-mens",
    label: "Men's haircuts",
    param: "haircut",
    value: "mens",
  },
  {
    id: "haircut-womens",
    label: "Women's haircuts",
    param: "haircut",
    value: "womens",
  },
  { id: "nails", label: "Nails", param: "category", value: "nails" },
  { id: "lashes", label: "Lashes", param: "category", value: "lashes" },
  { id: "makeup", label: "Makeup", param: "category", value: "makeup" },
] as const;

type ServiceFilter = (typeof SERVICE_FILTERS)[number];
type ServiceFilterId = ServiceFilter["id"];

// The values of one URL/API parameter for a selection, in chip order.
function paramValues(
  selected: readonly ServiceFilterId[],
  param: ServiceFilter["param"],
): string[] {
  return SERVICE_FILTERS.filter(
    (option) => option.param === param && selected.includes(option.id),
  ).map((option) => option.value);
}

// The category a selected Service chip stands for: both haircut chips
// match "haircut", the others match their own category.
function chipCategory(option: ServiceFilter): string {
  return option.param === "haircut" ? "haircut" : option.value;
}

// Most category pills shown on a card; the rest go in a "+N" pill.
const MAX_CARD_PILLS = 3;

// The "4+ stars" chip.
const MIN_RATING = 4;

type PriceRange = { min: number | null; max: number | null };

// Parses one price box. "" -> null (no limit); "$25", "19.99" -> a number.
function parsePrice(text: string): number | null | "negative" | "invalid" {
  const trimmed = text.trim().replace(/^\$/, "");
  if (trimmed === "") {
    return null;
  }
  if (/^-\s*\$?\d/.test(trimmed)) {
    return "negative";
  }
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) {
    return "invalid";
  }
  return Number(trimmed);
}

// Checks the Min/Max pair. Returns the range to use, or a hint explaining
// why it's ignored.
function parsePriceRange(
  minText: string,
  maxText: string,
): { range: PriceRange } | { hint: string } {
  const min = parsePrice(minText);
  const max = parsePrice(maxText);
  if (min === "negative" || max === "negative") {
    return { hint: "Prices can't be negative." };
  }
  if (min === "invalid" || max === "invalid") {
    return { hint: "Enter prices as numbers, like 25." };
  }
  if (max === 0) {
    return { hint: "Max must be more than $0." };
  }
  if (min !== null && max !== null && min > max) {
    return { hint: "Min can't be more than max." };
  }
  return { range: { min, max } };
}

// 20 -> "20", null -> "" (for the URL and the input boxes).
function priceToText(value: number | null): string {
  return value === null ? "" : String(value);
}

// Reads the filters from the URL, ignoring values the UI can't show.
function readFilters(params: URLSearchParams) {
  const q = (params.get("q") ?? "").slice(0, SEARCH_MAX);
  // Only North or South; anything else (area=both_campuses, old values)
  // means any area.
  const rawArea = params.get("area");
  const area = FILTER_AREAS.includes(rawArea as CampusArea)
    ? (rawArea as CampusArea)
    : null;
  // A hand-edited URL with a bad price range is ignored (all prices).
  const parsed = parsePriceRange(
    params.get("min_price") ?? "",
    params.get("max_price") ?? "",
  );
  const { min: minPrice, max: maxPrice } =
    "range" in parsed ? parsed.range : { min: null, max: null };
  // ?haircut=mens&category=nails,lashes. Values without a chip (old links
  // with category=braids, say) are dropped.
  const picked = {
    category: (params.get("category") ?? "").split(","),
    haircut: (params.get("haircut") ?? "").split(","),
  };
  const services: ServiceFilterId[] = SERVICE_FILTERS.filter((option) =>
    picked[option.param].includes(option.value),
  ).map((option) => option.id);
  const fourPlus = params.get("min_rating") === String(MIN_RATING);
  const newOnly = params.get("new_only") === "true";
  return { q, area, minPrice, maxPrice, services, fourPlus, newOnly };
}

export default function BrowsePage() {
  const api = useApi();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    q: urlQ,
    area,
    minPrice,
    maxPrice,
    services,
    fourPlus,
    newOnly,
  } = readFilters(searchParams);
  // Strings, so the request below only reruns when the selection changes.
  const categoryKey = paramValues(services, "category").join(",");
  const haircutKey = paramValues(services, "haircut").join(",");
  // Categories of the selected Service chips. Cards show these pills first.
  // Only affects which pills are shown, never what's searched or filtered.
  const pillPriority = [
    ...new Set(
      SERVICE_FILTERS.filter((option) => services.includes(option.id)).map(
        chipCategory,
      ),
    ),
  ];

  // "Find a service" only narrows which chips are shown; it isn't sent.
  const [serviceFind, setServiceFind] = useState("");
  const findText = serviceFind.trim().toLowerCase();
  // Selected chips stay visible so they can always be unselected.
  const visibleServices = SERVICE_FILTERS.filter(
    (option) =>
      option.label.toLowerCase().includes(findText) ||
      services.includes(option.id),
  );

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

  // Same pattern for the price boxes: they update instantly, and the URL
  // follows after a pause, but only when the range is valid.
  const [minText, setMinText] = useState(priceToText(minPrice));
  const [maxText, setMaxText] = useState(priceToText(maxPrice));
  const [syncedPrice, setSyncedPrice] = useState({
    min: minPrice,
    max: maxPrice,
  });
  if (syncedPrice.min !== minPrice || syncedPrice.max !== maxPrice) {
    setSyncedPrice({ min: minPrice, max: maxPrice });
    if (parsePrice(minText) !== minPrice) {
      setMinText(priceToText(minPrice));
    }
    if (parsePrice(maxText) !== maxPrice) {
      setMaxText(priceToText(maxPrice));
    }
  }
  const parsedPrice = parsePriceRange(minText, maxText);
  const priceHint = "hint" in parsedPrice ? parsedPrice.hint : null;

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
  const hasPriceFilter = minPrice !== null || maxPrice !== null;
  const hasActiveFilters =
    urlQ !== "" ||
    area !== null ||
    hasPriceFilter ||
    services.length > 0 ||
    fourPlus ||
    newOnly;
  const activeFilterCount =
    (services.length > 0 ? 1 : 0) +
    (area ? 1 : 0) +
    (hasPriceFilter ? 1 : 0) +
    (fourPlus ? 1 : 0) +
    (newOnly ? 1 : 0);
  const priceBoxesEmpty = minText.trim() === "" && maxText.trim() === "";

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

  // Copies a valid price range into the URL. Both bounds go together, so the
  // URL never holds a min bigger than the max.
  const applyPrice = useCallback(
    (range: PriceRange) => {
      updateParams({
        min_price: priceToText(range.min),
        max_price: priceToText(range.max),
      });
    },
    [updateParams],
  );

  // Debounce: copy the price boxes into the URL 300ms after typing stops.
  // An invalid range is ignored (the hint explains why).
  const priceValid = "range" in parsedPrice;
  const pendingMin = priceValid ? parsedPrice.range.min : null;
  const pendingMax = priceValid ? parsedPrice.range.max : null;
  useEffect(() => {
    if (!priceValid || (pendingMin === minPrice && pendingMax === maxPrice)) {
      return;
    }
    const timer = setTimeout(
      () => applyPrice({ min: pendingMin, max: pendingMax }),
      PRICE_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [priceValid, pendingMin, pendingMax, minPrice, maxPrice, applyPrice]);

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
          category: categoryKey ? categoryKey.split(",") : undefined,
          haircut: haircutKey ? haircutKey.split(",") : undefined,
          area: area ?? undefined,
          min_price: minPrice ?? undefined,
          max_price: maxPrice ?? undefined,
          min_rating: fourPlus ? MIN_RATING : undefined,
          new_only: newOnly || undefined,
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
    [
      api,
      apiQ,
      categoryKey,
      haircutKey,
      area,
      minPrice,
      maxPrice,
      fourPlus,
      newOnly,
    ],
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

  // Enter applies a valid price range right away instead of waiting.
  function handlePriceKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && "range" in parsedPrice) {
      applyPrice(parsedPrice.range);
    }
  }

  function clearPrice() {
    setMinText("");
    setMaxText("");
    updateParams({ min_price: null, max_price: null });
  }

  function toggleService(id: ServiceFilterId) {
    const next = services.includes(id)
      ? services.filter((picked) => picked !== id)
      : [...services, id];
    // Saved in chip order, so the same selection always gives the same URL.
    updateParams({
      category: paramValues(next, "category").join(","),
      haircut: paramValues(next, "haircut").join(","),
    });
  }

  function clearAll() {
    setSearchText("");
    setServiceFind("");
    setMinText("");
    setMaxText("");
    setSearchParams(new URLSearchParams());
  }

  return (
    <div className="browse">
      <header className="browse-header">
        <h1 className="browse-title">Browse UB students</h1>
        <p className="browse-subtitle">
          Find and support UB student businesses.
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
          <fieldset className="browse-filter-group browse-fieldset">
            <legend className="browse-filter-label">Service</legend>
            <label
              htmlFor="browse-service-find"
              className="browse-visually-hidden"
            >
              Find a service
            </label>
            <input
              id="browse-service-find"
              className="browse-service-find"
              type="search"
              placeholder="Find a service"
              autoComplete="off"
              maxLength={SEARCH_MAX}
              value={serviceFind}
              onChange={(event) => setServiceFind(event.target.value)}
              aria-controls="browse-service-options"
            />
            <div id="browse-service-options" className="browse-options">
              {visibleServices.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="browse-option"
                  aria-pressed={services.includes(option.id)}
                  onClick={() => toggleService(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {visibleServices.length === 0 && (
              <p className="browse-filter-note">No services match.</p>
            )}
          </fieldset>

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
              {FILTER_AREAS.map((value) => (
                <option key={value} value={value}>
                  {CAMPUS_AREA_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="browse-filter-group browse-fieldset">
            <legend className="browse-filter-label">Price</legend>
            <div className="browse-price-range">
              <div className="browse-price-field">
                <label
                  htmlFor="browse-min-price"
                  className="browse-visually-hidden"
                >
                  Minimum price
                </label>
                <div className="browse-price-input-wrap">
                  <span className="browse-price-currency" aria-hidden="true">
                    $
                  </span>
                  <input
                    id="browse-min-price"
                    className="browse-price-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="Min"
                    autoComplete="off"
                    maxLength={PRICE_MAX_LENGTH}
                    value={minText}
                    onChange={(event) => setMinText(event.target.value)}
                    onKeyDown={handlePriceKeyDown}
                    aria-invalid={priceHint !== null}
                    aria-describedby={
                      priceHint ? "browse-price-hint" : undefined
                    }
                  />
                </div>
              </div>
              <span className="browse-price-separator" aria-hidden="true">
                –
              </span>
              <div className="browse-price-field">
                <label
                  htmlFor="browse-max-price"
                  className="browse-visually-hidden"
                >
                  Maximum price
                </label>
                <div className="browse-price-input-wrap">
                  <span className="browse-price-currency" aria-hidden="true">
                    $
                  </span>
                  <input
                    id="browse-max-price"
                    className="browse-price-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="Max"
                    autoComplete="off"
                    maxLength={PRICE_MAX_LENGTH}
                    value={maxText}
                    onChange={(event) => setMaxText(event.target.value)}
                    onKeyDown={handlePriceKeyDown}
                    aria-invalid={priceHint !== null}
                    aria-describedby={
                      priceHint ? "browse-price-hint" : undefined
                    }
                  />
                </div>
              </div>
            </div>
            {priceHint && (
              <p id="browse-price-hint" className="browse-price-hint">
                {priceHint}
              </p>
            )}
            <button
              type="button"
              className="browse-clear-filters browse-price-reset"
              onClick={clearPrice}
              disabled={!hasPriceFilter && priceBoxesEmpty}
            >
              All prices
            </button>
          </fieldset>

          <fieldset className="browse-filter-group browse-fieldset">
            <legend className="browse-filter-label">Rating</legend>
            <div className="browse-options">
              <button
                type="button"
                className="browse-option"
                aria-pressed={fourPlus}
                onClick={() =>
                  updateParams({
                    min_rating: fourPlus ? null : String(MIN_RATING),
                  })
                }
              >
                {MIN_RATING}+ stars
              </button>
              <button
                type="button"
                className="browse-option"
                aria-pressed={newOnly}
                onClick={() =>
                  updateParams({ new_only: newOnly ? null : "true" })
                }
              >
                New only
              </button>
            </div>
          </fieldset>

          <button
            type="button"
            className="browse-clear-filters"
            onClick={clearAll}
            disabled={
              !hasActiveFilters &&
              searchText === "" &&
              priceBoxesEmpty &&
              serviceFind === ""
            }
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
                    <ProviderCard
                      provider={provider}
                      pillPriority={pillPriority}
                    />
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

function ProviderCard({
  provider,
  pillPriority,
}: {
  provider: ProviderListItem;
  // Categories matching the selected filters; their pills go first.
  pillPriority: readonly string[];
}) {
  const name = provider.business_name || provider.full_name || "Provider";
  const isNew = isNewProvider(provider.created_at);
  // Matching categories first, then the server's order (stable sort).
  const ordered = [...provider.categories].sort(
    (a, b) =>
      Number(pillPriority.includes(b)) - Number(pillPriority.includes(a)),
  );
  const shownPills = ordered.slice(0, MAX_CARD_PILLS);
  const hiddenPills = ordered.slice(MAX_CARD_PILLS);
  const hiddenText = `Also offers: ${hiddenPills.map(categoryLabel).join(", ")}`;

  const to = providerUrl(provider.id);
  const linkState = { fromBrowse: true };

  // Not one big link: the photo area holds carousel buttons, and buttons
  // can't go inside a link. The photo and the text are each a link to the
  // provider page instead; the text link is the card's keyboard stop.
  return (
    <div className="browse-card">
      <CardMedia
        name={name}
        servicePhotos={provider.service_photos ?? []}
        profilePhoto={provider.photo_url}
        to={to}
        linkState={linkState}
      >
        {isNew && <span className="browse-badge">New</span>}
      </CardMedia>

      <Link to={to} state={linkState} className="browse-card-body">
        <h2 className="browse-card-name">{name}</h2>
        {/* Older rows may still hold an area the app no longer offers
            ("downtown", "off_campus"); show nothing for those. */}
        {provider.campus_area && CAMPUS_AREA_LABELS[provider.campus_area] && (
          <p className="browse-card-area">
            {CAMPUS_AREA_LABELS[provider.campus_area]}
          </p>
        )}
        <p className="browse-card-rating">
          {ratingText(provider.rating_avg, provider.review_count)}
        </p>

        {provider.categories.length > 0 && (
          <ul className="browse-chips" aria-label="Services offered">
            {shownPills.map((category) => (
              <li key={category} className="browse-chip">
                {categoryLabel(category)}
              </li>
            ))}
            {hiddenPills.length > 0 && (
              <li
                className="browse-chip browse-chip--more"
                aria-label={hiddenText}
                title={hiddenText}
              >
                +{hiddenPills.length}
              </li>
            )}
          </ul>
        )}

        <p className="browse-card-price">
          From {formatPrice(provider.min_price)}
        </p>
      </Link>
    </div>
  );
}
