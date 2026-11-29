import type { Api } from "../hooks/useApi";
import type { CreateReviewInput, MyReview } from "../types/provider";

const PAGE_SIZE = 50;
const MAX_PAGES = 20;

// Every review the signed-in user has written (all pages).
export async function listAllMyReviews(api: Api): Promise<MyReview[]> {
  const all: MyReview[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { reviews } = await api<{ reviews: MyReview[] }>(
      `/api/reviews/mine?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
    );
    all.push(...reviews);
    if (reviews.length < PAGE_SIZE) break;
  }
  return all;
}

export function createReview(
  api: Api,
  input: CreateReviewInput,
): Promise<MyReview> {
  return api<MyReview>("/api/reviews", { method: "POST", body: input });
}
