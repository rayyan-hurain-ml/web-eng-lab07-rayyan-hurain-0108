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
POST is used to create a new member of the collection because the client does not choose the item's ID; the server assigns it and the stored data changes. A POST to /api/feedback means "add this to the collection", and the server answers 201 Created with the new item. GET must never change data because it is a safe, read-only method. Browsers, caches, crawlers and prefetchers can repeat or pre-load GET requests at any time, so a GET that modified data could silently create duplicates.

## 5. Offset vs Cursor Pagination
Offset pagination (limit and offset) skips the first N items of the sorted list and returns the next ones, so it depends on item positions. In my test, GET ?limit=1&offset=1 returned Sara. After I inserted a new item (Zain), the same request returned Hurain, because Zain became the newest item and every older item moved down b

Cursor pagination (limit and after) is anchored to a specific record ID instead of a position. After inserting Zain, GET ?limit=1&after=1796100279423 still returned Sara with the same nextCursor, so the result was not affected by the insert. The trade-off is that cursor pagination only moves forward from a known ID and cannot jump directly to "page 5", which is easy with offset. For a collection that keeps receiving new items, cursor pagination gives more stable results, while offset is simpler and allows random page access.

## Task 2 evidence
'{"name":"Ava","message":"Helpful session"}' | Out-File -Encoding ascii same.json
'{"name":"Ava","message":"A different message"}' | Out-File -Encoding ascii different.json
### GET /api/feedback
Status: 200 OK, Content-Type: application/json
Body: {"data":[{"id":1796100354567,"name":"Hurain",...},{"id":1796100303836,"name":"Sara",...},{"id":1796100279423,"name":"Ava",...}],"page":{"limit":10,"offset":0,"hasMore":false}}

### GET /api/feedback?limit=1&offset=0
Status: 200 OK
Body: {"data":[{"id":1796100354567,"name":"Hurain",...}],"page":{"limit":1,"offset":0,"hasMore":true}}

### GET /api/feedback?limit=abc
Status: 400 Bad Request
Body: {"error":{"code":"INVALID_QUERY","message":"limit and offset must be non-negative whole numbers."}}
## Task 3 evidence

### GET /api/feedback?after=5&offset=0
Status: 400 Bad Request
Headers: content-type: application/json
Body: {"error":{"code":"INVALID_QUERY","message":"Use either after or offset, not both."}}
## Task 4 evidence

### 1. Create (key lab08-demo-001)
Status: 201 Created
Headers: content-type: application/json
Body: {"id":1796140709498,"name":"Ava","message":"Helpful session"}

### 2. Replay (same key, same body)
Status: 201 Created
Headers: idempotency-replayed: true
Body: {"id":1796140709498,"name":"Ava","message":"Helpful session"}
Same id as the first request, and the collection still has only one copy.

### 3. Conflict (same key, different message)
Status: 409 Conflict
Headers: content-type: application/json
Body: {"error":{"code":"IDEMPOTENCY_CONFLICT","message":"This Idempotency-Key was already used with a different request."}}

### 4. Missing Idempotency-Key
Status: 400 Bad Request
Headers: content-type: application/json
Body: {"error":{"code":"INVALID_IDEMPOTENCY_KEY","message":"Idempotency-Key header is required (1-100 visible ASCII characters, no spaces)."}}

### Collection check after create and replay
Request: GET /api/feedback?limit=5
Status: 200 OK
Body: {"data":[{"id":1796140709498,"name":"Ava","message":"Helpful session"},{"id":1796102827127,...},...],"page":{"limit":5,"offset":0,"hasMore":true}}
The item with id 1796140709498 appears only once, so the replay did not insert a duplicate.

### 5. Malformed JSON (key lab08-demo-002)
Status: 400 Bad Request
Headers: content-type: application/json
Body: {"error":{"code":"MALFORMED_JSON","message":"Request body must be valid JSON."}}

### 6. Empty name (key lab08-demo-003)
Status: 422 Unprocessable Entity
Headers: content-type: application/json
Body: {"error":{"code":"VALIDATION_ERROR","message":"Name is required."}}


### 7. Message longer than 1000 characters (key lab08-demo-004)
Status: 422 Unprocessable Entity
Headers: content-type: application/json
Body: {"error":{"code":"VALIDATION_ERROR","message":"Message must be at most 1000 characters."}}

## Limitation of idempotency storage

The idempotency store is a process-local Map, so it is lost whenever the server restarts, and it is not shared between multiple app instances. Two simultaneous requests with the same key could both pass the "key not found" check before either saves its result, creating duplicates. For safe concurrent requests and multiple instances, the keys would need to live in a shared database with a unique constraint on the key (or an atomic insert), plus an expiry time for old keys.

## Checks run

| Command | Outcome |
|---|---|
| npm run lint | <passed / errors> |
| npm run build | <passed / errors> |
| curl tests above | all statuses matched the documented contract |'{"name":"Ava","message":' | Out-File -Encoding ascii broken.json
'{"name":"","message":"Hello"}' | Out-File -Encoding ascii emptyname.json
$long = "x" * 1001
('{"name":"Ava","message":"' + $long + '"}') | Out-File -Encoding ascii toolong.json
