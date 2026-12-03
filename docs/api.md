# CampusGlam API

All endpoints live on the server (`http://localhost:4000` in development) and return JSON.

**Auth:** every endpoint below uses `requireUser`. Send the Clerk session token as `Authorization: Bearer <token>` (the client's `useApi()` does this for you).

| Status | Meaning |
|---|---|
| `401` | Not signed in. |
| `403` | Signed in, but the account hasn't been synced yet (`POST /api/users/sync`). On provider-only endpoints (marked **provider only**), also: no provider profile (a business past its [reopen window](#reopen-window-and-purge) counts as none). |
| `400` | The request was invalid. See the error format below. |
| `410` | `{ "error": "This account was deleted." }`: the account was deleted (see [DELETE /api/users/me](#delete-apiusersme)). Every endpoint answers this, except `DELETE /api/users/me` itself so a failed deletion can be retried. `POST /api/users/sync` answers it too. Also used by [`POST /api/providers/me/reopen`](#post-apiprovidersmereopen) once the reopen window has passed (the business was deleted). |

**Validation errors (400)** list problems by field. `other` holds problems not tied to a single field, such as unknown fields:

```json
{
  "error": "Invalid request",
  "fields": { "bio": ["Bio is required"] },
  "other": ["Unrecognized key: \"user_id\""]
}
```

Other errors look like `{ "error": "Provider not found." }`.

Unexpected errors answer `500` `{ "error": "Internal server error" }`. The server log for them leaves out Postgres error detail and parameters, because those can contain emails, phone numbers and addresses.

---

## Contact info

How clients and providers reach each other. There's no in-app chat.

**UB email.** Everyone's `@buffalo.edu` email (from their account) is always shared with the other person on a booking. It's added automatically: it's never stored as a contact and nobody types it.

**A contact** is one object:

```json
{ "type": "instagram", "value": "nailsbyjas", "label": null }
```

| `type` | `value` rules (what's stored) | `label` |
|---|---|---|
| `instagram` | The handle without `@` (a leading `@` is removed). Letters, numbers, `.` and `_`, up to 30. | Always `null`. |
| `phone` | US numbers become 10 digits (`+1`, spaces, `()`, `.` and `-` are removed), e.g. `"(716) 555-0123"` -> `"7165550123"`. Other numbers: `+` and 8-15 digits, e.g. `"+442079460958"`. | Always `null`. |
| `other` | Free text up to 100 characters, e.g. a username or link. | Required, up to 30 characters, e.g. `"Snapchat"`. |

Values are trimmed and can't contain control characters. Any other key in the object is a `400`. Error messages come from `server/src/shared/contact.ts` (the client uses the same file), for example `"Enter a phone number like 716 555 0123."` or `"Say what it is, e.g. Snapchat."`.

**A contact list** (a provider's `contact_methods`, a client's `contact_methods` and a booking's `client_contact_methods`) is an array of contacts: at most 3, at most one `instagram` and one `phone`, `other` may repeat (with different values), and no exact repeats. `[]` means none. Errors also come from `shared/contact.ts`, e.g. `"Add up to 3 contacts."`, `"Add one Instagram contact."` or `"That contact is listed twice."`.

**Who sees what** (checked by the API, not just hidden by the client):

| What | Who sees it | Where |
|---|---|---|
| Provider's email and `contact_methods` | The client, only on their own `confirmed` bookings | `provider_contact` in [`GET /api/appointments/mine`](#get-apiappointmentsmine) |
| Provider's `work_address` (even a private one) | The client, only on their own `confirmed` bookings whose `location_type` is `provider_place` | `provider_contact.work_address` in [`GET /api/appointments/mine`](#get-apiappointmentsmine) |
| Provider's payment handles (`payment_methods`) | The client, only on their own `confirmed` bookings | `provider_payment_methods` in [`GET /api/appointments/mine`](#get-apiappointmentsmine) |
| Client's email, the contacts they gave when booking, and their account photo | The provider, on their own incoming appointments, from the moment the request arrives (photo only while `requested`, or `confirmed` and not over) | `client` in [`GET /api/appointments/incoming`](#get-apiappointmentsincoming-provider-only) |
| Which kinds of contact and payment a provider listed (types only), and their `work_address` if they made it public | Everyone signed in | `contact_types`, `payment_types` and `work_address` in `GET /api/providers` and `GET /api/providers/:id` |

Emails, contact values and payment handles are never in the feed or on public profiles.

---

## Provider profiles

A provider profile is what makes a user a provider ("Become a provider"). Each user can have at most one.

**Fields a provider can set** (any other field, including `id`, `user_id`, `verification_status` and `photo_url`, is rejected with `400`):

| Field | Type | Rules |
|---|---|---|
| `bio` | string | Required when creating. 1–500 characters. |
| `business_name` | string or null | Optional. Up to 80 characters. `""` or `null` clears it. |
| `instagram_handle` | string or null | Optional. Letters, numbers, `.` and `_`, up to 30. A leading `@` is removed. |
| `is_accepting_bookings` | boolean | Optional. Defaults to `true`. |
| `campus_area` | string or null | Optional. Where the provider works: `north_campus`, `south_campus` or `both_campuses` (travels to both; apps show "North and South Campus"). `null` clears it. Used by the browse page's location filter. |
| `payment_methods` | array | Optional. How the provider takes payment: a list of [payment methods](#payment-methods), each type at most once. `[]` clears it. |
| `contact_methods` | array | Optional. A [contact list](#contact-info) (up to 3). How clients reach them after they accept (their UB email is added automatically). `[]` clears it. Private. |
| `work_address` | string or null | Optional. Where they work. Up to 200 characters, trimmed. `""` or `null` clears it. |
| `is_address_public` | boolean | Optional. Defaults to `false`. `true` shows `work_address` on the public profile. Otherwise only clients with a confirmed `provider_place` booking see it. |
| `is_paused` | boolean | `PATCH` only. `true` pauses the business: hidden from the feed and no new bookings; existing bookings stay. `409` `{ "error": "Your business is closed. Reopen it first." }` while it's [shut down](#post-apiprovidersmeclose-provider-only). |

**Paused and closed.** `is_paused` and `closed_at` (set by [shutting down](#post-apiprovidersmeclose-provider-only)) are on the provider's own profile. Public responses have `is_paused` and `is_closed` (`true` when `closed_at` is set) instead. Either one means: not in the feed or `GET /api/services`, no slots, and `POST /api/appointments` answers `409`. `GET /api/providers/:id` still shows them, so show "This provider isn't taking bookings" instead of Book buttons.

#### Reopen window and purge

A shut-down business can be reopened for `CLOSED_RETENTION_DAYS` days after `closed_at` (server env var, default `7`, a whole number from 0 to 3650; an invalid value stops the server at startup).

Once that window has passed, the business counts as deleted everywhere, even before the purge has run:

- Not in the feed or `GET /api/services`. `GET /api/providers/:id`, its slots and reviews, and booking its services answer `404`.
- For its owner: `GET /api/providers/me` and `PATCH /api/providers/me` answer `404`, provider-only endpoints answer `403`, and `GET /api/users/me` has `is_provider: false`.
- In the client's `GET /api/appointments/mine` and `GET /api/reviews/mine`, the provider shows as `"Deleted provider"` with no business name, contact or payment info.

**The purge** runs on server start, every 6 hours, and by hand with `npm run purge:closed` (from `server/`). It deletes the business's availability, service photos, services and profile (photo files are removed from storage afterwards, best effort). Past appointments and reviews stay: if appointments still point at the profile or services, those are kept emptied and hidden, and the profile is moved to a placeholder deleted user named `"Deleted provider"`. The owner's own account stays, with `is_provider` set to `false`, so they can become a provider again. Each provider is purged in its own transaction with `FOR UPDATE SKIP LOCKED`, so it's safe with several server copies and safe to run twice. It logs counts only.

`verification_status` starts as `pending` and is only changed by the team. Public endpoints show `pending` and `verified` providers and hide `rejected` ones.

#### Payment methods

There are no online payments: students pay the provider directly. `payment_methods` is a list of `{ "type", "handle" }`:

| `type` | `handle` rules (what's stored) |
|---|---|
| `cash`, `card` | None. Stored as `null` (anything sent is ignored). |
| `cash_app` | Letters, numbers and `_`, up to 20, with or without a leading `$`. Stored with the `$`, e.g. `"$nailsbyjas"`. |
| `venmo` | Letters, numbers, `-` and `_`, up to 30, with or without a leading `@`. Stored with the `@`, e.g. `"@nailsbyjas"`. |
| `paypal` | An email, a phone number or a PayPal username. |
| `zelle` | An email or a phone number. |

Handles are trimmed, up to 100 characters. The same type twice, an unknown type or any other key is a `400`. Error messages come from `server/src/shared/payment.ts`. Methods are returned in the order of the table above.

**Handles are private.** Only the provider sees `payment_methods` on their own profile (`POST /api/providers`, `GET /api/providers/me`, `PATCH /api/providers/me` and the profile photo endpoints, which all return the caller's own profile). Public responses have `payment_types` instead. A client gets the handles only on their own confirmed bookings, as `provider_payment_methods` in [`GET /api/appointments/mine`](#get-apiappointmentsmine).

**`payment_info` is gone.** The old free-text field is no longer accepted (sending it is a `400`) or returned. The column stays in the database, unused.

**`contact_methods` and a private `work_address` are private too.** Only the provider sees them on their own profile. A client gets `contact_methods` on their own confirmed bookings, and `work_address` only on confirmed `provider_place` bookings (see [Contact info](#contact-info)). Public responses have `contact_types` instead.

`photo_url` is the full address of the profile photo, ready for `<img src>`, or `null` when there's none. It can only be changed through the [profile photo endpoints](#profile-photo-provider-only).

### POST /api/providers

Creates a provider profile for the signed-in user and sets their `users.is_provider` to `true` in the same database transaction.

Request:

```json
{
  "bio": "Gel and acrylic nails in Ellicott.",
  "business_name": "Nails by Jasmine",
  "instagram_handle": "@nailsbyjas",
  "campus_area": "north_campus",
  "payment_methods": [{ "type": "venmo", "handle": "nailsbyjas" }, { "type": "cash" }],
  "contact_methods": [{ "type": "phone", "value": "(716) 555-0123" }],
  "work_address": "Ellicott Complex, Porter Hall",
  "is_address_public": false
}
```

Response `201`:

```json
{
  "id": 7,
  "user_id": 12,
  "business_name": "Nails by Jasmine",
  "bio": "Gel and acrylic nails in Ellicott.",
  "photo_url": null,
  "instagram_handle": "nailsbyjas",
  "verification_status": "pending",
  "is_accepting_bookings": true,
  "campus_area": "north_campus",
  "is_paused": false,
  "closed_at": null,
  "contact_methods": [{ "type": "phone", "value": "7165550123", "label": null }],
  "work_address": "Ellicott Complex, Porter Hall",
  "is_address_public": false,
  "payment_methods": [{ "type": "cash", "handle": null }, { "type": "venmo", "handle": "@nailsbyjas" }],
  "created_at": "2026-11-05T18:20:00.000Z"
}
```

Errors: `400` invalid body, `409` `{ "error": "You already have a provider profile." }` (also when their business is shut down but can still be [reopened](#post-apiprovidersmereopen)).

If the user's old business is past its [reopen window](#reopen-window-and-purge), it's purged right away and the new profile is created.

### GET /api/providers/me

The signed-in user's own profile: the same shape as the `POST` response, plus `rating_avg` and `review_count` (see [Ratings](#ratings)).

```json
{
  "id": 7,
  "user_id": 12,
  "business_name": "Nails by Jasmine",
  "bio": "Gel and acrylic nails in Ellicott.",
  "photo_url": null,
  "instagram_handle": "nailsbyjas",
  "verification_status": "pending",
  "is_accepting_bookings": true,
  "campus_area": "north_campus",
  "is_paused": false,
  "closed_at": null,
  "contact_methods": [{ "type": "phone", "value": "7165550123", "label": null }],
  "work_address": "Ellicott Complex, Porter Hall",
  "is_address_public": false,
  "payment_methods": [{ "type": "cash", "handle": null }, { "type": "venmo", "handle": "@nailsbyjas" }],
  "created_at": "2026-11-05T18:20:00.000Z",
  "rating_avg": 4.3,
  "review_count": 3
}
```

Errors: `404` `{ "error": "You don't have a provider profile yet." }`, also when the business is past its [reopen window](#reopen-window-and-purge).

### PATCH /api/providers/me

Updates the signed-in user's own profile. Send only the fields to change (at least one).

Request:

```json
{ "is_accepting_bookings": false, "business_name": null }
```

Response `200`: the full updated profile (same shape as the `POST` response).

Errors: `400` invalid body or no fields, `404` no profile (or the business is past its reopen window), `409` `is_paused` sent while the business is shut down.

### POST /api/providers/me/close (provider only)

Shuts the business down. In one database transaction it sets `closed_at` (kept if already set), sets `is_paused` to `true`, and cancels every booking of this provider that can still happen (all `requested` ones, and `confirmed` ones that haven't started) with `cancel_reason` `"Provider closed their business"`. Appointments that already started or ended, and reviews, are kept. Safe to call twice.

Request (the person typed SHUT DOWN to confirm):

```json
{ "confirm": "SHUT DOWN" }
```

Response `200`: the full updated profile (same shape as the `POST /api/providers` response), with `closed_at` set.

Errors: `400` missing or wrong `confirm`.

It can be reopened for `CLOSED_RETENTION_DAYS` days (see [Reopen window and purge](#reopen-window-and-purge)). The app tells the provider: "Your profile is hidden and open bookings are cancelled. You have 7 days to reopen. After that, your business is deleted for good."

### POST /api/providers/me/reopen

Undoes a shutdown or pause: clears `closed_at` and sets `is_paused` to `false` (fine to call on an open business). Bookings cancelled at shutdown stay cancelled. No body. Response `200`: the full updated profile.

Not marked provider only, so it can answer `410` for a business that's gone.

Errors:
- `404` `{ "error": "You don't have a provider profile yet." }`
- `410` once the [reopen window](#reopen-window-and-purge) has passed, e.g. `{ "error": "It's been more than 7 days since you closed your business, so it was deleted. You can become a provider again." }`

### GET /api/providers/:id

One provider's public profile, with their active services (`[]` if none). `:id` is the provider profile's `id`, not the user's. Never includes email, `user_id`, `clerk_user_id`, `payment_methods` (the handles), `contact_methods` or a private `work_address`.

Response `200`:

```json
{
  "id": 7,
  "full_name": "Jasmine Lee",
  "business_name": "Nails by Jasmine",
  "bio": "Gel and acrylic nails in Ellicott.",
  "photo_url": null,
  "instagram_handle": "nailsbyjas",
  "verification_status": "pending",
  "is_accepting_bookings": true,
  "campus_area": "north_campus",
  "is_paused": false,
  "is_closed": false,
  "contact_types": ["phone"],
  "payment_types": ["cash", "venmo"],
  "work_address": null,
  "created_at": "2026-11-05T18:20:00.000Z",
  "rating_avg": 4.3,
  "review_count": 3,
  "services": [
    {
      "id": 3,
      "category": "nails",
      "title": "Gel manicure",
      "description": null,
      "price": "25.00",
      "duration_min": 60,
      "audience": "all",
      "images": [
        {
          "id": 31,
          "url": "https://campusglam-photos.s3.us-east-1.amazonaws.com/services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg",
          "display_order": 0
        }
      ]
    }
  ]
}
```

`price` is a string (e.g. `"25.00"`) because Postgres sends decimals as text to avoid rounding errors. Use `Number(price)` to do math with it.

`images` are the service's photos, cover first (see [Service photos](#service-photos-provider-only)).

`contact_types` lists which kinds of contact the provider added, never the values: distinct, sorted A-Z, `[]` if none. Their UB email is always shared too, so show something like "Phone and email after they accept". `payment_types` lists which payment methods the provider takes, never the handles: distinct, in the order cash, card, cash_app, venmo, paypal, zelle, `[]` if none. `work_address` is `null` unless the provider made it public. All three are also in the `GET /api/providers` feed.

Errors: `400` `:id` isn't a positive whole number, `404` `{ "error": "Provider not found." }` (also for rejected providers).

### GET /api/providers

The browse feed. Lists every visible provider (not `rejected`) who has at least one active service, with a summary of their services. Same public fields as `GET /api/providers/:id` (so no payment handles), without `services`, plus `categories`, `min_price`, `service_count` and `service_photos`.

Query parameters (all optional):

| Parameter | Rules |
|---|---|
| `q` | Search text, 2–50 characters after trimming. Case-insensitive. `%` and `_` are matched as plain characters. |
| `category` | Service categories, comma-separated (`category=braids,nails`) or repeated (`category=braids&category=nails`). Each must be one of `braids`, `makeup`, `nails`, `lashes`, `haircut`, `skincare`, `hair`, `locs`, `other`. Duplicates are ignored. Services in one of them count (see `haircut` for how the two combine). |
| `haircut` | Haircut audiences, comma-separated or repeated like `category`. Each must be `mens` or `womens`. `mens` counts `haircut` services whose `audience` is `mens` or `all`; `womens` counts those whose `audience` is `womens` or `all`. |
| `min_price` | Number, 0 or more. Only services priced at or above it count. Can't be more than `max_price`. |
| `max_price` | Number more than 0. Only services priced at or below it count. |
| `area` | `north_campus`, `south_campus` or `both_campuses`. `north_campus` and `south_campus` also list `both_campuses` providers; `both_campuses` lists only those. |
| `min_rating` | Number from 1 to 5. Only providers whose `rating_avg` is at least this are listed. Providers with no reviews are left out. |
| `new_only` | `true` or `false` (default). When `true`, only providers created in the last 14 days are listed. |
| `limit` | 1–50, default 20. |
| `offset` | Default 0. |

**Which providers are listed.** Call a provider's active services, limited, when `category` or `haircut` is given, to services that match at least one of them (a `category` in the list, OR a `haircut` service for a chosen audience), then to `price >= min_price` when `min_price` is given and `price <= max_price` when `max_price` is given (both inclusive), their *matching services*. A provider is listed only if they have at least one matching service, and, when `q` is given, `q` appears in their `business_name` or `full_name`, or in the `title` or `category` of one of their matching services. When `area` is given, only providers with that `campus_area` (or `both_campuses`, for a North or South filter) are listed (providers with no area are left out). When `min_rating` is given, it's compared with the rounded `rating_avg` the response shows, so a provider shown as `4.0` passes `min_rating=4`. When `new_only=true`, only providers whose `created_at` is less than 14 days before now are listed (the same rule as the browse page's "New" badge). Paused and closed providers, and deleted accounts, are never listed.

**Order.** A daily shuffle: providers are sorted by `md5(id || today's date)`, then `id`, where today's date is the date in `America/New_York` (`YYYY-MM-DD`). The order changes each day, and stays the same all day, so paging with `limit` and `offset` never repeats or skips a provider. Searches and filters use the same order. The order changes at midnight New York time, so someone paging across midnight may see a provider twice.

Example: `GET /api/providers?q=braids&category=braids,locs&haircut=womens&min_price=20&max_price=60&area=south_campus&min_rating=4&new_only=true&limit=12&offset=0`

Response `200`:

```json
{
  "providers": [
    {
      "id": 7,
      "full_name": "Jasmine Lee",
      "business_name": "Nails by Jasmine",
      "bio": "Gel and acrylic nails in Ellicott.",
      "photo_url": null,
      "instagram_handle": "nailsbyjas",
      "verification_status": "pending",
      "is_accepting_bookings": true,
      "campus_area": "north_campus",
      "is_paused": false,
      "is_closed": false,
      "contact_types": ["phone"],
      "payment_types": ["cash", "venmo"],
      "work_address": null,
      "created_at": "2026-11-05T18:20:00.000Z",
      "rating_avg": null,
      "review_count": 0,
      "categories": ["nails", "other"],
      "min_price": "25.00",
      "service_count": 3,
      "service_photos": [
        "https://photos.example.com/services/12/a1b2.jpg",
        "https://photos.example.com/services/15/c3d4.jpg"
      ]
    }
  ],
  "limit": 20,
  "offset": 0
}
```

| Field | Meaning |
|---|---|
| `categories` | Distinct categories of all the provider's active services, sorted A–Z. Not limited by `category`, `haircut`, `min_price` or `max_price`. |
| `min_price` | Lowest price among the matching services, as a string like `"25.00"` (same as other prices). |
| `service_count` | Number of matching services. |
| `service_photos` | Up to 6 photo URLs from **all** the provider's active services (not limited by the filters; hidden services' photos are never included): each service's cover first, services oldest first, then each service's second photo, and so on. `[]` if they have none. Loaded with one extra query for the whole page. For the card image, use these, else `photo_url`, else the provider's initials. |

There's no total count. If a page comes back with fewer than `limit` providers, it's the last page.

Errors: `400` invalid `q`, `category`, `haircut`, `min_price`, `max_price`, `area`, `min_rating`, `new_only`, `limit` or `offset` (for example, `q` shorter than 2 characters, an unknown `category`, or `min_price` more than `max_price`).

### Ratings

`GET /api/providers`, `GET /api/providers/:id` and `GET /api/providers/me` include:

| Field | Meaning |
|---|---|
| `rating_avg` | Average of the provider's review ratings, rounded to 1 decimal (e.g. `4.3`). `null` when they have no reviews yet. Show "No reviews yet" rather than 0 stars. |
| `review_count` | Number of reviews. `0` when none. |

They're computed from `reviews` every time they're read (nothing is stored), in the same query as the provider data.

---

## Services

A service is something a provider offers, like "Gel manicure". Endpoints marked **provider only** also use `requireProvider`. If the signed-in user has no provider profile, they get `403` `{ "error": "You need a provider profile to do this. Become a provider first." }`.

**Fields a provider can set** (any other field, including `id` and `provider_id`, is rejected with `400`):

| Field | Type | Rules |
|---|---|---|
| `category` | string | Required when creating. One of: `braids`, `makeup`, `nails`, `lashes`, `haircut`, `skincare`, `hair`, `locs`, `other`. |
| `title` | string | Required when creating. 1�80 characters. |
| `description` | string or null | Optional. Up to 1000 characters. `""` or `null` clears it. |
| `price` | number | Required when creating. More than 0, up to 1000, at most 2 decimal places (e.g. `25` or `19.99`). |
| `duration_min` | integer | Required when creating. Whole minutes, 5�480. |
| `audience` | string | Optional. Who the service is for: `mens`, `womens` or `all`. Defaults to `all` when creating. Meant for `haircut` services (the browse page's Men's and Women's haircut filters use it), but any service may set it. |
| `is_active` | boolean | `PATCH` only. `false` hides the service; `true` brings it back. |

`price` is sent as a number but returned as a string like `"19.99"`, which is how Postgres returns decimals.

### POST /api/services (provider only)

Creates a service for the signed-in provider. The service always belongs to the caller's own provider profile.

Request:

```json
{
  "category": "nails",
  "title": "Gel manicure",
  "description": "Includes shaping and cuticle care.",
  "price": 25,
  "duration_min": 60
}
```

Response `201`:

```json
{
  "id": 3,
  "provider_id": 7,
  "category": "nails",
  "title": "Gel manicure",
  "description": "Includes shaping and cuticle care.",
  "price": "25.00",
  "duration_min": 60,
  "audience": "all",
  "is_active": true,
  "created_at": "2026-11-05T19:00:00.000Z"
}
```

Errors: `400` invalid body.

### GET /api/services/mine (provider only)

All of the caller's services, including inactive (deleted) ones, newest first.

Response `200`: an array of services (same shape as the `POST` response), each with its `images` (cover first, `[]` if none; see [Service photos](#service-photos-provider-only)).

```json
[
  {
    "id": 3,
    "provider_id": 7,
    "category": "nails",
    "title": "Gel manicure",
    "description": "Includes shaping and cuticle care.",
    "price": "25.00",
    "duration_min": 60,
    "audience": "all",
    "is_active": false,
    "created_at": "2026-11-05T19:00:00.000Z",
    "images": []
  }
]
```

### PATCH /api/services/:id (provider only)

Updates one of the caller's own services. Send only the fields to change (at least one). Send `{ "is_active": true }` to reactivate a deleted service.

Request:

```json
{ "price": 30, "duration_min": 75 }
```

Response `200`: the full updated service (same shape as the `POST` response).

Errors: `400` invalid id or body, `404` `{ "error": "Service not found." }`. The `404` is returned both when the service doesn't exist and when it belongs to another provider, so nobody can tell which ids exist.

### DELETE /api/services/:id (provider only)

Soft-deletes one of the caller's own services: it sets `is_active` to `false` instead of removing the row, so past appointments that point at it stay intact. Deleting an already-inactive service still succeeds.

Response `200`: the service, now with `"is_active": false`.

Errors: `400` invalid id, `404` `{ "error": "Service not found." }` (same rule as `PATCH`).

### GET /api/services

Services for the browse page, newest first. Only active services, from providers who aren't rejected, are accepting bookings, and aren't paused or closed. Never includes emails, `user_id` or `clerk_user_id`.

Query parameters (all optional):

| Parameter | Rules |
|---|---|
| `category` | One of the categories above. |
| `max_price` | Number more than 0. Returns services priced at or below it. |
| `limit` | 1�50, default 20. |
| `offset` | Default 0. |

Example: `GET /api/services?category=nails&max_price=40&limit=20`

Response `200`:

```json
{
  "services": [
    {
      "id": 3,
      "category": "nails",
      "title": "Gel manicure",
      "description": "Includes shaping and cuticle care.",
      "price": "25.00",
      "duration_min": 60,
      "audience": "all",
      "created_at": "2026-11-05T19:00:00.000Z",
      "provider": {
        "id": 7,
        "full_name": "Jasmine Lee",
        "business_name": "Nails by Jasmine"
      },
      "images": [
        {
          "id": 31,
          "url": "https://campusglam-photos.s3.us-east-1.amazonaws.com/services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg",
          "display_order": 0
        }
      ]
    }
  ],
  "limit": 20,
  "offset": 0
}
```

`provider.id` is the provider profile id, so it can be used with `GET /api/providers/:id`.

`images` are the service's photos, cover first, `[]` if none (see [Service photos](#service-photos-provider-only)). The `POST`, `PATCH` and `DELETE` service responses don't include `images`.

Errors: `400` invalid `category`, `max_price`, `limit` or `offset`.

---

## Photo uploads

Service photos and profile photos are uploaded **straight from the browser to storage** (Amazon S3 in production, SeaweedFS locally), not through our server. Our server only hands out a short-lived, signed upload form and checks the result afterwards. This keeps big files off the API server.

Rules for every photo: **JPEG, PNG or WebP, at most 5 MB.** Photos are public: anyone with a photo's URL can open it (URLs contain a random id, so they can't be guessed).

### The flow (3 steps)

1. **Ask for an upload form:** `POST .../upload` with the file's type and size. You get back `upload.url`, `upload.fields` and a `key`. The form stops working at `expires_at`, 5 minutes later.
2. **Send the file to storage:** a `multipart/form-data` `POST` to `upload.url` containing **every field in `upload.fields`, unchanged, then the file last, named `file`**. Use plain `fetch`, not `useApi()`: storage must not get our `Authorization` header or a JSON body. Storage answers `204` on success. It rejects (`400`/`403`) a file over 5 MB, a different `Content-Type`, or an expired form.
3. **Confirm:** `POST` the `key` back to our server. It checks the file really is in storage, is at most 5 MB, and really is a JPEG/PNG/WebP (by its first bytes, not just its name), then saves it.

```ts
// Inside a component: const api = useApi();
const photo = await preparePhoto(file); // see "Location privacy" below

// 1. Ask for an upload form.
const { upload, key } = await api<PhotoUpload>(
  `/api/services/${serviceId}/images/upload`,
  { method: "POST", body: { content_type: photo.type, size: photo.size } },
);

// 2. Send the file straight to storage. Fields first, file last.
const form = new FormData();
for (const [name, value] of Object.entries(upload.fields)) {
  form.append(name, value);
}
form.append("file", photo);
const stored = await fetch(upload.url, { method: "POST", body: form });
if (!stored.ok) throw new Error("Upload failed. Try a smaller JPEG, PNG or WebP.");

// 3. Confirm, which saves the photo.
const image = await api<ServiceImage>(`/api/services/${serviceId}/images`, {
  method: "POST",
  body: { key },
});
```

The upload response looks like this (same shape for both kinds of photo):

```json
{
  "upload": {
    "url": "https://campusglam-photos.s3.us-east-1.amazonaws.com/",
    "fields": {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
      "bucket": "campusglam-photos",
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": "...",
      "X-Amz-Date": "20261128T050712Z",
      "key": "services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg",
      "Policy": "...",
      "X-Amz-Signature": "..."
    }
  },
  "key": "services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg",
  "expires_at": "2026-11-28T05:12:12.000Z"
}
```

Treat `upload.fields` as opaque: send them all, don't add or change any.

**Upload request body** (both kinds of photo), checked before any upload starts:

| Field | Rules |
|---|---|
| `content_type` | `image/jpeg`, `image/png` or `image/webp`. |
| `size` | The file's size in bytes (`file.size`), 1 to 5242880 (5 MB). |

### Location privacy: strip metadata before uploading

Phone photos usually carry **EXIF metadata, often including the GPS location where the photo was taken**. These files are public and skip our server, so **the client must remove metadata before uploading.** Re-drawing the image on a canvas and exporting it does that: the new file contains only pixels. Resizing at the same time keeps uploads small and fast.

```ts
// Returns a new JPEG with no metadata, at most `maxWidth` pixels wide.
async function preparePhoto(file: File, maxWidth = 1600): Promise<Blob> {
  // "from-image" applies the EXIF rotation before it's thrown away, so
  // portrait phone photos don't end up sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't read that image."))),
      "image/jpeg",
      0.85,
    ),
  );
}
```

Use the returned blob's `type` and `size` in step 1, and upload the blob, never the original file. Exporting as JPEG also turns other formats the browser can open (like iPhone HEIC in Safari) into an allowed type. Use 1600 px for service photos and something like 800 px for profile photos.

### Service photos (provider only)

Each service can have up to **6** photos. They're listed in `images` on `GET /api/services`, `GET /api/services/mine` and `GET /api/providers/:id`, in order. The first one is the cover. A new photo goes last. The browse feed (`GET /api/providers`) also has a short list of them per provider, as `service_photos`.

| Field | Meaning |
|---|---|
| `id` | The photo's id, for deleting it. |
| `url` | Full public address, ready for `<img src>`. |
| `display_order` | Its position. Sort is already done for you; numbers can have gaps after deletes. |

All three endpoints answer `404` `{ "error": "Service not found." }` if the service doesn't exist **or isn't yours** (same as `PATCH /api/services/:id`).

#### POST /api/services/:id/images/upload

Step 1. Body: `{ "content_type": "image/jpeg", "size": 734003 }`. Response `200`: the upload response above, with a key under `services/<id>/`.

Errors: `400` invalid type or size, `404`, `409` `{ "error": "A service can have at most 6 photos. Delete one first." }`.

#### POST /api/services/:id/images

Step 3. Body: `{ "key": "services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg" }`.

Response `201`:

```json
{
  "id": 31,
  "url": "https://campusglam-photos.s3.us-east-1.amazonaws.com/services/3/0b6e1c2a-5d4f-4e8b-9a37-2f1c8d9e4a10.jpg",
  "display_order": 0
}
```

Errors:

- `400` `{ "error": "That key wasn't issued for this service's photos." }`: the key isn't one the upload endpoint made for this service.
- `400` `{ "error": "We couldn't find that upload. Upload the file first, then confirm it." }`: nothing was uploaded under that key (for example, storage rejected it).
- `400` `{ "error": "Photo must be a JPEG, PNG or WebP image." }` or `{ "error": "Photo must be 5 MB or smaller." }`: the stored file failed the checks. It's deleted.
- `404`.
- `409` `{ "error": "This photo is already saved." }`, or the 6-photo limit (checked again here, so two uploads at once can't both become photo 7).

#### DELETE /api/services/:id/images/:imageId

Deletes the photo and its file. Response `204` (no body). Errors: `400` invalid ids, `404` service not found, `404` `{ "error": "Image not found." }` (no such photo on that service).

### Profile photo (provider only)

A provider has at most one profile photo, shown as `photo_url` on their profile. These endpoints use the signed-in user's own profile. Without one, they answer `403` (like other provider-only endpoints).

#### POST /api/providers/me/photo/upload

Step 1. Body: `{ "content_type": "image/jpeg", "size": 182044 }`. Response `200`: the upload response above, with a key under `providers/<profile id>/`.

Errors: `400` invalid type or size.

#### POST /api/providers/me/photo

Step 3. Body: `{ "key": "providers/7/5c1d...e2.jpg" }`. Makes it the profile photo. If there was an old photo, its file is deleted.

Response `200`: the full updated profile (same shape as `PATCH /api/providers/me`), with the new `photo_url`.

Errors: `400` `{ "error": "That key wasn't issued for your profile photo." }`, or the same upload/type/size errors as service photos.

#### DELETE /api/providers/me/photo

Removes the profile photo and its file (`photo_url` becomes `null`). Fine to call when there's no photo. Response `200`: the full updated profile.

### Account photo

Any signed-in user (client or provider) can have one account photo. It's `photo_url` in [`GET /api/users/me`](#get-apiusersme-and-post-apiuserssync). Providers see it on incoming requests and upcoming bookings (see [Contact info](#contact-info)). Same flow, types and size limit as the profile photo.

#### POST /api/users/me/photo/upload

Step 1. Body: `{ "content_type": "image/jpeg", "size": 182044 }`. Response `200`: the upload response above, with a key under `users/<user id>/`.

Errors: `400` invalid type or size.

#### POST /api/users/me/photo

Step 3. Body: `{ "key": "users/12/5c1d...e2.jpg" }`. Makes it the account photo. If there was an old photo, its file is deleted (best effort).

Response `200`: the user (same shape as `GET /api/users/me`), with the new `photo_url`.

Errors: `400` `{ "error": "That key wasn't issued for your account photo." }`, or the same upload/type/size errors as service photos.

#### DELETE /api/users/me/photo

Removes the account photo and its file (`photo_url` becomes `null`). Fine to call when there's no photo. Response `200`: the user.

### When photo storage isn't configured

In local development, the nine photo endpoints above answer `503` `{ "error": "Photo uploads aren't set up on this server. ..." }` until the `STORAGE_*` variables are set (see CONTRIBUTING.md). In production the server won't start without them.

---

## Availability and slots

**Time zone:** CampusGlam runs on New York time (`America/New_York`).
- **Weekly hours** like `"10:00"` are New York wall-clock times.
- **Dates** like `2026-11-20` are New York calendar days.
- **Timestamps** in responses carry their offset: `-05:00` in winter (EST), `-04:00` in summer (EDT).

The server never uses its own time zone for this math.

`day_of_week`: `0` = Sunday, `1` = Monday, � `6` = Saturday.

### PUT /api/availability/mine (provider only)

Replaces the caller's **whole** weekly schedule with the list sent. The old blocks are deleted and the new ones saved in one transaction. Send `{ "blocks": [] }` for "no availability".

Rules for each block:
- `start_time` is `"HH:MM"` on the hour or half hour, 24-hour clock.
- `end_time` follows the same format, or `"24:00"` for midnight.
- Start must be before end.

Blocks on the same day may touch (`10:00�12:00` and `12:00�14:00`) but not overlap. At most 10 blocks per day and 70 in total.

Request:

```json
{
  "blocks": [
    { "day_of_week": 1, "start_time": "10:00", "end_time": "12:00" },
    { "day_of_week": 1, "start_time": "12:00", "end_time": "14:00" },
    { "day_of_week": 4, "start_time": "17:00", "end_time": "21:00" }
  ]
}
```

Response `200` (the saved schedule, sorted by day, then start time):

```json
{
  "time_zone": "America/New_York",
  "blocks": [
    { "id": 11, "day_of_week": 1, "start_time": "10:00", "end_time": "12:00" },
    { "id": 12, "day_of_week": 1, "start_time": "12:00", "end_time": "14:00" },
    { "id": 13, "day_of_week": 4, "start_time": "17:00", "end_time": "21:00" }
  ]
}
```

Errors: `400` invalid body. Problems inside a block appear under `fields.blocks`, e.g. `"Overlaps 10:00-12:00 on the same day"`.

### GET /api/availability/mine (provider only)

The caller's weekly schedule, in the same shape as the `PUT` response.

### GET /api/providers/:id/availability

A provider's weekly schedule, in the same shape as above. Same visibility as `GET /api/providers/:id`: rejected providers return `404`.

Errors: `400` invalid id, `404` `{ "error": "Provider not found." }`.

### GET /api/providers/:id/slots?service_id=&date=YYYY-MM-DD

Bookable start times for one service on one New York date.

- **The service:** `service_id` must be an active service belonging to this provider.
- **The date:** `date` must be from today to 60 days ahead (New York time).
- **How slots are built:**
  - Slots start every 30 minutes from the beginning of the day's hours. Touching blocks count as one continuous block.
  - The whole service (`duration_min`) must fit before the block ends.
- **What's removed:**
  - Slots that overlap a `requested` or `confirmed` appointment.
  - Slots starting less than 2 hours from now.
- **Daylight saving days:**
  - On the spring-forward day, the missing 2:00�2:59 AM times are skipped.
  - On the fall-back day, 1:00�1:59 AM is offered once, as the first (EDT) occurrence.

Example: `GET /api/providers/7/slots?service_id=3&date=2026-11-16`

Response `200`:

```json
{
  "date": "2026-11-16",
  "time_zone": "America/New_York",
  "service_id": 3,
  "duration_min": 60,
  "slots": [
    {
      "start_time": "10:00",
      "label": "10:00 AM",
      "start_at": "2026-11-16T10:00:00-05:00",
      "end_at": "2026-11-16T11:00:00-05:00"
    },
    {
      "start_time": "10:30",
      "label": "10:30 AM",
      "start_at": "2026-11-16T10:30:00-05:00",
      "end_at": "2026-11-16T11:30:00-05:00"
    }
  ]
}
```

Show `label` to users. Send `start_at` back to the server when booking.

`slots` is `[]` when the provider has no hours that day or everything is taken.

Errors:
- `400`: invalid id, `service_id` or `date`, or a date outside today to 60 days ahead.
- `404`: `{ "error": "Provider not found." }`, or `{ "error": "Service not found for this provider." }` when the service is inactive or belongs to someone else.
- `409`: `{ "error": "This provider isn't taking bookings right now." }` when the provider is paused or closed, or `{ "error": "This provider isn't accepting bookings right now." }` when bookings are switched off.

---

## Appointments (booking requests)

### Status rules

```
                 accept (provider, before start)            complete (provider, after start)
   requested ───────────────────────────────────▶ confirmed ─────────────────────────────▶ completed
      │  │                                            │
      │  └── decline (provider, any time) ──▶ declined │
      │                                               │
      └──────── cancel (client or provider, before start) ───────▶ cancelled

   confirmed --confirm-completion (client, after end)----> completed
   confirmed --report-not-completed (client, after end)--> cancelled
```

| Action | From | To | Who | When |
|---|---|---|---|---|
| accept | `requested` | `confirmed` | provider | before `start_at` |
| decline | `requested` | `declined` | provider | any time |
| cancel | `requested` or `confirmed` | `cancelled` | client or provider | before `start_at` |
| complete | `confirmed` | `completed` | provider | after `start_at` |
| confirm-completion | `confirmed` | `completed` | client | after `end_at` |
| report-not-completed | `confirmed` | `cancelled` | client | after `end_at` |

- Any other change returns `409` with a message naming the current status, e.g. `"Only requested appointments can be accepted (this one is confirmed)."`
- Times are compared in Postgres. `end_at` is `start_at` + the service's duration, set at booking.
- `completed_by` records who completed it: `"provider"` (complete) or `"client"` (confirm-completion); `null` otherwise.
- `no_show` exists in the schema but no endpoint sets it yet.
- The system also cancels bookings, outside these rules: when a provider [shuts down](#post-apiprovidersmeclose-provider-only) and when an account is [deleted](#delete-apiusersme). Those get a `cancel_reason` (`"Provider closed their business"` or `"Account deleted"`). report-not-completed sets `"Student reported the appointment did not take place"`. It's `null` for ordinary cancels.
- `requested` and `confirmed` appointments hold their time slot; the other statuses free it.

Status-change endpoints return `404` `{ "error": "Appointment not found." }` when the appointment isn't yours. That's the same answer as for an appointment that doesn't exist.

### POST /api/appointments

A client requests a booking.
- **The server sets:** `client_id` (you), `provider_id`, `end_at` (start + the service's duration), `price` (copied from the service now, so later price changes don't affect this booking), and `status` (`requested`). Sending any of these is a `400`.
- **`start_at`** must be exactly one of the times `GET /api/providers/:id/slots` currently offers for that service. Use a slot's `start_at` value.

Request:

```json
{
  "service_id": 3,
  "start_at": "2026-11-16T10:00:00-05:00",
  "location_type": "campus_spot",
  "location_details": "Capen Hall, 2nd floor lounge",
  "client_notes": "I have long hair.",
  "client_contact_methods": [{ "type": "instagram", "value": "@samrivera" }],
  "save_contact": true
}
```

| Field | Rules |
|---|---|
| `service_id` | Required. A whole number. |
| `start_at` | Required. ISO timestamp with offset or `Z`. |
| `location_type` | Required. `provider_place`, `client_place` or `campus_spot`. |
| `location_details` | Optional. Up to 200 characters. |
| `client_notes` | Optional. Up to 500 characters. |
| `client_contact_methods` | Optional. A [contact list](#contact-info): how the provider can reach the client, besides their UB email. `[]` or leaving it out means none. (`client_contact_type`, `client_contact_value` and `client_contact_label` were removed; sending them is a `400`.) |
| `save_contact` | Optional boolean. `true` also saves the same list as the account's contacts (`contact_methods` in `GET /api/users/me`), in the same transaction. Ignored when the list is empty or missing. |

The list is copied onto the booking as `client_contact_methods` (`[]` when none was given). Later changes to the account's contacts don't change bookings already made.

Response `201`:

```json
{
  "id": 21,
  "client_id": 12,
  "provider_id": 7,
  "service_id": 3,
  "start_at": "2026-11-16T10:00:00-05:00",
  "end_at": "2026-11-16T11:00:00-05:00",
  "status": "requested",
  "price": "25.00",
  "location_type": "campus_spot",
  "location_details": "Capen Hall, 2nd floor lounge",
  "client_notes": "I have long hair.",
  "is_paid": false,
  "cancel_reason": null,
  "completed_by": null,
  "client_contact_methods": [{ "type": "instagram", "value": "samrivera", "label": null }],
  "created_at": "2026-11-05T20:00:00.000Z"
}
```

In every appointment response, `start_at` and `end_at` are New York time with the offset, in the same format as the slots endpoint: `-05:00` in winter (EST), `-04:00` in summer (EDT). `created_at` stays in UTC (`Z`).

Errors:
- `400` invalid body (including an invalid contact list, listed under `client_contact_methods`)
- `400` `{ "error": "You can't book your own service." }`
- `400` `{ "error": "That time isn't available." }` when it isn't an open slot: wrong time, outside hours, already taken, under 2 hours away, or more than 60 days ahead
- `404` `{ "error": "Service not found." }` (inactive, or the provider is rejected)
- `409` `{ "error": "This provider isn't taking bookings right now." }` when the provider is paused or closed (checked again when the booking is saved, so a shutdown at the same moment can't let one through)
- `409` `{ "error": "This provider isn't accepting bookings right now." }`
- `409` `{ "error": "That time was just taken. Please pick another slot." }` when someone booked an overlapping time a moment earlier
- `409` `{ "error": "You already have a booking that overlaps this time." }`

### GET /api/appointments/mine

Your bookings as a client.

Query parameters (all optional):

| Parameter | Rules |
|---|---|
| `status` | One status value, e.g. `confirmed`. |
| `when` | `upcoming` (starts now or later, soonest first) or `past` (already started, most recent first). Without it: all, newest start first. |
| `limit`, `offset` | Same as other lists (1–50, default 20). |

Example: `GET /api/appointments/mine?when=upcoming`

Response `200`:

```json
{
  "appointments": [
    {
      "id": 21,
      "status": "requested",
      "start_at": "2026-11-16T10:00:00-05:00",
      "end_at": "2026-11-16T11:00:00-05:00",
      "price": "25.00",
      "location_type": "campus_spot",
      "location_details": "Capen Hall, 2nd floor lounge",
      "client_notes": "I have long hair.",
      "cancel_reason": null,
      "created_at": "2026-11-05T20:00:00.000Z",
      "service": { "id": 3, "title": "Gel manicure", "category": "nails" },
      "provider": { "id": 7, "full_name": "Jasmine Lee", "business_name": "Nails by Jasmine", "is_deleted": false },
      "provider_payment_methods": null,
      "provider_contact": null
    }
  ],
  "limit": 20,
  "offset": 0
}
```

If the provider deleted their account, `provider.is_deleted` is `true`, `full_name` is `"Deleted user"` and `business_name` is `null`. If their business is past its [reopen window](#reopen-window-and-purge) (purged or not), it's the same but `full_name` is `"Deleted provider"`. Either way there's no contact or payment info. Don't link to their profile (it's a `404`). The same goes for `client` in `/incoming` (deleted accounts only).

`provider_payment_methods` is how to pay the provider: their [payment methods](#payment-methods) with handles, e.g. `[{ "type": "cash", "handle": null }, { "type": "venmo", "handle": "@nailsbyjas" }]` (`[]` if none). It's only filled in when `status` is `confirmed` (and the provider's account isn't deleted), and is `null` otherwise (as in the `requested` example above). The status check happens in the database query, so handles are never sent for other statuses. (`provider_payment_info` was removed.)

`provider_contact` is how to reach the provider. It's only filled in when `status` is `confirmed` (and the provider's account isn't deleted), and is `null` otherwise, also decided in the database query:

```json
"provider_contact": {
  "email": "jlee@buffalo.edu",
  "contacts": [{ "type": "phone", "value": "7165550123", "label": null }],
  "work_address": "Ellicott Complex, Porter Hall"
}
```

`email` is their UB email. `contacts` is their `contact_methods` (`[]` if none). `work_address` is only filled in when the booking's `location_type` is `provider_place` (even when the address isn't public), and is `null` otherwise or when not set.

Errors: `400` invalid filters.

### GET /api/appointments/incoming (provider only)

The caller's appointments as a provider. It takes the same filters and returns the same shape as `/mine`, but with `client` instead of `provider` and no `provider_payment_methods` or `provider_contact`.

```json
{
  "appointments": [
    {
      "id": 21,
      "status": "requested",
      "start_at": "2026-11-16T10:00:00-05:00",
      "end_at": "2026-11-16T11:00:00-05:00",
      "price": "25.00",
      "location_type": "campus_spot",
      "location_details": "Capen Hall, 2nd floor lounge",
      "client_notes": "I have long hair.",
      "cancel_reason": null,
      "created_at": "2026-11-05T20:00:00.000Z",
      "service": { "id": 3, "title": "Gel manicure", "category": "nails" },
      "client": {
        "full_name": "Sam Rivera",
        "is_deleted": false,
        "email": "srivera@buffalo.edu",
        "contacts": [{ "type": "instagram", "value": "samrivera", "label": null }],
        "photo_url": null
      }
    }
  ],
  "limit": 20,
  "offset": 0
}
```

| `client` field | Meaning |
|---|---|
| `email` | The client's UB email, on every appointment from the moment the request arrives. |
| `contacts` | The [contacts](#contact-info) they gave when booking (a copy, see `POST /api/appointments`), `[]` if none. Replaces the old `contact` field. |
| `photo_url` | Their account photo's full URL, only while the appointment is `requested`, or `confirmed` and not over yet. `null` otherwise or when they have none. |

If the client deleted their account: `full_name` is `"Deleted user"`, `is_deleted` is `true`, `email` and `photo_url` are `null`, and `contacts` is `[]`.

### POST /api/appointments/:id/accept (provider only)

### POST /api/appointments/:id/decline (provider only)

### POST /api/appointments/:id/complete (provider only)

### POST /api/appointments/:id/cancel (client or provider)

### POST /api/appointments/:id/confirm-completion (client only)

### POST /api/appointments/:id/report-not-completed (client only)

No request body. Each changes the status according to the table above. The two client-only endpoints are for the booking's client; anyone else gets `404`.

Response `200`: the full updated appointment (same shape as the `POST /api/appointments` response, including `completed_by`), e.g. with `"status": "confirmed"`. `completed_by` is not in the `/mine` or `/incoming` list items. confirm-completion is safe to retry: on an already `completed` booking it returns `200` with the appointment unchanged.

Errors: `400` invalid id, `404` not your appointment, `409` the change isn't allowed:

```json
{ "error": "This appointment has already started, so it can't be cancelled." }
```

Other `409` messages:
- complete: `"This appointment hasn't started yet, so it can't be marked complete."`
- confirm-completion: `"Only confirmed appointments can be confirmed as completed (this one is cancelled)."`, `"This appointment hasn't ended yet, so it can't be confirmed as completed."`
- report-not-completed: `"This appointment hasn't ended yet, so it can't be reported as not completed."` (and the same "Only confirmed ..." form)

---

## Reviews

A client can review an appointment once, after it's `completed`. A review's client and provider come from its appointment. Cancelled ones (including those reported as not completed) can't be reviewed.

### POST /api/reviews

Request:

```json
{ "appointment_id": 21, "rating": 5, "comment": "Super neat and on time." }
```

| Field | Rules |
|---|---|
| `appointment_id` | Required. One of your appointments as the client. |
| `rating` | Required. A whole number from 1 to 5. |
| `comment` | Optional. Up to 1000 characters. `""` or `null` means no comment. |

Any other field (e.g. `client_id`) is a `400`.

Response `201`:

```json
{
  "id": 4,
  "appointment_id": 21,
  "rating": 5,
  "comment": "Super neat and on time.",
  "created_at": "2026-11-20T18:00:00.000Z"
}
```

Errors:
- `400` invalid body.
- `404` `{ "error": "Appointment not found." }` when it doesn't exist or you weren't its client.
- `409` `{ "error": "You can only review completed appointments (this one is confirmed)." }`
- `409` `{ "error": "You already reviewed this appointment." }`
- `409` `{ "error": "This provider is no longer on Campus Glam." }` when the provider deleted their account or their business is past its [reopen window](#reopen-window-and-purge).

### GET /api/providers/:id/reviews

A provider's reviews, newest first, with their rating summary. Same visibility as `GET /api/providers/:id`: rejected providers return `404`. Reviewers are shown as first name + last initial, never with ids or emails. A reviewer who deleted their account shows as `"Deleted user"`.

Query parameters: `limit` (1�50, default 20) and `offset` (default 0).

Response `200`:

```json
{
  "rating_avg": 4.3,
  "review_count": 3,
  "reviews": [
    {
      "id": 4,
      "rating": 5,
      "comment": "Super neat and on time.",
      "created_at": "2026-11-20T18:00:00.000Z",
      "reviewer_name": "Maya J."
    }
  ],
  "limit": 20,
  "offset": 0
}
```

A provider with no reviews returns `"rating_avg": null, "review_count": 0, "reviews": []`.

Errors: `400` invalid id, `limit` or `offset`; `404` `{ "error": "Provider not found." }`.

### GET /api/reviews/mine

Reviews you've written, newest first. Compare `appointment_id` with your `completed` appointments from `GET /api/appointments/mine?status=completed` to see which still need a review.

Query parameters: `limit` and `offset`, as above.

Response `200`:

```json
{
  "reviews": [
    {
      "id": 4,
      "appointment_id": 21,
      "rating": 5,
      "comment": "Super neat and on time.",
      "created_at": "2026-11-20T18:00:00.000Z",
      "service": { "id": 3, "title": "Gel manicure" },
      "provider": { "id": 7, "full_name": "Jasmine Lee", "business_name": "Nails by Jasmine" }
    }
  ],
  "limit": 20,
  "offset": 0
}
```

A provider who deleted their account shows as `"Deleted user"`, and one whose business is past its [reopen window](#reopen-window-and-purge) as `"Deleted provider"`, both with `business_name` `null`.

---

## Account

### GET /api/users/me and POST /api/users/sync

Both return the signed-in user. `POST /api/users/sync` creates the row on first sign-in (`201`), otherwise returns it (`200`).

```json
{
  "id": 12,
  "clerk_user_id": "user_2abc",
  "full_name": "Sam Rivera",
  "email": "srivera@buffalo.edu",
  "campus": "University at Buffalo",
  "is_provider": false,
  "deleted_at": null,
  "photo_url": null,
  "contact_methods": [{ "type": "instagram", "value": "samrivera", "label": null }],
  "created_at": "2026-11-05T18:00:00.000Z",
  "business_closed": null
}
```

`photo_url` is the [account photo](#account-photo)'s full URL, or `null`. `contact_methods` is "How providers reach you" (a [contact list](#contact-info)), `[]` if none. It replaces the old `contact` field.

`is_provider` is `true` only while the user has a provider profile that isn't past its [reopen window](#reopen-window-and-purge). `business_closed` is `{ "closed_at", "reopen_by" }` (timestamps) while their business is shut down and can still be reopened, otherwise `null`. The same shape is returned by `PATCH /api/users/me` and the account photo endpoints.

### PATCH /api/users/me

Sets or clears the account's contacts. `contact_methods` is required: a [contact list](#contact-info), `[]` clears it. Any other field (including the old `contact`) is a `400`.

```json
{ "contact_methods": [{ "type": "phone", "value": "716 555 0123" }] }
```

Response `200`: the user (same shape as `GET /api/users/me`), e.g. with `"contact_methods": [{ "type": "phone", "value": "7165550123", "label": null }]`. Bookings already made keep the contacts they were made with.

Errors: `400` invalid contact list.

### DELETE /api/users/me

Deletes the signed-in user's own account. There's no id in the path: it's always the caller. Works for clients and providers.

Request (the person typed DELETE to confirm):

```json
{ "confirm": "DELETE" }
```

What happens, in one database transaction:

- Every booking that can still happen (all `requested` ones, and `confirmed` ones that haven't started) is cancelled with `cancel_reason` `"Account deleted"`, as client and as provider. Nothing blocks the deletion.
- On the user's past bookings as a client, `location_details`, `client_notes` and the contact copy (`client_contact_methods`) are cleared.
- The account photo and account contacts (`contact_methods`) are removed.
- If they're a provider: their availability, service photos, profile photo, `contact_methods`, `payment_methods` and `work_address` are removed. Their services and profile are deleted if no appointment points at them; otherwise they're emptied and hidden, because past appointments still refer to them.
- The users row stays (past appointments and reviews point at it), but its name is cleared and its email is replaced, so the address can sign up again.

Past appointments and reviews are kept, so the other person keeps their history and providers keep their ratings. The deleted user appears as `"Deleted user"` everywhere.

After the transaction, photo files are deleted from storage (best effort: a storage problem never fails the request), then the Clerk user is deleted.

Response `200`: `{ "deleted": true }`. The client should then sign out.

Errors:
- `400` missing or wrong `confirm`.
- `502` `{ "error": "Couldn't finish deleting your account. Try again." }`: the data is already removed but Clerk didn't delete the login. Calling this again is safe and finishes the job (a Clerk user that's already gone counts as done).
