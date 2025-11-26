// Frontend/js/api.js

const API_BASE = window.location.origin.includes("localhost")
  ? "http://127.0.0.1:5000/api"
  : "/api";

export async function getRooms(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/rooms?${query}`);
  return res.json();
}

export async function createBooking(data) {
  const res = await fetch(`${API_BASE}/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function getBookings() {
  const res = await fetch(`${API_BASE}/bookings`, {
    credentials: 'include' // Important for session cookies
  });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.error || 'Failed to fetch bookings');
  }
  return res.json();
}

export async function deleteBooking(bookingId) {
  const res = await fetch(`${API_BASE}/bookings/${bookingId}`, {
    method: "DELETE",
    credentials: 'include' // Important for session cookies
  });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.error || 'Failed to delete booking');
  }
  return res.json();
}