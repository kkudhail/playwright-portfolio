// k6 load test for the Restful Booker API. Plan and baseline: docs/perf-notes.md.
//
// The size of the run comes from the command line, so the same script runs
// the baseline and the load test:
//   baseline:  k6 run --vus 1  --duration 1m perf/k6/booking-load.js
//   load test: k6 run --vus 10 --duration 1m perf/k6/booking-load.js
//
// The sandbox is public and shared, so the load is kept polite: think time
// between iterations, a global cap of 10 requests per second, and every
// booking this script creates is deleted in the same iteration. If the
// server forgets our token (a sandbox restart), a VU gets a new one and
// retries once, so the clean-up still works.

import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = 'https://restful-booker.herokuapp.com';

// The demo credentials are defined only in this file, which the Playwright
// API tests also import. open() must run in the init context and resolves
// the path relative to this script.
const CREDENTIALS = JSON.parse(open('../../tests/support/booker-credentials.json'));

const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };

// How many times a VU had to get a new token after a 403. Expected to be 0;
// anything else means the server forgot our token (e.g. a sandbox reset).
const tokenRefreshes = new Counter('token_refreshes');

// Each VU starts with the token from setup() and replaces it if it stops working.
let vuToken = null;

export const options = {
  // Global cap across all VUs. Still in k6 v2.4.0, documented as discouraged
  // because each load generator applies it separately in distributed runs.
  // That doesn't apply to one local run. See docs/perf-notes.md.
  rps: 10,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)'],
  // From the 2026-12-15 baseline: worst p95 208 ms, doubled and rounded up.
  // Each metric's thresholds are in one array: a repeated key is silently ignored.
  thresholds: {
    http_req_duration: ['p(95)<500'],
    'http_req_duration{name:POST /booking}': ['p(95)<500'],
    'http_req_duration{name:GET /booking/:id}': ['p(95)<500'],
    'http_req_duration{name:GET /booking?name}': ['p(95)<500'],
    'http_req_duration{name:PATCH /booking/:id}': ['p(95)<500'],
    'http_req_duration{name:DELETE /booking/:id}': ['p(95)<500'],
    http_req_failed: [
      'rate<0.01',
      // Politeness: stop at once if the server is struggling.
      { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '10s' },
    ],
    // Checks don't fail a run on their own; this threshold makes them count.
    checks: ['rate>0.99'],
  },
};

/** Parses a JSON body, or returns null if the body isn't JSON (e.g. "Internal Server Error"). */
function jsonOrNull(res) {
  try {
    return res.json();
  } catch (e) {
    return null;
  }
}

/** Runs once before the VUs start: wakes the dyno and gets one token for every VU. */
export function setup() {
  const ping = http.get(`${BASE_URL}/ping`, { tags: { name: 'GET /ping (setup)' } });
  check(ping, {
    'ping: status 201': (r) => r.status === 201,
    'ping: body is "Created"': (r) => r.body === 'Created',
  });

  const token = requestToken('POST /auth (setup)');
  if (token === null) {
    exec.test.abort('POST /auth in setup() returned no token');
  }
  return { token };
}

/**
 * POSTs /auth and returns the token, or null if there isn't one. Bad
 * credentials also return 200, so the token in the body is what proves success.
 */
function requestToken(name) {
  const auth = http.post(`${BASE_URL}/auth`, JSON.stringify(CREDENTIALS), {
    headers: JSON_HEADERS,
    tags: { name },
  });
  const body = jsonOrNull(auth);
  const ok = check(auth, {
    'auth: status 200': (r) => r.status === 200,
    'auth: body has a token': () => body !== null && typeof body.token === 'string' && body.token.length > 0,
  });
  return ok ? body.token : null;
}

/**
 * Sends a request that needs auth. If it returns 403, the server has
 * probably forgotten our token (it is kept in memory and lost when the
 * sandbox restarts), so get a new one for this VU and retry once. The 403
 * is a real response and still counts in http_req_failed.
 */
function withAuth(send) {
  const res = send(vuToken);
  if (res.status !== 403) {
    return res;
  }
  const fresh = requestToken('POST /auth (refresh)');
  if (fresh === null) {
    return res;
  }
  tokenRefreshes.add(1);
  vuToken = fresh;
  return send(vuToken);
}

/** One iteration: create, read, search for, update and delete one booking. */
export default function (data) {
  if (vuToken === null) {
    vuToken = data.token;
  }
  const authHeaders = (token) => ({ ...JSON_HEADERS, Cookie: `token=${token}` });

  // Unique, recognisable names: the sandbox is shared with everyone.
  const id = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now()}`;
  const booking = {
    firstname: `Perf-${id}`,
    lastname: `Load-${id}`,
    totalprice: 150,
    depositpaid: true,
    bookingdates: { checkin: '2027-03-01', checkout: '2027-03-05' },
    additionalneeds: 'Breakfast',
  };

  // 1. Create
  const created = http.post(`${BASE_URL}/booking`, JSON.stringify(booking), {
    headers: JSON_HEADERS,
    tags: { name: 'POST /booking' },
  });
  const createdBody = jsonOrNull(created);
  const createOk = check(created, {
    'create: status 200': (r) => r.status === 200,
    'create: bookingid is a number': () => createdBody !== null && typeof createdBody.bookingid === 'number',
    'create: firstname matches': () => createdBody !== null && createdBody.booking?.firstname === booking.firstname,
  });
  if (!createOk || createdBody === null || typeof createdBody.bookingid !== 'number') {
    // Nothing to read, update or delete. Pause anyway so a failing server isn't hammered.
    sleep(1 + Math.random() * 2);
    return;
  }
  const bookingId = createdBody.bookingid;

  // 2. Read
  const fetched = http.get(`${BASE_URL}/booking/${bookingId}`, {
    headers: JSON_HEADERS,
    tags: { name: 'GET /booking/:id' },
  });
  const fetchedBody = jsonOrNull(fetched);
  check(fetched, {
    'get: status 200': (r) => r.status === 200,
    'get: firstname matches': () => fetchedBody !== null && fetchedBody.firstname === booking.firstname,
    'get: totalprice matches': () => fetchedBody !== null && fetchedBody.totalprice === booking.totalprice,
  });

  // 3. Search by name (never the unfiltered list: it returns every ID in the sandbox)
  const found = http.get(
    `${BASE_URL}/booking?firstname=${encodeURIComponent(booking.firstname)}&lastname=${encodeURIComponent(booking.lastname)}`,
    { headers: JSON_HEADERS, tags: { name: 'GET /booking?name' } },
  );
  const foundBody = jsonOrNull(found);
  check(found, {
    'search: status 200': (r) => r.status === 200,
    'search: results include the new booking': () =>
      Array.isArray(foundBody) && foundBody.some((b) => b.bookingid === bookingId),
  });

  // 4. Partial update
  const patched = withAuth((token) =>
    http.patch(`${BASE_URL}/booking/${bookingId}`, JSON.stringify({ totalprice: 175 }), {
      headers: authHeaders(token),
      tags: { name: 'PATCH /booking/:id' },
    }),
  );
  const patchedBody = jsonOrNull(patched);
  check(patched, {
    'patch: status 200': (r) => r.status === 200,
    'patch: totalprice is the new value': () => patchedBody !== null && patchedBody.totalprice === 175,
  });

  // 5. Delete: always runs once the booking exists, so nothing is left behind.
  const deleted = withAuth((token) =>
    http.del(`${BASE_URL}/booking/${bookingId}`, null, {
      headers: authHeaders(token),
      tags: { name: 'DELETE /booking/:id' },
    }),
  );
  const deleteOk = check(deleted, {
    'delete: status 201 (documented)': (r) => r.status === 201,
    'delete: body is "Created"': (r) => r.body === 'Created',
  });
  if (!deleteOk) {
    // The name tag hides the real ID in the results, so log it for manual clean-up.
    console.warn(`Booking ${bookingId} was not deleted: ${deleted.status} ${deleted.body}`);
  }

  // Think time: a random 1-3 s pause, as a user would take.
  sleep(1 + Math.random() * 2);
}
