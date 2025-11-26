/* js/main.js - SMART STAY (cleaned & fixed)
   This file exposes UI functions to window so inline onclick attributes (Book/View)
   work even when loaded as a module.
*/

///////////////////////////////////////////////////////////////////////////////
// Imports
///////////////////////////////////////////////////////////////////////////////
import { createBooking, getRooms } from "./api.js";

///////////////////////////////////////////////////////////////////////////////
// Utilities
///////////////////////////////////////////////////////////////////////////////
function escapeHtml(s){
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtINR(v){
  if (v == null) return '₹0';
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.-]/g,''));
  return isNaN(n) ? String(v) : '₹' + n.toLocaleString('en-IN');
}

const TOAST_ROOT = document.getElementById('toast') || (() => {
  const d = document.createElement('div');
  d.id = 'toast';
  document.body.appendChild(d);
  return d;
})();

function showToast(text, type = 'info', ttl = 2500){
  try {
    const div = document.createElement('div');
    div.className = 'toast-item fade-in';
    div.style.background =
      (type === 'success') ? 'linear-gradient(90deg,#10b981,#059669)' :
      (type === 'error') ? 'linear-gradient(90deg,#ef4444,#dc2626)' :
      'linear-gradient(90deg,#4f46e5,#7c3aed)';
    div.innerHTML = `<div class="font-medium">${escapeHtml(text)}</div>`;
    TOAST_ROOT.appendChild(div);
    setTimeout(() => {
      div.style.transition = 'transform .3s, opacity .3s';
      div.style.transform = 'translateY(12px)';
      div.style.opacity = '0';
      setTimeout(() => div.remove(), 350);
    }, ttl);
  } catch (e) {
    console.error('toast error', e);
  }
}

///////////////////////////////////////////////////////////////////////////////
// Local fallback dataset (100 per city)
///////////////////////////////////////////////////////////////////////////////
const CITIES = ['Mumbai','Delhi','Bengaluru','Indore'];
const TYPES = ['single','double','suite'];
const AMEN_POOL = [['wifi','breakfast'], ['wifi','parking'], ['wifi','pool'], ['wifi','breakfast','parking'], ['wifi']];

function generateLocalRooms(){
  const arr = [];
  for (const city of CITIES){
    for (let i = 1; i <= 100; i++){
      const t = TYPES[(i-1) % TYPES.length];
      const base = (t === 'single') ? 1500 : (t === 'double' ? 2800 : 6000);
      const price = base + Math.round(Math.random() * 3800);
      arr.push({
        id: `r_${city}_${String(i).padStart(3,'0')}`,
        title: `${t.charAt(0).toUpperCase() + t.slice(1)} Room ${i}`,
        city,
        type: t,
        price,
        amenities: AMEN_POOL[i % AMEN_POOL.length],
        image: `https://picsum.photos/seed/${encodeURIComponent(city+'-'+i)}/800/600`,
        available: true
      });
    }
  }
  return arr;
}

window.LOCAL_ROOMS = generateLocalRooms();
window.ROOMS = window.LOCAL_ROOMS.slice(); // working default dataset

///////////////////////////////////////////////////////////////////////////////
// DOM refs
///////////////////////////////////////////////////////////////////////////////
const gridEl = document.getElementById('grid');
const totalRoomsEl = document.getElementById('totalRooms');
const priceAvgEl = document.getElementById('priceAvg');
const countLabelEl = document.getElementById('countLabel');
const priceInputEl = document.getElementById('price');
const typeFilterEl = document.getElementById('typeFilter');
const sortEl = document.getElementById('sort');
const paginationEl = document.getElementById('pagination');
const prevPageBtn = document.getElementById('prevPage');
const nextPageBtn = document.getElementById('nextPage');
const pageInfoEl = document.getElementById('pageInfo');

///////////////////////////////////////////////////////////////////////////////
// State
///////////////////////////////////////////////////////////////////////////////
window.ACTIVE_AMENITIES = [];
window.SELECTED_ROOM = null;
let ROOMS = window.ROOMS.slice(); // current working rooms (API or fallback)
let CURRENT_PAGE = 1;
const PER_PAGE = 12; // Number of rooms per page
let TOTAL_ROOMS = 0;

///////////////////////////////////////////////////////////////////////////////
// Normalization helpers
///////////////////////////////////////////////////////////////////////////////
function normCityInput(s){
  if (!s) return '';
  let t = String(s).trim().toLowerCase().replace(/\s+/g,'');
  if (t === 'bangalore') t = 'bengaluru';
  return t;
}
function normRoomCity(c){
  if (!c) return '';
  return String(c).trim().toLowerCase().replace(/\s+/g,'');
}

///////////////////////////////////////////////////////////////////////////////
// Render a room card
///////////////////////////////////////////////////////////////////////////////
function renderRoomCard(room){
  const div = document.createElement('div');
  div.className = 'bg-white rounded-2xl shadow p-4 card-hover flex flex-col';
  div.innerHTML = `
    <img src="${escapeHtml(room.image)}" alt="${escapeHtml(room.title)}" class="w-full h-40 object-cover rounded-lg mb-3">
    <div class="flex items-start justify-between gap-3">
      <div>
        <div class="font-semibold">${escapeHtml(room.title)}</div>
        <div class="text-sm muted">${escapeHtml(room.city)} • ${escapeHtml(room.type)}</div>
      </div>
      <div class="text-right">
        <div class="text-lg font-bold text-indigo-700">₹${Number(room.price).toLocaleString('en-IN')}</div>
        <div class="text-xs text-slate-500">per night</div>
      </div>
    </div>
    <div class="mt-3 text-sm text-slate-500">Amenities: ${escapeHtml((room.amenities||[]).join(', '))}</div>
    <div class="mt-4 flex gap-3 items-center">
      <button class="px-3 py-2 rounded-md border text-sm" onclick="window.viewRoomDetails && window.viewRoomDetails('${escapeHtml(room.id)}')">View</button>
      <button class="ml-auto px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold" onclick="window.selectRoomToBook && window.selectRoomToBook('${escapeHtml(room.id)}')">Book</button>
    </div>
  `;
  return div;
}

///////////////////////////////////////////////////////////////////////////////
// UI update / stats
///////////////////////////////////////////////////////////////////////////////
function updateRoomUI(list, showPagination = true){
  try {
    if (!gridEl) return;
    
    // Calculate pagination
    TOTAL_ROOMS = list ? list.length : 0;
    const totalPages = Math.ceil(TOTAL_ROOMS / PER_PAGE);
    const start = (CURRENT_PAGE - 1) * PER_PAGE;
    const end = start + PER_PAGE;
    const pageRooms = list ? list.slice(start, end) : [];

    gridEl.innerHTML = '';
    if (!pageRooms || pageRooms.length === 0){
      gridEl.innerHTML = `<div class="bg-white rounded-2xl shadow p-6 text-center col-span-full">No rooms found.</div>`;
    } else {
      const frag = document.createDocumentFragment();
      pageRooms.forEach(r => frag.appendChild(renderRoomCard(r)));
      gridEl.appendChild(frag);
    }

    // Update pagination controls
    if (showPagination && paginationEl && TOTAL_ROOMS > PER_PAGE) {
      paginationEl.classList.remove('hidden');
      if (prevPageBtn) prevPageBtn.disabled = CURRENT_PAGE === 1;
      if (nextPageBtn) nextPageBtn.disabled = CURRENT_PAGE >= totalPages;
      if (pageInfoEl) {
        pageInfoEl.textContent = `Page ${CURRENT_PAGE} of ${totalPages} (${TOTAL_ROOMS} total)`;
      }
    } else if (paginationEl) {
      paginationEl.classList.add('hidden');
    }

    // totalRooms: if a city is typed show 100 for available cities else 0
    const cityInput = (document.getElementById('city')?.value || '').trim();
    if (cityInput){
      const norm = normCityInput(cityInput);
      const avail = ['mumbai','delhi','bengaluru','indore'];
      totalRoomsEl.textContent = avail.includes(norm) ? '100' : '0';
    } else {
      totalRoomsEl.textContent = String(window.LOCAL_ROOMS.length); // 400
    }

    countLabelEl.textContent = `${TOTAL_ROOMS} stays`;
    if (!list || !list.length) priceAvgEl.textContent = '—';
    else {
      const sum = list.reduce((s,r) => s + Number(r.price||0), 0);
      priceAvgEl.textContent = `₹${Math.round(sum / list.length).toLocaleString('en-IN')}`;
    }
  } catch(e){
    console.error('updateRoomUI error', e);
  }
}

// Change page
window.changePage = function(delta){
  const totalPages = Math.ceil(TOTAL_ROOMS / PER_PAGE);
  const newPage = CURRENT_PAGE + delta;
  if (newPage >= 1 && newPage <= totalPages) {
    CURRENT_PAGE = newPage;
    // Re-render current rooms with new page
    updateRoomUI(ROOMS);
    // Scroll to top of results
    gridEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

///////////////////////////////////////////////////////////////////////////////
// Fetch rooms from API (with params) — fallback to local dataset on error
///////////////////////////////////////////////////////////////////////////////
async function fetchRoomsFromApi(params = {}){
  try {
    const data = await getRooms(params); // expected { count, page, per_page, rooms }
    if (data && Array.isArray(data.rooms)){
      ROOMS = data.rooms;
      updateRoomUI(ROOMS);
      return;
    }
    throw new Error('unexpected rooms response');
  } catch (e){
    console.warn('API rooms fetch failed, falling back to local dataset', e);
    showToast('Backend not reachable — using local demo data', 'error', 3000);

    let list = window.LOCAL_ROOMS.slice();

    // city
    const city = params.city || '';
    if (city){
      const norm = normCityInput(city);
      list = list.filter(r => normRoomCity(r.city) === norm);
    }

    // price
    if (params.max_price){
      const max = Number(params.max_price);
      if (!isNaN(max)) list = list.filter(r => Number(r.price) <= max);
    }

    // type
    if (params.type) list = list.filter(r => r.type === params.type);

    // amenities
    if (params.amenities){
      const req = String(params.amenities).split(',').map(x => x.trim()).filter(Boolean);
      if (req.length) list = list.filter(r => req.every(a => (r.amenities||[]).includes(a)));
    }

    // sort
    if (params.sort === 'price_asc') list.sort((a,b)=>a.price - b.price);
    if (params.sort === 'price_desc') list.sort((a,b)=>b.price - a.price);

    ROOMS = list;
    updateRoomUI(ROOMS);
  }
}

///////////////////////////////////////////////////////////////////////////////
// Filters and search
///////////////////////////////////////////////////////////////////////////////
window.toggleAmen = function(btn, amen){
  try {
    if (btn) {
      btn.classList.toggle('bg-indigo-50');
      btn.classList.toggle('border-indigo-300');
    }
    const idx = window.ACTIVE_AMENITIES.indexOf(amen);
    if (idx === -1) window.ACTIVE_AMENITIES.push(amen);
    else window.ACTIVE_AMENITIES.splice(idx, 1);
    applyFilters();
  } catch(e){ console.error('toggleAmen error', e); }
};

window.onPriceInput = function(el){
  if (!el) return;
  const val = Number(el.value || 0);
  document.getElementById('priceVal').textContent = `₹${Number(val).toLocaleString('en-IN')}`;
  applyFilters();
};

async function applyFilters(){
  // Reset to first page when filters change
  CURRENT_PAGE = 1;
  
  // build params and try to call API; fetchRoomsFromApi will fallback locally if needed
  const city = document.getElementById('city')?.value || '';
  const max_price = document.getElementById('price')?.value || '';
  const type = document.getElementById('typeFilter')?.value || '';
  const sort = document.getElementById('sort')?.value || '';
  const amenities = (window.ACTIVE_AMENITIES || []).join(',');

  const params = {};
  if (city) params.city = city;
  if (max_price) params.max_price = max_price;
  if (type) params.type = type;
  if (sort) params.sort = sort;
  if (amenities) params.amenities = amenities;

  await fetchRoomsFromApi(params);
}
window.applyFilters = applyFilters;

window.showAll = async function(){
  CURRENT_PAGE = 1;
  await fetchRoomsFromApi({ per_page: 999 });
};

///////////////////////////////////////////////////////////////////////////////
// Booking flow: modal open, validation, createBooking with fallback localStorage
///////////////////////////////////////////////////////////////////////////////
window.viewRoomDetails = function(roomId){
  // default: open booking modal
  selectRoomToBook(roomId);
};

function selectRoomToBook(roomOrId){
  try {
    let r = roomOrId;
    if (typeof r === 'string') {
      r = ROOMS.find(x => x.id === r) || window.LOCAL_ROOMS.find(x => x.id === r);
    }
    if (!r){ showToast('Room not found', 'error'); return; }
    window.SELECTED_ROOM = r;

    // fill modal info
    document.getElementById('modalTitle').textContent = r.title || `${r.city} room`;
    document.getElementById('modalImg').src = r.image || '';
    document.getElementById('modalDesc').textContent = `${r.city} • ${r.type} • Amenities: ${(r.amenities||[]).join(', ')}`;

    // Set minimum date to today
    const today = new Date().toISOString().split('T')[0];
    const modalCheckin = document.getElementById('modalCheckin');
    const modalCheckout = document.getElementById('modalCheckout');
    if (modalCheckin) {
      modalCheckin.min = today;
      modalCheckin.value = '';
    }
    if (modalCheckout) {
      modalCheckout.min = today;
      modalCheckout.value = '';
    }

    // Prefill dates from search form if available
    const ci = document.getElementById('checkin')?.value || '';
    const co = document.getElementById('checkout')?.value || '';
    const guests = document.getElementById('guests')?.value || '1';
    
    if (modalCheckin && ci) modalCheckin.value = ci;
    if (modalCheckout && co) modalCheckout.value = co;
    const modalGuests = document.getElementById('modalGuests');
    if (modalGuests) modalGuests.value = guests;

    // Reset modal to booking form view
    const bookingFormView = document.getElementById('bookingFormView');
    const bookingConfirmation = document.getElementById('bookingConfirmation');
    if (bookingFormView) bookingFormView.classList.remove('hidden');
    if (bookingConfirmation) bookingConfirmation.classList.add('hidden');

    // Update summary
    updateModalBookingSummary();

    // prefill last guest info
    const lastName = localStorage.getItem('ss_last_guest_name') || '';
    const lastEmail = localStorage.getItem('ss_last_guest_email') || '';
    document.getElementById('guestName').value = lastName;
    document.getElementById('guestEmail').value = lastEmail;

    // Clear any previous error messages
    const confirmMsgEl = document.getElementById('confirmMsg');
    if (confirmMsgEl) confirmMsgEl.textContent = '';

    // open modal
    const modal = document.getElementById('modal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
    setTimeout(()=> {
      // Focus on check-in date if not set, otherwise guest name
      if (!modalCheckin?.value) {
        modalCheckin?.focus();
      } else {
        document.getElementById('guestName')?.focus();
      }
    }, 140);
  } catch(e){ console.error('selectRoomToBook error', e); showToast('Unable to open booking modal', 'error'); }
}

// Update booking summary when dates/guests change in modal
// skipCheckoutValidation: if true, don't validate/clear checkout (used when checkout itself changes)
window.updateModalBookingSummary = function(skipCheckoutValidation = false){
  try {
    if (!window.SELECTED_ROOM) return;
    const r = window.SELECTED_ROOM;

    const ci = document.getElementById('modalCheckin')?.value || '';
    const modalCheckout = document.getElementById('modalCheckout');
    const co = modalCheckout?.value || '';
    const guests = document.getElementById('modalGuests')?.value || '1';
    
    // Update checkout min date to be at least check-in date + 1 day
    // Only do validation if checkin changed, not if checkout changed
    if (modalCheckout && !skipCheckoutValidation) {
      // This runs when check-in date changes
      const today = new Date().toISOString().split('T')[0];
      if (ci) {
        const checkinDate = new Date(ci);
        checkinDate.setDate(checkinDate.getDate() + 1);
        const minCheckoutDate = checkinDate.toISOString().split('T')[0];
        
        // Only update min if it's different to avoid unnecessary resets
        if (modalCheckout.min !== minCheckoutDate) {
          // Save current checkout value before updating min
          const currentCheckout = co;
          
          // Update min date (must be at least 1 day after check-in)
          modalCheckout.min = minCheckoutDate;
          
          // Only clear checkout if it's clearly invalid (before minimum allowed date)
          // Don't clear if it's equal to check-in, let the user finish selecting
          if (currentCheckout && currentCheckout < minCheckoutDate) {
            modalCheckout.value = '';
            // Clear the error message
            const confirmMsgEl = document.getElementById('confirmMsg');
            if (confirmMsgEl && confirmMsgEl.textContent.includes('Check-out')) {
              confirmMsgEl.textContent = '';
            }
          }
        }
      } else {
        // If no checkin date, set min to today (only if different)
        if (modalCheckout.min !== today) {
          modalCheckout.min = today;
        }
      }
    } else if (modalCheckout && skipCheckoutValidation && ci) {
      // When checkout changes, just update the min date - don't clear anything
      // Let the user finish selecting their date
      const checkinDate = new Date(ci);
      checkinDate.setDate(checkinDate.getDate() + 1);
      const minCheckoutDate = checkinDate.toISOString().split('T')[0];
      if (modalCheckout.min !== minCheckoutDate) {
        modalCheckout.min = minCheckoutDate;
      }
      // Don't clear or validate here - let the form submission handle validation
    }

    const nights = (ci && co) ? Math.max(1, Math.round((new Date(co) - new Date(ci)) / (1000*60*60*24))) : 0;
    const total = (r.price || 0) * nights;

    // Update summary display
    const sumDatesEl = document.getElementById('sumDates');
    const sumGuestsEl = document.getElementById('sumGuests');
    const sumPriceEl = document.getElementById('sumPrice');
    const summaryEl = document.getElementById('bookingSummary');
    const detailEl = document.getElementById('summaryDetails');

    if (sumDatesEl) {
      sumDatesEl.textContent = ci && co ? `${ci} → ${co} (${nights} night${nights>1?'s':''})` : 'Select check-in and check-out dates';
    }
    if (sumGuestsEl) {
      sumGuestsEl.textContent = `${guests} guest${guests>1?'s':''}`;
    }
    if (sumPriceEl) {
      if (nights > 0) {
        sumPriceEl.textContent = `₹${total.toLocaleString('en-IN')}`;
      } else {
        sumPriceEl.textContent = `₹${(r.price || 0).toLocaleString('en-IN')} per night`;
      }
    }

    // Update detailed summary
    if (detailEl && ci && co) {
      detailEl.innerHTML = `🏨 <strong>${escapeHtml(r.title)}</strong><br>📅 ${escapeHtml(ci)} → ${escapeHtml(co)} (${nights} night${nights>1?'s':''})<br>👥 ${escapeHtml(String(guests))} guest${guests>1?'s':''}<br>💰 Total: <strong>₹${total.toLocaleString('en-IN')}</strong>`;
      if (summaryEl) summaryEl.classList.remove('hidden');
    } else {
      if (summaryEl) summaryEl.classList.add('hidden');
    }
  } catch(e) {
    console.error('updateModalBookingSummary error', e);
  }
};

function closeModal(){
  const modal = document.getElementById('modal');
  if (!modal) return;
  
  // Reset modal state
  const bookingFormView = document.getElementById('bookingFormView');
  const bookingConfirmation = document.getElementById('bookingConfirmation');
  
  if (bookingFormView) bookingFormView.classList.remove('hidden');
  if (bookingConfirmation) bookingConfirmation.classList.add('hidden');
  
  // Clear form
  const guestNameInput = document.getElementById('guestName');
  const guestEmailInput = document.getElementById('guestEmail');
  if (guestNameInput) guestNameInput.value = '';
  if (guestEmailInput) guestEmailInput.value = '';
  
  // Clear error messages
  const confirmMsgEl = document.getElementById('confirmMsg');
  if (confirmMsgEl) confirmMsgEl.textContent = '';
  
  modal.classList.add('hidden'); 
  modal.classList.remove('flex');
}

// Show booking confirmation in modal
function showBookingConfirmation(booking){
  try {
    // Hide entire booking form view (including image, dates, form)
    const bookingFormView = document.getElementById('bookingFormView');
    const bookingConfirmation = document.getElementById('bookingConfirmation');
    
    if (bookingFormView) bookingFormView.classList.add('hidden');
    if (bookingConfirmation) {
      bookingConfirmation.classList.remove('hidden');
      
      // Populate confirmation details
      document.getElementById('confirmationBookingId').textContent = `Booking ID: ${escapeHtml(booking.id || '')}`;
      document.getElementById('confirmationHotel').textContent = escapeHtml(booking.hotel || '');
      document.getElementById('confirmationGuestName').textContent = escapeHtml(booking.guestName || '');
      document.getElementById('confirmationDates').textContent = `${escapeHtml(booking.start || '')} → ${escapeHtml(booking.end || '')} (${booking.nights || 0} night${(booking.nights || 0) > 1 ? 's' : ''})`;
      document.getElementById('confirmationGuests').textContent = `${booking.guests || 1} guest${(booking.guests || 1) > 1 ? 's' : ''}`;
      document.getElementById('confirmationTotal').textContent = fmtINR(booking.total || 0);
    }
    
    // Scroll to top of modal content
    const modalContent = document.querySelector('#modal > div');
    if (modalContent) modalContent.scrollTop = 0;
  } catch(e) {
    console.error('showBookingConfirmation error', e);
  }
}

///////////////////////////////////////////////////////////////////////////////
// Booking helpers: sequence & storage
///////////////////////////////////////////////////////////////////////////////
const CITY_CODE = { 'mumbai':'MUM','delhi':'DEL','bengaluru':'BLR','bangalore':'BLR','indore':'IND' };
const TYPE_CODE = { 'single':'S','double':'D','suite':'SU' };
const SEQ_KEY = 'ss_booking_seq_v1';

function loadSeqObj(){ try{ return JSON.parse(localStorage.getItem(SEQ_KEY) || '{}'); } catch(e){ return {}; } }
function saveSeqObj(o){ try{ localStorage.setItem(SEQ_KEY, JSON.stringify(o)); } catch(e){} }
function nextSeq(typeCode, cityCode){
  const key = `${typeCode}_${cityCode}`;
  const obj = loadSeqObj();
  const n = (Number(obj[key])||0) + 1;
  obj[key] = n;
  saveSeqObj(obj);
  return String(n).padStart(3,'0');
}
function normCityKey(name){
  if(!name) return '';
  const s = String(name).trim().toLowerCase();
  if (s === 'bangalore') return 'bengaluru';
  return s.replace(/\s+/g,'');
}
function makeBookingId(roomType, city){
  const tkey = (roomType||'').toLowerCase();
  const ckey = normCityKey(city||'');
  const typeCode = TYPE_CODE[tkey] || tkey.slice(0,2).toUpperCase();
  const cityCode = CITY_CODE[ckey] || (ckey.slice(0,3).toUpperCase());
  const seq = nextSeq(typeCode, cityCode);
  return `${typeCode}_${cityCode}_${typeCode}_${seq}`;
}
function saveBookingObj(b){
  try {
    const arr = JSON.parse(localStorage.getItem('ss_bookings') || '[]');
    arr.unshift(b);
    localStorage.setItem('ss_bookings', JSON.stringify(arr));
  } catch(e){ console.error('saveBookingObj', e); }
}

///////////////////////////////////////////////////////////////////////////////
// Booking submission handler (tries backend, falls back to localStorage)
///////////////////////////////////////////////////////////////////////////////
async function handleBookingSubmit(e){
  if (e && e.preventDefault) e.preventDefault();
  if (!window.SELECTED_ROOM){ document.getElementById('confirmMsg').textContent = 'Please select a room.'; return; }

  const guestName = (document.getElementById('guestName')?.value || '').trim();
  const guestEmail = (document.getElementById('guestEmail')?.value || '').trim();
  // Use modal date inputs instead of search form inputs
  const checkin = document.getElementById('modalCheckin')?.value;
  const checkout = document.getElementById('modalCheckout')?.value;
  const guests = Number(document.getElementById('modalGuests')?.value || 1);

  const confirmMsgEl = document.getElementById('confirmMsg');
  if (!guestName){ if (confirmMsgEl) confirmMsgEl.textContent = 'Guest name required.'; document.getElementById('guestName')?.focus(); return; }
  if (!guestEmail){ if (confirmMsgEl) confirmMsgEl.textContent = 'Email is required.'; document.getElementById('guestEmail')?.focus(); return; }
  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(guestEmail)){ if (confirmMsgEl) confirmMsgEl.textContent = 'Please enter a valid email address.'; document.getElementById('guestEmail')?.focus(); return; }
  if (!checkin || !checkout){ if (confirmMsgEl) confirmMsgEl.textContent = 'Please select both check-in and check-out dates.'; return; }
  if (new Date(checkout) <= new Date(checkin)){ 
    if (confirmMsgEl) confirmMsgEl.textContent = 'Check-out date must be at least one day after check-in date.'; 
    document.getElementById('modalCheckout')?.focus();
    return; 
  }

  const nights = Math.max(1, Math.round((new Date(checkout) - new Date(checkin)) / (1000*60*60*24)));
  const room = window.SELECTED_ROOM;
  const total = (Number(room.price) || 0) * nights;

  const payload = {
    room_id: room.id,
    start: checkin,
    end: checkout,
    guests,
    guestName,
    guestEmail
  };

  try {
    const resp = await createBooking(payload); // backend should return { booking }
    if (resp && resp.booking && resp.booking.id) {
      localStorage.setItem('ss_last_guest_name', guestName);
      localStorage.setItem('ss_last_guest_email', guestEmail);
      showToast(`Booking confirmed (${resp.booking.id})`, 'success');
      showBookingConfirmation(resp.booking);
      return;
    } else if (resp && resp.error) {
      throw new Error(resp.error || 'Booking error');
    } else {
      throw new Error('Unexpected booking response');
    }
  } catch (err){
    console.warn('createBooking failed -> fallback to localStorage', err);

    const bookingId = makeBookingId(room.type || 'room', room.city || (document.getElementById('city')?.value || ''));
    const localBooking = {
      id: bookingId,
      hotel: `${room.city} - ${room.title}`,
      room: room.type,
      roomTitle: room.title,
      start: checkin,
      end: checkout,
      nights,
      guests,
      guestName,
      guestEmail,
      total,
      status: 'Confirmed (local)',
      createdAt: new Date().toISOString()
    };

    try {
      saveBookingObj(localBooking);
      localStorage.setItem('ss_last_guest_name', guestName);
      localStorage.setItem('ss_last_guest_email', guestEmail);
      showToast(`Booking saved locally (${bookingId})`, 'success');
      showBookingConfirmation(localBooking);
      return;
    } catch(e){
      if (confirmMsgEl) confirmMsgEl.textContent = 'Failed to save booking. Try again.';
      showToast('Booking failed', 'error');
      console.error('local fallback failed', e);
    }
  }
}

///////////////////////////////////////////////////////////////////////////////
// Bootstrapping: wire submit & search on DOM ready
///////////////////////////////////////////////////////////////////////////////
document.addEventListener('DOMContentLoaded', ()=>{
  try {
    // booking form
    const form = document.getElementById('bookingForm');
    if (form) form.addEventListener('submit', handleBookingSubmit);

    // search form wiring
    const searchForm = document.getElementById('searchForm');
    if (searchForm) searchForm.addEventListener('submit', (ev) => { ev.preventDefault(); applyFilters(); });

    // wire sort/price/type
    if (sortEl) sortEl.addEventListener('change', applyFilters);
    if (priceInputEl) priceInputEl.addEventListener('input', function(){ onPriceInput(this); });
    if (typeFilterEl) typeFilterEl.addEventListener('change', applyFilters);

    // initial: try to fetch rooms from API; fallback handled inside fetchRoomsFromApi
    showAll();
  } catch (e) {
    console.error('DOMContentLoaded handler error', e);
  }
});

///////////////////////////////////////////////////////////////////////////////
// Expose functions to inline HTML handlers
///////////////////////////////////////////////////////////////////////////////
Object.assign(window, {
  selectRoomToBook,
  viewRoomDetails: window.viewRoomDetails,
  applyFilters,
  toggleAmen: window.toggleAmen,
  onPriceInput: window.onPriceInput,
  showAll: window.showAll,
  updateModalBookingSummary: window.updateModalBookingSummary,
  closeModal,
  showBookingConfirmation
});