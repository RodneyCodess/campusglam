// Dev-only seed data for the browse feed: fake providers, services, two fake
// students, and a few completed appointments with reviews.
//
//   npm run seed:dev   (from server/)
//
// Every seed user has a clerk_user_id starting with "seed_". Re-running first
// deletes everything those users own, then inserts fresh rows, so it's safe
// to run again. Real users' rows are never touched, except appointments a
// real user booked with a seed provider (those are deleted with the seed
// provider they point at).
import type { Knex } from "knex";
import { db } from "../src/db/knex";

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
  campus_area: "north_campus" | "south_campus" | null;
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
    campus_area: "north_campus",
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

const STUDENTS = [
  { full_name: "Maya Johnson", email: "seed.student1@example.invalid" },
  { full_name: "Chris Allen", email: "seed.student2@example.invalid" },
];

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
          created_at: daysAgo(100),
        })
        .returning("id");
      studentIds.push(row.id);
    }

    let reviewsAdded = 0;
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
        .returning(["id", "price", "duration_min"]);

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
  });
}

seed()
  .catch((err) => {
    console.error("Seeding failed; nothing was changed.");
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
