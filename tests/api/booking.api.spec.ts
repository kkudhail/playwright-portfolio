import { test, expect } from '@playwright/test';
import {
  ADMIN_CREDENTIALS,
  basicAuthHeader,
  buildBooking,
  createBooking,
  deleteBooking,
  getToken,
} from '../support/bookingApi';

// P0 API tests for Restful Booker: see section 3 of docs/api-notes.md.
// Each test creates its own bookings, records their IDs in createdIds, and
// afterEach deletes them even if the test failed.

test.describe('Restful Booker API: P0', () => {
  let createdIds: number[];

  test.beforeEach(() => {
    createdIds = [];
  });

  test.afterEach(async ({ request }) => {
    for (const id of createdIds) {
      await deleteBooking(request, id);
    }
  });

  test('health check: GET /ping returns 201', async ({ request }) => {
    const response = await request.get('/ping');

    // 201 Created for a GET is documented but unusual: a health check would
    // normally return 200. See docs/api-notes.md#2-surprises-and-departures-from-rest-conventions
    expect(response.status()).toBe(201);
    expect(await response.text()).toBe('Created');
  });

  test('auth: valid credentials return a token', async ({ request }) => {
    const response = await request.post('/auth', { data: ADMIN_CREDENTIALS });

    expect(response.status()).toBe(200);
    const body = await response.json();
    // Bad credentials also return 200, so the token in the body is what proves success.
    expect(body).toEqual({ token: expect.any(String) });
    expect(body.token).not.toBe('');
  });

  test('create: POST /booking returns the new ID and the booking as sent', async ({ request }) => {
    const payload = buildBooking();

    const response = await request.post('/booking', { data: payload });

    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.bookingid).toEqual(expect.any(Number));
    createdIds.push(body.bookingid);
    expect(body).toEqual({ bookingid: body.bookingid, booking: payload });
  });

  test('get: GET /booking/:id returns the booking that was created', async ({ request }) => {
    const payload = buildBooking();
    const { bookingid } = await createBooking(request, payload);
    createdIds.push(bookingid);

    const response = await request.get(`/booking/${bookingid}`);

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(payload);
  });

  test('search: GET /booking by first and last name finds the new booking', async ({ request }) => {
    const payload = buildBooking();
    const { bookingid } = await createBooking(request, payload);
    createdIds.push(bookingid);

    const response = await request.get('/booking', {
      params: { firstname: payload.firstname, lastname: payload.lastname },
    });

    expect(response.status()).toBe(200);
    // The names are unique to this test, so the new booking is the only match.
    expect(await response.json()).toEqual([{ bookingid }]);
  });

  test('full update: PUT with a token cookie replaces the booking', async ({ request }) => {
    const { bookingid } = await createBooking(request);
    createdIds.push(bookingid);
    const token = await getToken(request);
    const updated = buildBooking({
      totalprice: 275,
      depositpaid: false,
      bookingdates: { checkin: '2027-04-10', checkout: '2027-04-12' },
      additionalneeds: 'Late checkout',
    });

    const response = await request.put(`/booking/${bookingid}`, {
      headers: { Cookie: `token=${token}` },
      data: updated,
    });

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(updated);

    const saved = await request.get(`/booking/${bookingid}`);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual(updated);
  });

  test('partial update: PATCH with Basic auth changes one field and keeps the rest', async ({ request }) => {
    const original = buildBooking();
    const { bookingid } = await createBooking(request, original);
    createdIds.push(bookingid);
    const expected = { ...original, firstname: `${original.firstname}-patched` };

    const response = await request.patch(`/booking/${bookingid}`, {
      headers: { Authorization: basicAuthHeader() },
      data: { firstname: expected.firstname },
    });

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(expected);

    const saved = await request.get(`/booking/${bookingid}`);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual(expected);
  });

  test('delete: DELETE /booking/:id removes the booking', async ({ request }) => {
    const { bookingid } = await createBooking(request);
    // Recorded so afterEach still cleans up if the delete below fails.
    createdIds.push(bookingid);
    const token = await getToken(request);

    const response = await request.delete(`/booking/${bookingid}`, {
      headers: { Cookie: `token=${token}` },
    });

    // 201 Created for a DELETE is documented but unusual: 200 or 204 would be
    // normal. See docs/api-notes.md#2-surprises-and-departures-from-rest-conventions
    expect(response.status()).toBe(201);
    expect(await response.text()).toBe('Created');

    const gone = await request.get(`/booking/${bookingid}`);
    expect(gone.status()).toBe(404);
    expect(await gone.text()).toBe('Not Found');
  });
});
