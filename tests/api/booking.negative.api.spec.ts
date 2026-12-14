import { test, expect } from '@playwright/test';
import {
  ADMIN_CREDENTIALS,
  buildBooking,
  createBooking,
  deleteBooking,
} from '../support/bookingApi';

// Negative API tests for Restful Booker: see section 4 of docs/api-notes.md.
// Each test creates its own bookings, records their IDs in createdIds, and
// afterEach deletes them even if the test failed.

test.describe('Restful Booker API: negative', () => {
  let createdIds: number[];

  test.beforeEach(() => {
    createdIds = [];
  });

  test.afterEach(async ({ request }) => {
    for (const id of createdIds) {
      await deleteBooking(request, id);
    }
  });

  test('auth: bad credentials return no token and a "Bad credentials" reason', async ({ request }) => {
    const response = await request.post('/auth', {
      data: { username: ADMIN_CREDENTIALS.username, password: 'wrong-password' },
    });

    // Bad credentials still return 200, not 401, so the body is what shows the
    // failure. See docs/api-notes.md#2-surprises-and-departures-from-rest-conventions
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ reason: 'Bad credentials' });
    expect(body).not.toHaveProperty('token');
  });

  test('update without auth: PUT and PATCH return 403 and the booking is unchanged', async ({ request }) => {
    const original = buildBooking();
    const { bookingid } = await createBooking(request, original);
    createdIds.push(bookingid);

    const put = await request.put(`/booking/${bookingid}`, {
      data: buildBooking({ totalprice: 999 }),
    });
    expect(put.status()).toBe(403);
    expect(await put.text()).toBe('Forbidden');

    const patch = await request.patch(`/booking/${bookingid}`, {
      data: { firstname: 'Unauthorised' },
    });
    expect(patch.status()).toBe(403);
    expect(await patch.text()).toBe('Forbidden');

    const saved = await request.get(`/booking/${bookingid}`);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual(original);
  });

  test('delete with an invalid token: returns 403 and the booking still exists', async ({ request }) => {
    const original = buildBooking();
    const { bookingid } = await createBooking(request, original);
    createdIds.push(bookingid);

    const response = await request.delete(`/booking/${bookingid}`, {
      headers: { Cookie: 'token=invalid-token' },
    });

    expect(response.status()).toBe(403);
    expect(await response.text()).toBe('Forbidden');

    const saved = await request.get(`/booking/${bookingid}`);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual(original);
  });

  test('get a deleted booking: returns 404', async ({ request }) => {
    const { bookingid } = await createBooking(request);
    // Recorded so afterEach still cleans up if the delete below fails.
    createdIds.push(bookingid);
    await deleteBooking(request, bookingid);

    const response = await request.get(`/booking/${bookingid}`);

    expect(response.status()).toBe(404);
    expect(await response.text()).toBe('Not Found');
  });

  test('create with a required field missing: returns 400', async ({ request }) => {
    // Known bug: the API returns 500 Internal Server Error instead of 400.
    // See docs/api-notes.md#2-surprises-and-departures-from-rest-conventions (item 5)
    test.fail();

    const { firstname: _omitted, ...withoutFirstname } = buildBooking();

    const response = await request.post('/booking', { data: withoutFirstname });

    // If a booking were created after all, make sure afterEach deletes it.
    const text = await response.text();
    const bookingid = text.match(/"bookingid":(\d+)/)?.[1];
    if (bookingid) createdIds.push(Number(bookingid));

    expect(response.status()).toBe(400);
    expect(bookingid, 'no booking should be created').toBeUndefined();
  });
});
