# Restful Booker API notes

- **Base URL:** `https://restful-booker.herokuapp.com`
- **Docs:** https://restful-booker.herokuapp.com/apidoc/index.html (the page is built in JavaScript; a plain HTTP fetch returns only "Loading...")
- **Explored:** 2026-12-14, with `curl`, using the default credentials from the docs (`admin` / `password123`).

## 1. Endpoints

| Endpoint | Method | Path | Auth needed? | Documented status | Actual status |
|---|---|---|---|---|---|
| Health check | GET | `/ping` | No | 201 | **201** `Created` |
| Create token | POST | `/auth` | No (send credentials in the body) | 200 | **200** `{"token":"..."}` |
| List booking IDs | GET | `/booking` (optional `firstname`, `lastname`, `checkin`, `checkout`) | No | 200 | **200** `[{"bookingid":n}, ...]` |
| Get booking | GET | `/booking/:id` | No | 200 | **200** (booking object, no ID) |
| Create booking | POST | `/booking` | No | 200 | **200** `{"bookingid":n,"booking":{...}}` |
| Update booking | PUT | `/booking/:id` | **Yes** | 200 | **200** (updated booking) |
| Partial update | PATCH | `/booking/:id` | **Yes** | 200 | **200** (full merged booking) |
| Delete booking | DELETE | `/booking/:id` | **Yes** | 201 | **201** `Created` |

**Auth, either form works:**
- `Cookie: token=<token from /auth>` (tested on PUT and DELETE)
- `Authorization: Basic YWRtaW46cGFzc3dvcmQxMjM=` (base64 of `admin:password123`; tested on PATCH and DELETE)

PUT and PATCH also need `Content-Type: application/json`. The docs recommend `Accept: application/json`, but POST still returned JSON without it.

### Error responses seen

| Request | Status | Body |
|---|---|---|
| POST `/auth` with the wrong password | **200** | `{"reason":"Bad credentials"}` |
| PUT, PATCH or DELETE with no auth, or with an invalid token | 403 | `Forbidden` |
| PUT with only some fields | 400 | `Bad Request` |
| POST `/booking` with required fields missing | **500** | `Internal Server Error` |
| GET a deleted ID, or a non-numeric ID like `/booking/abc` | 404 | `Not Found` |
| DELETE or PUT on an ID that's already deleted | **405** | `Method Not Allowed` |
| GET `/booking/1` with `Accept: application/xml` | 404 | (booking 1 didn't exist at the time; XML not checked) |

## 2. Surprises and departures from REST conventions

1. **Wrong credentials on `/auth` return 200, not 401.** You can only spot the failure from the body (`reason`, and no `token`). A test that checks only the status will pass when it shouldn't.
2. **DELETE returns 201 Created.** A DELETE normally returns 200 or 204. The docs say 201 too, so this is documented, not a regression, but still odd.
3. **`/ping` returns 201 Created** for a GET. A health check would normally return 200.
4. **POST `/booking` returns 200, not 201,** even though it creates a resource. There's also no `Location` header pointing to it.
5. **Missing fields on create cause a 500,** not a 400 with a validation message. The server doesn't validate input; it crashes.
6. **No business validation on create.** These were all accepted with 200:
   - a negative `totalprice` (`-50`)
   - `checkout` earlier than `checkin`
   - `totalprice` sent as a string (`"abc"`), which was **silently saved as `null`**
7. **Deleting or updating an already-deleted booking returns 405 Method Not Allowed,** not 404. The method is allowed; the resource is what's missing.
8. **Invalid or missing auth returns 403, not 401.** 401 is the usual code for "not authenticated".
9. **GET `/booking/:id` doesn't include the `bookingid`** in its response body, though POST does.
10. **PATCH returns the whole booking,** not just the changed fields. That's fine, but worth knowing for assertions.
11. **The docs are sloppy in places:**
    - The PATCH example uses `curl -X PUT`.
    - Several success sections are titled "Success 200" but then describe a 201 response.
    - The Basic-auth header description is garbled (`YWRtaW46cGFzc3dvcmQxMjM=] Basic ...`).
12. **The data is shared and public,** and others reset or change it all the time. Booking IDs are large and keep changing (this run got 3298 and up), and fixed IDs like `1` may not exist (`/booking/1` returned 404). Tests must create their own data and never rely on fixed IDs.

## 3. P0 API tests (proposed, not written yet)

Each test creates its own booking (and token, if it needs one) and deletes the booking afterwards.

1. **Health check:** GET `/ping` returns 201.
2. **Auth with valid credentials:** POST `/auth` returns 200 and a non-empty `token` string.
3. **Create booking:** POST `/booking` returns 200, a numeric `bookingid`, and a `booking` that matches the payload sent.
4. **Get booking:** GET `/booking/:id` for a newly created booking returns 200 and the same data.
5. **Search by name:** GET `/booking?firstname=X&lastname=Y` includes the new booking's ID.
6. **Full update (cookie token):** PUT returns 200 with the new values, and a follow-up GET confirms they were saved.
7. **Partial update (Basic auth):** PATCH one field returns 200; that field changes and all other fields stay the same.
8. **Delete:** DELETE returns 201, and a follow-up GET returns 404.

## 4. Negative tests

1. **Bad credentials:** POST `/auth` with the wrong password should have no `token` and `reason: "Bad credentials"` in the body. Assert on the body, because the status is 200 (see surprise 1).
2. **Update without auth:** PUT or PATCH with no `Cookie` or `Authorization` returns 403, and a follow-up GET shows the booking hasn't changed.
3. **Delete with an invalid token:** DELETE with `Cookie: token=invalid` returns 403, and the booking still exists afterwards.
4. **Get a booking that doesn't exist:** GET a deleted ID returns 404.

Candidates for `test.fail()` known-bug tests, if we decide these count as bugs:
- POST `/booking` with missing fields should return 400, but returns 500.
- A `checkout` before `checkin`, or a non-numeric `totalprice`, should be rejected, but both are accepted.
