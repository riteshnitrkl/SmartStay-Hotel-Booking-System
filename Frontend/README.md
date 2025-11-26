SMART STAY — Frontend (two-page demo)

Files:
- index.html  -> Search page (results + booking modal)
- booking.html -> Booking confirmation page (reads last booking from localStorage)
- js/main.js  -> Shared JavaScript (mock data + actions)

Run:
1. Put files into a folder (index.html, booking.html, js/main.js).
2. Serve with a static server (recommended):
   python -m http.server 5173
   Open http://localhost:5173/index.html
3. Demo flow:
   - Search (try "Mumbai" or "Delhi")
   - View room → Confirm booking (stores in browser)
   - Click My Bookings or open booking.html to see details

Integrate with Python backend:
- Replace MOCK data and booking persistence in js/main.js with fetch calls to your Django/Flask API.
- Use CORS during development or serve built frontend from backend in production.

Notes:
- Tailwind used via CDN (no build) for fast prototyping.
- Booking is demo-only: the app stores reservations in localStorage.
