import { getFeedback, createFeedback, type Feedback } from "@/lib/feedback";

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function parseNonNegativeInt(value: string | null, fallback: number): number | null {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

function parsePositiveInt(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const limit = parseNonNegativeInt(searchParams.get("limit"), 10);
  const offset = parseNonNegativeInt(searchParams.get("offset"), 0);

  if (limit === null || offset === null) {
    return errorResponse(400, "INVALID_QUERY", "limit and offset must be non-negative whole numbers.");
  }
  if (limit > 50) {
    return errorResponse(400, "INVALID_QUERY", "limit must not be greater than 50.");
  }

  const afterParam = searchParams.get("after");

  if (afterParam !== null && searchParams.has("offset")) {
    return errorResponse(400, "INVALID_QUERY", "Use either after or offset, not both.");
  }

  const all = await getFeedback();

  // Cursor mode: items with id greater than `after`, ascending by id
  if (afterParam !== null) {
    const after = parsePositiveInt(afterParam);
    if (after === null) {
      return errorResponse(400, "INVALID_QUERY", "after must be a positive integer feedback ID.");
    }
    const ascending = [...all].sort((a, b) => a.id - b.id).filter((item) => item.id > after);
    const data = ascending.slice(0, limit);
    const hasMore = ascending.length > limit;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : null;
    return Response.json({ data, page: { limit, hasMore, nextCursor } });
  }

  // Offset mode: newest first
  const newestFirst = [...all].sort((a, b) => b.id - a.id);
  const data = newestFirst.slice(offset, offset + limit);
  const hasMore = offset + limit < newestFirst.length;

  return Response.json({ data, page: { limit, offset, hasMore } });
}
// Process-local idempotency store (lost on restart, not shared between instances)
const idempotencyStore = new Map<string, { fingerprint: string; item: Feedback }>();

export async function POST(request: Request) {
  const key = request.headers.get("Idempotency-Key");
  if (key === null || !/^[\x21-\x7E]{1,100}$/.test(key)) {
    return errorResponse(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "Idempotency-Key header is required (1-100 visible ASCII characters, no spaces).",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "MALFORMED_JSON", "Request body must be valid JSON.");
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(422, "VALIDATION_ERROR", "Body must be a JSON object with name and message.");
  }

  const { name, message } = body as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "") {
    return errorResponse(422, "VALIDATION_ERROR", "Name is required.");
  }
  if (name.trim().length > 80) {
    return errorResponse(422, "VALIDATION_ERROR", "Name must be at most 80 characters.");
  }
  if (typeof message !== "string" || message.trim() === "") {
    return errorResponse(422, "VALIDATION_ERROR", "Message is required.");
  }
  if (message.trim().length > 1000) {
    return errorResponse(422, "VALIDATION_ERROR", "Message must be at most 1000 characters.");
  }

  const cleanName = name.trim();
  const cleanMessage = message.trim();
  const fingerprint = JSON.stringify({ name: cleanName, message: cleanMessage });

  const existing = idempotencyStore.get(key);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      return errorResponse(409, "IDEMPOTENCY_CONFLICT", "This Idempotency-Key was already used with a different request.");
    }
    return Response.json(existing.item, {
      status: 201,
      headers: { "Idempotency-Replayed": "true" },
    });
  }

  const item = await createFeedback(cleanName, cleanMessage);
  idempotencyStore.set(key, { fingerprint, item });
  return Response.json(item, { status: 201 });
}