import { randomUUID } from 'crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import bookerCredentials from './booker-credentials.json';

// Helpers for the Restful Booker API tests in tests/api/. Requests use the
// 'api' project's baseURL and JSON headers from playwright.config.ts.
// API behaviour and quirks are recorded in docs/api-notes.md.

/**
 * Public demo credentials from the Restful Booker API docs. Defined only in
 * booker-credentials.json, which the k6 load test (perf/k6/) also reads.
 */
export const ADMIN_CREDENTIALS: Readonly<{ username: string; password: string }> = bookerCredentials;

export interface BookingDates {
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
}

export interface Booking {
  firstname: string;
  lastname: string;
  totalprice: number;
  depositpaid: boolean;
  bookingdates: BookingDates;
  additionalneeds?: string;
}

export interface CreatedBooking {
  bookingid: number;
  booking: Booking;
}

/**
 * Builds a valid booking payload. The sandbox is shared with everyone, so the
 * names carry a unique suffix: searches by name then find only this booking.
 * Pass overrides to change any field.
 */
export function buildBooking(overrides: Partial<Booking> = {}): Booking {
  const id = randomUUID().slice(0, 8);
  return {
    firstname: `Test-${id}`,
    lastname: `Booker-${id}`,
    totalprice: 150,
    depositpaid: true,
    bookingdates: { checkin: '2027-03-01', checkout: '2027-03-05' },
    additionalneeds: 'Breakfast',
    ...overrides,
  };
}

/**
 * Gets an auth token for the Cookie header (`Cookie: token=<token>`).
 * Bad credentials also return 200 (see docs/api-notes.md), so this checks the
 * body has a token rather than trusting the status.
 */
export async function getToken(request: APIRequestContext): Promise<string> {
  const response = await request.post('/auth', { data: ADMIN_CREDENTIALS });
  expect(response.status(), 'POST /auth status').toBe(200);
  const body = await response.json();
  expect(body.token, `POST /auth returned no token: ${JSON.stringify(body)}`).toEqual(expect.any(String));
  return body.token;
}

/** The Basic auth header value for the demo credentials: an alternative to the token cookie. */
export function basicAuthHeader(): string {
  const { username, password } = ADMIN_CREDENTIALS;
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

/** Creates a booking and returns its ID and the booking the API saved. Fails if the create fails. */
export async function createBooking(
  request: APIRequestContext,
  booking: Booking = buildBooking(),
): Promise<CreatedBooking> {
  const response = await request.post('/booking', { data: booking });
  expect(response.status(), 'POST /booking status').toBe(200);
  const body: CreatedBooking = await response.json();
  expect(body.bookingid, 'POST /booking returned no bookingid').toEqual(expect.any(Number));
  return body;
}

/**
 * Deletes a booking: for clean-up after a test. Succeeds if the booking is
 * gone (201), or was already gone (405: the API's reply for a deleted ID,
 * see docs/api-notes.md), so a test that deleted its own booking can still
 * call this safely.
 */
export async function deleteBooking(request: APIRequestContext, bookingId: number): Promise<void> {
  const response = await request.delete(`/booking/${bookingId}`, {
    headers: { Authorization: basicAuthHeader() },
  });
  expect([201, 405], `DELETE /booking/${bookingId} status`).toContain(response.status());
}
