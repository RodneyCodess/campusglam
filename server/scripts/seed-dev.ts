// Dev-only seed data for the browse feed: fake providers, services, two fake
// students, and a few completed appointments with reviews.
//
//   npm run seed:dev   (from server/)
//
// Optional: SEED_FOR_EMAIL=you@buffalo.edu npm run seed:dev
// also gives that real (already signed-up) user sample bookings with seed
// providers, and, if they have a provider profile, sample requests from the
// seed students. See addSampleAppointmentsFor() below.
//
// Every seed user has a clerk_user_id starting with "seed_". Re-running first
// deletes everything those users own, then inserts fresh rows, so it's safe
// to run again. Real users' rows are never touched, except appointments
// between a real user and a seed user (a real user booking a seed provider,
// or a seed student booking a real provider): those are deleted with the
// seed user they point at.
import type { Knex } from "knex";
import { db } from "../src/db/knex";
import type { Contact } from "../src/shared/contact";
import type { PaymentMethod } from "../src/shared/payment";

if (process.env.NODE_ENV === "production") {
  console.error("seed:dev refuses to run when NODE_ENV is production.");
  process.exit(1);
}

const SEED_PREFIX = "seed_";
const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number, hour = 12): Date {
  const date = new Date(Date.now() - days * DAY_MS);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

// `hour` is UTC: 15 is 10 AM in New York in winter, 11 AM in summer.
function daysAhead(days: number, hour = 12): Date {
  return daysAgo(-days, hour);
}

interface SeedService {
  category: string;
  title: string;
  description?: string;
  price: string;
  duration_min: number;
  audience?: "mens" | "womens" | "all"; // defaults to "all"
  is_active?: boolean;
}

// Weekly hours, New York wall-clock time. day_of_week: 0 = Sunday ... 6 = Saturday.
interface SeedHours {
  days: number[];
  start_time: string; // "HH:MM"
  end_time: string;
}

// Most seed providers work Monday to Saturday, 10 AM to 6 PM.
const DEFAULT_HOURS: SeedHours[] = [
  { days: [1, 2, 3, 4, 5, 6], start_time: "10:00", end_time: "18:00" },
];

interface SeedProvider {
  full_name: string;
  business_name: string;
  bio: string;
  instagram_handle: string | null;
  campus_area: "north_campus" | "south_campus" | "both_campuses" | null;
  // How students pay them. Leave out for none (tests the empty state).
  payment_methods?: PaymentMethod[];
  // How clients reach them after they accept. Leave out for the default:
  // their Instagram (if any) plus a fake 555-01xx phone number. [] means
  // email only.
  contact_methods?: Contact[];
  // Leave out for none.
  work_address?: string;
  is_address_public?: boolean;
  verification_status: "pending" | "verified" | "rejected";
  created_days_ago: number;
  services: SeedService[];
  // Star ratings for completed appointments; one review each.
  reviews: number[];
  // Weekly availability. Leave out for DEFAULT_HOURS; [] means no hours at
  // all (no slots, for testing the empty state).
  hours?: SeedHours[];
}

const PROVIDERS: SeedProvider[] = [
  {
    full_name: "Marcus Bell",
    business_name: "Clean Cuts",
    bio: "Quick, tidy haircuts near the Ellicott Complex.",
    instagram_handle: "cleancuts_ub",
    campus_area: "north_campus",
    payment_methods: [
      { type: "cash", handle: null },
      { type: "cash_app", handle: "$cleancutsub" },
      { type: "venmo", handle: "@cleancuts-ub" },
    ],
    // Private address: only on confirmed bookings.
    work_address: "Ellicott Complex, Porter Hall lounge",
    is_address_public: false,
    verification_status: "verified",
    created_days_ago: 120,
    services: [
      {
        category: "haircut",
        title: "Classic cut",
        price: "20.00",
        duration_min: 45,
        audience: "mens",
      },
      {
        category: "haircut",
        title: "Neckline cleanup",
        price: "12.00",
        duration_min: 20,
        audience: "mens",
      },
      {
        category: "other",
        title: "Beard trim",
        price: "15.00",
        duration_min: 20,
      },
    ],
    reviews: [5, 4, 4],
  },
  {
    full_name: "Priya Shah",
    business_name: "Nail Atelier",
    bio: "Gel, acrylics and simple nail art. Bring your inspo pics.",
    instagram_handle: "nail.atelier",
    campus_area: "south_campus",
    payment_methods: [
      { type: "cash", handle: null },
      { type: "card", handle: null },
      { type: "cash_app", handle: "$nailatelier" },
      { type: "venmo", handle: "@nail-atelier" },
    ],
    verification_status: "verified",
    created_days_ago: 90,
    services: [
      {
        category: "nails",
        title: "Gel manicure",
        price: "28.00",
        duration_min: 60,
      },
      {
        category: "nails",
        title: "Full set",
        price: "45.00",
        duration_min: 90,
      },
      {
        category: "other",
        title: "Nail art add-on",
        price: "10.00",
        duration_min: 15,
      },
    ],
    reviews: [4, 5],
    // Afternoons and evenings midweek, plus Saturday mornings.
    hours: [
      { days: [2, 3, 4], start_time: "12:00", end_time: "20:00" },
      { days: [6], start_time: "09:00", end_time: "13:00" },
    ],
  },
  {
    full_name: "Aaliyah Brooks",
    business_name: "Velvet Hair",
    bio: "Long styling sessions, quick styles and regular maintenance.",
    instagram_handle: "velvethair",
    campus_area: "north_campus",
    payment_methods: [
      { type: "cash", handle: null },
      { type: "venmo", handle: "@velvethair" },
      { type: "zelle", handle: "velvethair@example.invalid" },
    ],
    // Public address: shown on the profile.
    work_address: "Student Union, room 145",
    is_address_public: true,
    contact_methods: [
      { type: "instagram", value: "velvethair", label: null },
      { type: "other", value: "velvet.hair", label: "Snapchat" },
    ],
    verification_status: "pending",
    created_days_ago: 5,
    services: [
      {
        category: "braids",
        title: "Full styling session",
        description: "Mid-back length. Takes about five hours.",
        price: "85.00",
        duration_min: 300,
      },
      {
        category: "braids",
        title: "Quick style",
        price: "40.00",
        duration_min: 90,
      },
      {
        category: "locs",
        title: "Maintenance appointment",
        price: "55.00",
        duration_min: 120,
      },
    ],
    reviews: [],
  },
  {
    full_name: "Daniel Okafor",
    business_name: "The Style Co",
    bio: "Signature cuts, buzz cuts and wash-and-style.",
    instagram_handle: null,
    campus_area: "south_campus",
    payment_methods: [
      { type: "cash", handle: null },
      { type: "cash_app", handle: "$thestyleco" },
      { type: "paypal", handle: "thestyleco" },
    ],
    verification_status: "verified",
    created_days_ago: 200,
    services: [
      {
        category: "haircut",
        title: "Signature cut",
        price: "22.00",
        duration_min: 40,
        audience: "womens",
      },
      {
        category: "haircut",
        title: "Buzz cut",
        price: "14.00",
        duration_min: 20,
        audience: "all",
      },
      {
        category: "hair",
        title: "Wash and style",
        price: "30.00",
        duration_min: 75,
      },
    ],
    reviews: [5, 5],
  },
  {
    full_name: "Sofia Martinez",
    business_name: "Glow Room",
    bio: "Facials and event makeup for formals, interviews and grad photos.",
    instagram_handle: "glowroom.buf",
    campus_area: "both_campuses", // Travels: shows under North and South.
    verification_status: "pending",
    created_days_ago: 60,
    services: [
      {
        category: "skincare",
        title: "Express facial",
        price: "35.00",
        duration_min: 45,
      },
      {
        category: "makeup",
        title: "Event makeup",
        price: "50.00",
        duration_min: 60,
      },
    ],
    reviews: [],
    // Weekday evenings only.
    hours: [{ days: [1, 2, 3, 4, 5], start_time: "17:00", end_time: "21:00" }],
  },
  {
    full_name: "Tyler Nguyen",
    business_name: "Lash & Brow Bar",
    bio: "Lash sets, lifts and brow shaping on South Campus.",
    instagram_handle: "lashbrowbar",
    campus_area: "south_campus",
    verification_status: "pending",
    created_days_ago: 10,
    services: [
      {
        category: "lashes",
        title: "Classic lash set",
        price: "55.00",
        duration_min: 90,
      },
      {
        category: "lashes",
        title: "Lash lift",
        price: "38.00",
        duration_min: 45,
      },
      {
        category: "other",
        title: "Brow shaping",
        price: "18.00",
        duration_min: 20,
      },
    ],
    reviews: [],
  },
  {
    full_name: "Emily Carter",
    business_name: "Studio Twelve",
    bio: "Smoothing and blowouts. Heat protectant always.",
    instagram_handle: null,
    campus_area: null,
    verification_status: "pending",
    created_days_ago: 30,
    services: [
      {
        category: "hair",
        title: "Smoothing session",
        price: "60.00",
        duration_min: 120,
      },
      { category: "hair", title: "Blowout", price: "32.00", duration_min: 60 },
      // Hidden: must not show up in the feed's categories or prices.
      {
        category: "makeup",
        title: "Formal makeup",
        price: "19.00",
        duration_min: 60,
        is_active: false,
      },
    ],
    reviews: [3],
  },
  {
    full_name: "Kevin Osei",
    business_name: "Polished Studio",
    bio: "Full style setups and regular touch-ups.",
    instagram_handle: "polished.studio",
    campus_area: "north_campus",
    verification_status: "verified",
    created_days_ago: 150,
    services: [
      {
        category: "locs",
        title: "Full style setup",
        price: "70.00",
        duration_min: 180,
      },
      {
        category: "locs",
        title: "Touch-up visit",
        price: "45.00",
        duration_min: 90,
      },
    ],
    reviews: [],
    // No weekly hours: every date shows "No times available".
    hours: [],
  },
  {
    // Rejected: must never appear in the feed.
    full_name: "Hidden Tester",
    business_name: "Rejected Test Studio",
    bio: "Seed row that should never be shown.",
    instagram_handle: null,
    campus_area: "south_campus",
    verification_status: "rejected",
    created_days_ago: 3,
    services: [
      {
        category: "nails",
        title: "Rejected test service",
        price: "15.00",
        duration_min: 30,
      },
    ],
    reviews: [],
  },
];

// Maya has two account contacts; Chris has none (email only).
const STUDENTS: { full_name: string; email: string; contacts: Contact[] }[] = [
  {
    full_name: "Maya Johnson",
    email: "seed.student1@example.invalid",
    contacts: [
      { type: "instagram", value: "maya.j", label: null },
      { type: "phone", value: "7165550160", label: null },
    ],
  },
  {
    full_name: "Chris Allen",
    email: "seed.student2@example.invalid",
    contacts: [],
  },
];

// Default contacts for a seed provider (see SeedProvider.contact_methods).
// 555-0100 to 555-0199 are reserved for fiction, so nobody real is called.
function seedContacts(provider: SeedProvider, index: number): Contact[] {
  if (provider.contact_methods) return provider.contact_methods;
  const contacts: Contact[] = [];
  if (provider.instagram_handle) {
    contacts.push({
      type: "instagram",
      value: provider.instagram_handle,
      label: null,
    });
  }
  contacts.push({
    type: "phone",
    value: `716555${String(100 + index).padStart(4, "0")}`,
    label: null,
  });
  return contacts;
}

const REVIEW_COMMENTS: Record<number, string> = {
  5: "Great experience, would book again.",
  4: "Really good, started a little late.",
  3: "Fine overall, took longer than expected.",
};

// Deletes every row owned by a seed user, children before parents.
async function deleteSeedRows(trx: Knex.Transaction) {
  const seedUserIds = trx("users")
    .select("id")
    .where("clerk_user_id", "like", `${SEED_PREFIX}%`);
  const seedProviderIds = trx("provider_profiles")
    .select("id")
    .whereIn("user_id", seedUserIds);
  const seedAppointmentIds = trx("appointments")
    .select("id")
    .whereIn("provider_id", seedProviderIds)
    .orWhereIn("client_id", seedUserIds);

  await trx("reviews").whereIn("appointment_id", seedAppointmentIds).delete();
  await trx("appointments")
    .whereIn("provider_id", seedProviderIds)
    .orWhereIn("client_id", seedUserIds)
    .delete();
  // service_images rows go with their service (ON DELETE CASCADE).
  await trx("services").whereIn("provider_id", seedProviderIds).delete();
  await trx("availability").whereIn("provider_id", seedProviderIds).delete();
  await trx("provider_profiles").whereIn("user_id", seedUserIds).delete();
  return trx("users")
    .where("clerk_user_id", "like", `${SEED_PREFIX}%`)
    .delete();
}

async function seed() {
  await db.transaction(async (trx) => {
    const deleted = await deleteSeedRows(trx);
    console.log(`Removed ${deleted} old seed users and their rows.`);

    const studentIds: number[] = [];
    for (const [index, student] of STUDENTS.entries()) {
      const [row] = await trx("users")
        .insert({
          clerk_user_id: `${SEED_PREFIX}student_${index + 1}`,
          full_name: student.full_name,
          email: student.email,
          is_provider: false,
          // jsonb: written as a JSON string.
          contact_methods: JSON.stringify(student.contacts),
          created_at: daysAgo(100),
        })
        .returning("id");
      studentIds.push(row.id);
    }

    let reviewsAdded = 0;
    // Bookable seed providers (not rejected), for SEED_FOR_EMAIL.
    const bookable: SeedBookable[] = [];
    for (const [index, provider] of PROVIDERS.entries()) {
      const createdAt = daysAgo(provider.created_days_ago);
      const [user] = await trx("users")
        .insert({
          clerk_user_id: `${SEED_PREFIX}provider_${index + 1}`,
          full_name: provider.full_name,
          email: `seed.provider${index + 1}@example.invalid`,
          is_provider: true,
          created_at: createdAt,
        })
        .returning("id");

      const [profile] = await trx("provider_profiles")
        .insert({
          user_id: user.id,
          business_name: provider.business_name,
          bio: provider.bio,
          photo_url: null,
          instagram_handle: provider.instagram_handle,
          verification_status: provider.verification_status,
          is_accepting_bookings: true,
          campus_area: provider.campus_area,
          // jsonb, written as a JSON string like contact_methods.
          payment_methods: JSON.stringify(provider.payment_methods ?? []),
          // jsonb: written as a JSON string (see toProfileRow in
          // src/db/providers.ts).
          contact_methods: JSON.stringify(seedContacts(provider, index)),
          work_address: provider.work_address ?? null,
          is_address_public: provider.is_address_public ?? false,
          created_at: createdAt,
        })
        .returning("id");

      const services = await trx("services")
        .insert(
          provider.services.map((service) => ({
            provider_id: profile.id,
            category: service.category,
            title: service.title,
            description: service.description ?? null,
            price: service.price,
            duration_min: service.duration_min,
            audience: service.audience ?? "all",
            is_active: service.is_active ?? true,
            created_at: createdAt,
          })),
        )
        .returning(["id", "price", "duration_min", "is_active"]);

      if (provider.verification_status !== "rejected") {
        bookable.push({
          providerId: profile.id,
          name: provider.business_name,
          services: services.filter((service) => service.is_active),
        });
      }

      const hours = provider.hours ?? DEFAULT_HOURS;
      const availability = hours.flatMap((block) =>
        block.days.map((day) => ({
          provider_id: profile.id,
          day_of_week: day,
          start_time: block.start_time,
          end_time: block.end_time,
        })),
      );
      if (availability.length > 0) {
        await trx("availability").insert(availability);
      }

      // One completed appointment per review, a week apart, alternating
      // between the two students.
      for (const [reviewIndex, rating] of provider.reviews.entries()) {
        const service = services[reviewIndex % services.length];
        const startAt = daysAgo(7 * (reviewIndex + 1), 15);
        const endAt = new Date(
          startAt.getTime() + service.duration_min * 60 * 1000,
        );
        const [appointment] = await trx("appointments")
          .insert({
            client_id: studentIds[reviewIndex % studentIds.length],
            provider_id: profile.id,
            service_id: service.id,
            start_at: startAt,
            end_at: endAt,
            status: "completed",
            price: service.price,
            location_type: "provider_place",
            is_paid: true,
            created_at: daysAgo(7 * (reviewIndex + 1) + 3),
          })
          .returning("id");

        await trx("reviews").insert({
          appointment_id: appointment.id,
          rating,
          comments: REVIEW_COMMENTS[rating] ?? null,
          created_at: new Date(endAt.getTime() + DAY_MS),
        });
        reviewsAdded += 1;
      }
    }

    console.log(
      `Added ${PROVIDERS.length} seed providers (1 rejected, hidden from the feed), ` +
        `${STUDENTS.length} seed students and ${reviewsAdded} reviews. ` +
        `Polished Studio has no weekly hours (for the "no times" state).`,
    );

    const email = process.env.SEED_FOR_EMAIL?.trim();
    if (email) {
      await addSampleAppointmentsFor(trx, email, bookable, studentIds);
    }
  });
}

interface SeedBookable {
  providerId: number;
  name: string;
  services: { id: number; price: string; duration_min: number }[];
}

interface SampleAppointment {
  clientId: number;
  providerId: number;
  service: { id: number; price: string; duration_min: number };
  start: Date;
  status: "requested" | "confirmed" | "completed" | "cancelled";
  location_type: "provider_place" | "client_place" | "campus_spot";
  location_details?: string;
  client_notes?: string;
  // The contacts copied onto the booking. Leave out for none.
  client_contacts?: Contact[];
}

// requested and confirmed appointments hold their time: the database refuses
// two that overlap for the same client or the same provider
// (appointments_no_client_overlap / appointments_no_provider_overlap). The
// real user may already have bookings, so move a sample a day later until
// it fits. Returns null if nothing fits within two weeks.
async function freeStart(
  trx: Knex.Transaction,
  sample: SampleAppointment,
): Promise<Date | null> {
  if (sample.status !== "requested" && sample.status !== "confirmed") {
    return sample.start;
  }
  for (let shift = 0; shift < 14; shift += 1) {
    const start = new Date(sample.start.getTime() + shift * DAY_MS);
    const end = new Date(
      start.getTime() + sample.service.duration_min * 60_000,
    );
    const clash = await trx("appointments")
      .whereIn("status", ["requested", "confirmed"])
      .where((query) =>
        query
          .where("client_id", sample.clientId)
          .orWhere("provider_id", sample.providerId),
      )
      .where("start_at", "<", end)
      .where("end_at", ">", start)
      .first("id");
    if (!clash) return start;
  }
  return null;
}

async function insertSample(
  trx: Knex.Transaction,
  sample: SampleAppointment,
): Promise<boolean> {
  const start = await freeStart(trx, sample);
  if (!start) {
    console.warn(
      `  Skipped a ${sample.status} sample: no free time in the next two weeks.`,
    );
    return false;
  }
  await trx("appointments").insert({
    client_id: sample.clientId,
    provider_id: sample.providerId,
    service_id: sample.service.id,
    start_at: start,
    end_at: new Date(start.getTime() + sample.service.duration_min * 60_000),
    status: sample.status,
    price: sample.service.price,
    location_type: sample.location_type,
    location_details: sample.location_details ?? null,
    client_notes: sample.client_notes ?? null,
    client_contact_methods: JSON.stringify(sample.client_contacts ?? []),
    is_paid: sample.status === "completed",
    created_at: new Date(Math.min(Date.now(), start.getTime()) - 2 * DAY_MS),
  });
  return true;
}

// Sample appointments for one real user, so My bookings and the dashboard
// have something to show. Every one of them involves a seed user, so the
// cleanup at the top of seed() removes them on the next run.
async function addSampleAppointmentsFor(
  trx: Knex.Transaction,
  email: string,
  bookable: SeedBookable[],
  studentIds: number[],
) {
  const user = await trx("users")
    .whereRaw("lower(email) = lower(?)", [email])
    .whereNot("clerk_user_id", "like", `${SEED_PREFIX}%`)
    .first("id", "full_name");
  if (!user) {
    console.warn(
      `SEED_FOR_EMAIL: no signed-up user with the email ${email}. ` +
        "Sign in to the app once, then run the seed again.",
    );
    return;
  }

  // As a client, with four different seed providers.
  const pick = (index: number) => bookable[index % bookable.length];
  const asClient: SampleAppointment[] = [
    {
      clientId: user.id,
      providerId: pick(0).providerId,
      service: pick(0).services[0],
      start: daysAhead(3, 15),
      status: "requested",
      location_type: "campus_spot",
      location_details: "Capen Hall, 2nd floor lounge",
      client_notes: "First time booking. Running about 5 minutes late is OK?",
    },
    {
      clientId: user.id,
      providerId: pick(1).providerId,
      service: pick(1).services[0],
      start: daysAhead(5, 19),
      status: "confirmed",
      location_type: "provider_place",
    },
    {
      // Over but still confirmed (the provider never pressed "Mark
      // complete"): tests "Was this appointment completed?" in My bookings.
      clientId: user.id,
      providerId: pick(2).providerId,
      service: pick(2).services[0],
      start: daysAgo(2, 14),
      status: "confirmed",
      location_type: "provider_place",
    },
    {
      clientId: user.id,
      providerId: pick(3).providerId,
      service: pick(3).services[0],
      start: daysAgo(4, 16),
      status: "completed",
      location_type: "client_place",
      location_details: "Ellicott, Porter Hall",
    },
    {
      clientId: user.id,
      providerId: pick(4).providerId,
      service: pick(4).services[0],
      start: daysAhead(8, 21),
      status: "cancelled",
      location_type: "campus_spot",
      location_details: "Student Union",
    },
  ];
  let added = 0;
  for (const sample of asClient) {
    if (await insertSample(trx, sample)) added += 1;
  }
  console.log(
    `Added ${added} sample bookings for ${email} as a client ` +
      "(requested, confirmed upcoming, confirmed and over, completed " +
      "without a review, cancelled).",
  );

  // As a provider, from the seed students.
  const profile = await trx("provider_profiles")
    .where("user_id", user.id)
    .first("id");
  if (!profile) {
    console.log(`${email} has no provider profile, so no incoming requests.`);
    return;
  }
  const service =
    (await trx("services")
      .where({ provider_id: profile.id, is_active: true })
      .orderBy("id")
      .first("id", "price", "duration_min")) ??
    (await trx("services")
      .where({ provider_id: profile.id })
      .orderBy("id")
      .first("id", "price", "duration_min"));
  if (!service) {
    console.log(
      `${email} has a provider profile but no services, so no incoming ` +
        "requests. Add a service, then run the seed again.",
    );
    return;
  }

  const [first, second] = studentIds;
  const asProvider: SampleAppointment[] = [
    {
      clientId: first,
      providerId: profile.id,
      service,
      start: daysAhead(2, 17),
      status: "requested",
      location_type: "campus_spot",
      location_details: "Lockwood Library entrance",
      client_notes: "Could you do something low-maintenance?",
      client_contacts: STUDENTS[0].contacts,
    },
    {
      clientId: second,
      providerId: profile.id,
      service,
      start: daysAhead(4, 20),
      status: "confirmed",
      location_type: "provider_place",
    },
    {
      // Already over but still confirmed: tests "Mark complete".
      clientId: first,
      providerId: profile.id,
      service,
      start: daysAgo(1, 15),
      status: "confirmed",
      location_type: "client_place",
      location_details: "Governors, room 214",
      // A different contact than Maya's account has now: bookings keep
      // the contact they were made with.
      client_contacts: [{ type: "phone", value: "7165550150", label: null }],
    },
    {
      clientId: second,
      providerId: profile.id,
      service,
      start: daysAgo(6, 18),
      status: "completed",
      location_type: "provider_place",
    },
  ];
  added = 0;
  for (const sample of asProvider) {
    if (await insertSample(trx, sample)) added += 1;
  }
  console.log(
    `Added ${added} sample appointments for ${email} as a provider ` +
      "(requested, confirmed upcoming, confirmed and over, completed).",
  );
}

seed()
  .catch((err) => {
    console.error("Seeding failed; nothing was changed.");
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
