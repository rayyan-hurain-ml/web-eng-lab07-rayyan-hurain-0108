# API-NOTES.md — Lab 08

## 1. Existing Data Flow (Lab 7)
- Storage file: data/feedback.json (created on first submission)
- Helpers in lib/feedback.ts: getFeedback() reads all items (returns [] if file missing); addFeedback(name, message) appends { id: Date.now(), name, message } and rewrites the file (returns nothing)
- Item fields: id (number), name (string), message (string)
- id is generated with Date.now() (millisecond timestamp), so it increases over time
- New items are appended to the end of the array (oldest first in the file)
- Flow: form -> Server Action (app/feedback/actions.ts) -> lib/feedback.ts -> data/feedback.json -> feedback page

## 2. Resource Design
- Resource: feedback (collection)
- Collection URL: /api/feedback
- Item shape: { "id": 123, "name": "Ava", "message": "Helpful session" }
- Not exposed: filesystem paths, idempotency data

## 3. Methods and Status Codes
| Request | Success | Purpose |
|---|---|---|
| GET /api/feedback?limit=2&offset=0 | 200 OK | Offset pagination |
| GET /api/feedback?limit=2&after=123 | 200 OK | Cursor pagination |
| POST /api/feedback | 201 Created | Create item, needs Idempotency-Key |

Errors:
- 400: malformed JSON, invalid query, missing/invalid Idempotency-Key, both after and offset supplied
- 422: valid JSON but fields fail validation
- 409: same key reused with different request

Error shape: { "error": { "code": "VALIDATION_ERROR", "message": "Name is required." } }

## 4. Why POST creates, and why GET must not change data
Hello i am hurain Rayyan.This is great web engineering lab.I like coding.

## 5. Offset vs Cursor Pagination
Offset pagination (limit and offset) skips the first N items of the sorted list and returns the next ones, so it depends on item positions. In my test, GET ?limit=1&offset=1 returned Sara. After I inserted a new item (Zain), the same request returned Hurain, because Zain became the newest item and every older item moved down by one position. A client paging through the list could therefore see an item twice or miss one.

Cursor pagination (limit and after) is anchored to a specific record ID instead of a position. After inserting Zain, GET ?limit=1&after=1796100279423 still returned Sara with the same nextCursor, so the result was not affected by the insert. The trade-off is that cursor pagination only moves forward from a known ID and cannot jump directly to "page 5", which is easy with offset. For a collection that keeps receiving new items, cursor pagination gives more stable results, while offset is simpler and allows random page access.

## Task 2 evidence

### GET /api/feedback
Status: 200 OK, Content-Type: application/json
Body: {"data":[{"id":1796100354567,"name":"Hurain",...},{"id":1796100303836,"name":"Sara",...},{"id":1796100279423,"name":"Ava",...}],"page":{"limit":10,"offset":0,"hasMore":false}}

### GET /api/feedback?limit=1&offset=0
Status: 200 OK
Body: {"data":[{"id":1796100354567,"name":"Hurain",...}],"page":{"limit":1,"offset":0,"hasMore":true}}

### GET /api/feedback?limit=abc
Status: 400 Bad Request
Body: {"error":{"code":"INVALID_QUERY","message":"limit and offset must be non-negative whole numbers."}}