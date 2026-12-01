import { getFeedback } from "@/lib/feedback";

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