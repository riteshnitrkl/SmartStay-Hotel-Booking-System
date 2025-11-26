# app.py
import os
from pathlib import Path
from datetime import datetime
import json
from flask import Flask, jsonify, request, send_from_directory, session
from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate
from flask_cors import CORS
from flask_mail import Mail, Message
from dotenv import load_dotenv
from functools import wraps

# Load .env if present
load_dotenv()

# ---------------------------
# App & DB path setup
# ---------------------------
BASE_DIR = Path(__file__).resolve().parent
INSTANCE_DIR = BASE_DIR / "instance"
INSTANCE_DIR.mkdir(parents=True, exist_ok=True)  

env_db = os.getenv("DATABASE_URL", "").strip()
if env_db:
    # If env var is a plain filesystem path (no scheme) convert to sqlite URI
    if "://" not in env_db:
        env_path = Path(env_db)
        # ensure parent dir exists
        if not env_path.parent.exists():
            env_path.parent.mkdir(parents=True, exist_ok=True)
        # use resolved absolute path
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{env_path.resolve().as_posix()}"
    else:
        SQLALCHEMY_DATABASE_URI = env_db
else:
    # ensure we use an absolute resolved path for the default DB file
    SQLALCHEMY_DATABASE_URI = f"sqlite:///{(INSTANCE_DIR / 'smartstay.db').resolve().as_posix()}"

print("Using DB URI:", SQLALCHEMY_DATABASE_URI)


# Flask app
app = Flask(__name__, static_folder="Frontend")
app.config["SQLALCHEMY_DATABASE_URI"] = SQLALCHEMY_DATABASE_URI
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "smart-stay-secret-key-change-in-production")

# Email configuration
app.config["MAIL_SERVER"] = os.getenv("MAIL_SERVER", "smtp.gmail.com")
app.config["MAIL_PORT"] = int(os.getenv("MAIL_PORT", "587"))
app.config["MAIL_USE_TLS"] = os.getenv("MAIL_USE_TLS", "True").lower() == "true"
app.config["MAIL_USE_SSL"] = os.getenv("MAIL_USE_SSL", "False").lower() == "true"
app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME", "")
app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD", "")
app.config["MAIL_DEFAULT_SENDER"] = os.getenv("MAIL_DEFAULT_SENDER", os.getenv("MAIL_USERNAME", ""))

CORS(app, supports_credentials=True)
db = SQLAlchemy(app)
migrate = Migrate(app, db)
mail = Mail(app)

# ---------------------------
# Constants & helpers
# ---------------------------
# Admin credentials (can be overridden via environment variables)
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")

CITIES_CANON = {
    "mumbai": "Mumbai",
    "delhi": "Delhi",
    "bengaluru": "Bengaluru",
    "bangalore": "Bengaluru",
    "indore": "Indore",
}

CITY_CODE = {
    "mumbai": "MUM",
    "delhi": "DEL",
    "bengaluru": "BLR",
    "indore": "IND",
}

TYPE_CODE = {
    "single": "S",
    "double": "D",
    "suite": "SU",
}

def norm_city_key(s: str) -> str:
    if not s: return ""
    k = "".join(s.lower().split())
    if k == "bangalore": k = "bengaluru"
    return k

def make_booking_id(room_type: str, city: str):
    type_code = TYPE_CODE.get((room_type or "").lower(), (room_type or "X")[:2].upper())
    ckey = norm_city_key(city or "")
    city_code = CITY_CODE.get(ckey, (ckey[:3].upper() if ckey else "XXX"))
    key = f"{type_code}_{city_code}"
    
    with app.app_context(): # Ensure we are in app context for DB operations
        seq = Sequence.query.filter_by(key=key).first()
        if not seq:
            seq = Sequence(key=key, value=1)
            db.session.add(seq)
            n = 1
        else:
            seq.value += 1
            n = seq.value
        db.session.commit()
        
    return f"{type_code}_{city_code}_{type_code}_{str(n).zfill(3)}"

def send_booking_confirmation_email(booking, room):
    """Send booking confirmation email to guest"""
    if not app.config["MAIL_USERNAME"] or not app.config["MAIL_PASSWORD"]:
        print("Email not configured. Set MAIL_USERNAME and MAIL_PASSWORD in .env file.")
        return
    
    try:
        subject = f"Booking Confirmation - {booking.booking_id}"
        
        html_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #4F46E5;">Booking Confirmed! 🎉</h2>
                
                <p>Dear {booking.guest_name},</p>
                
                <p>Thank you for choosing <strong>SMART STAY</strong>! Your booking has been confirmed.</p>
                
                <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <h3 style="margin-top: 0; color: #4F46E5;">Booking Details</h3>
                    <p><strong>Booking ID:</strong> {booking.booking_id}</p>
                    <p><strong>Hotel:</strong> {booking.hotel}</p>
                    <p><strong>Room Type:</strong> {booking.room_type.capitalize()}</p>
                    <p><strong>Check-in:</strong> {booking.start_date}</p>
                    <p><strong>Check-out:</strong> {booking.end_date}</p>
                    <p><strong>Nights:</strong> {booking.nights}</p>
                    <p><strong>Guests:</strong> {booking.guests}</p>
                    <p><strong>Total Amount:</strong> ₹{booking.total:,}</p>
                </div>
                
                <p>We look forward to hosting you!</p>
                
                <p>Best regards,<br>
                <strong>SMART STAY Team</strong></p>
                
                <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
                <p style="font-size: 12px; color: #666;">
                    This is an automated confirmation email. Please do not reply to this email.
                </p>
            </div>
        </body>
        </html>
        """
        
        text_body = f"""
Booking Confirmed!

Dear {booking.guest_name},

Thank you for choosing SMART STAY! Your booking has been confirmed.

Booking Details:
- Booking ID: {booking.booking_id}
- Hotel: {booking.hotel}
- Room Type: {booking.room_type.capitalize()}
- Check-in: {booking.start_date}
- Check-out: {booking.end_date}
- Nights: {booking.nights}
- Guests: {booking.guests}
- Total Amount: ₹{booking.total:,}

We look forward to hosting you!

Best regards,
SMART STAY Team
        """
        
        msg = Message(
            subject=subject,
            recipients=[booking.guest_email],
            html=html_body,
            body=text_body
        )
        
        mail.send(msg)
        print(f"Confirmation email sent to {booking.guest_email}")
    except Exception as e:
        print(f"Error sending email: {e}")
        raise

# ---------------------------
# Models
# ---------------------------
class Sequence(db.Model):
    __tablename__ = "sequences"
    id = db.Column(db.Integer, primary_key=True)
    key = db.Column(db.String(64), unique=True, nullable=False)
    value = db.Column(db.Integer, nullable=False, default=0)

class Room(db.Model):
    __tablename__ = "rooms"
    id = db.Column(db.Integer, primary_key=True)
    external_id = db.Column(db.String(64), unique=True, nullable=False)  # e.g. r_Mumbai_001
    title = db.Column(db.String(200), nullable=False)
    city = db.Column(db.String(120), nullable=False)
    type = db.Column(db.String(30), nullable=False)
    price = db.Column(db.Integer, nullable=False)
    amenities = db.Column(db.Text, nullable=True)  # JSON list
    image = db.Column(db.String(500), nullable=True)
    available = db.Column(db.Boolean, default=True)

    def to_dict(self):
        return {
            "id": self.external_id,
            "title": self.title,
            "city": self.city,
            "type": self.type,
            "price": self.price,
            "amenities": json.loads(self.amenities or "[]"),
            "image": self.image,
            "available": self.available,
        }

class Booking(db.Model):
    __tablename__ = "bookings"
    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.String(64), unique=True, nullable=False)
    room_id = db.Column(db.String(64), nullable=False)  # external_id
    hotel = db.Column(db.String(200), nullable=False)
    room_type = db.Column(db.String(30), nullable=False)
    start_date = db.Column(db.String(20), nullable=False)
    end_date = db.Column(db.String(20), nullable=False)
    nights = db.Column(db.Integer, nullable=False)
    guests = db.Column(db.Integer, nullable=False)
    guest_name = db.Column(db.String(200), nullable=False)
    guest_email = db.Column(db.String(200), nullable=True)
    total = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(50), default="Confirmed")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.booking_id,
            "hotel": self.hotel,
            "room": self.room_type,
            "roomTitle": self.room_id,
            "start": self.start_date,
            "end": self.end_date,
            "nights": self.nights,
            "guests": self.guests,
            "guestName": self.guest_name,
            "guestEmail": self.guest_email,
            "total": self.total,
            "status": self.status,
            "createdAt": self.created_at.isoformat()
        }

# ---------------------------
# Authentication helpers
# ---------------------------
def admin_required(f):
    """Decorator to require admin authentication for endpoints"""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('admin_logged_in'):
            return jsonify({"error": "Authentication required"}), 401
        return f(*args, **kwargs)
    return decorated_function

# ---------------------------
# API endpoints
# ---------------------------
@app.route("/api/health")
def health():
    return jsonify({"status":"ok","time": datetime.utcnow().isoformat()})

@app.route("/api/auth/login", methods=["POST"])
def api_login():
    """Admin login endpoint"""
    data = request.get_json(force=True)
    if not data:
        return jsonify({"error": "JSON body required"}), 400
    
    username = data.get("username", "").strip()
    password = data.get("password", "").strip()
    
    if username == ADMIN_USERNAME and password == ADMIN_PASSWORD:
        session['admin_logged_in'] = True
        session['admin_username'] = username
        return jsonify({"message": "Login successful", "username": username}), 200
    else:
        return jsonify({"error": "Invalid username or password"}), 401

@app.route("/api/auth/logout", methods=["POST"])
def api_logout():
    """Admin logout endpoint"""
    session.pop('admin_logged_in', None)
    session.pop('admin_username', None)
    return jsonify({"message": "Logout successful"}), 200

@app.route("/api/auth/check", methods=["GET"])
def api_check_auth():
    """Check if user is authenticated"""
    if session.get('admin_logged_in'):
        return jsonify({"authenticated": True, "username": session.get('admin_username')}), 200
    else:
        return jsonify({"authenticated": False}), 200

@app.route("/api/cities")
def api_cities():
    return jsonify(list(sorted(set(CITIES_CANON.values()))))

@app.route("/api/rooms", methods=["GET"])
def api_rooms():
    city_q = request.args.get("city", "").strip()
    type_q = request.args.get("type", "").strip().lower()
    max_price = request.args.get("max_price")
    amenities_q = request.args.get("amenities", "")
    sort = request.args.get("sort", "relevance")
    page = int(request.args.get("page", 1))
    per_page = int(request.args.get("per_page", 50))

    q = Room.query

    if city_q:
        norm = norm_city_key(city_q)
        q = q.filter(db.func.lower(db.func.replace(Room.city, ' ', '')) == norm)

    if type_q:
        q = q.filter(Room.type == type_q)

    if max_price:
        try:
            mp = int(max_price)
            q = q.filter(Room.price <= mp)
        except ValueError:
            pass

    rooms = q.all()

    if amenities_q:
        req = [a.strip().lower() for a in amenities_q.split(",") if a.strip()]
        def matches(r):
            r_amen = [x.lower() for x in (json.loads(r.amenities or "[]"))]
            return all(a in r_amen for a in req)
        rooms = [r for r in rooms if matches(r)]

    if sort == "price_asc":
        rooms.sort(key=lambda r: r.price)
    elif sort == "price_desc":
        rooms.sort(key=lambda r: -r.price)

    total = len(rooms)
    start = (page - 1) * per_page
    end = start + per_page
    page_rooms = rooms[start:end]
    return jsonify({
        "count": total,
        "page": page,
        "per_page": per_page,
        "rooms": [r.to_dict() for r in page_rooms]
    })

@app.route("/api/rooms/<external_id>", methods=["GET"])
def api_room_detail(external_id):
    r = Room.query.filter_by(external_id=external_id).first_or_404()
    return jsonify(r.to_dict())

@app.route("/api/bookings", methods=["GET"])
@admin_required
def api_bookings_list():
    bookings = Booking.query.order_by(Booking.created_at.desc()).all()
    return jsonify([b.to_dict() for b in bookings])

@app.route("/api/bookings/<booking_id>", methods=["DELETE"])
@admin_required
def api_delete_booking(booking_id):
    booking = Booking.query.filter_by(booking_id=booking_id).first()
    if not booking:
        return jsonify({"error": "Booking not found"}), 404
    
    db.session.delete(booking)
    db.session.commit()
    return jsonify({"message": "Booking cancelled successfully"}), 200

@app.route("/api/bookings", methods=["POST"])
def api_create_booking():
    data = request.get_json(force=True)
    if not data:
        return jsonify({"error":"JSON body required"}), 400

    # --- THIS IS THE FIXED LINE ---
    room_id = data.get("room_id")
    # ------------------------------
    
    start = data.get("start")
    end = data.get("end")
    guests = int(data.get("guests") or 1)
    guest_name = (data.get("guestName") or data.get("guest_name") or "").strip()
    guest_email = (data.get("guestEmail") or data.get("guest_email") or "").strip()

    if not room_id or not start or not end or not guest_name or not guest_email:
        return jsonify({"error":"room_id, start, end, guestName, and guestEmail are required"}), 400
    
    # Basic email validation
    if "@" not in guest_email or "." not in guest_email.split("@")[-1]:
        return jsonify({"error":"Invalid email address"}), 400

    try:
        sd = datetime.fromisoformat(start)
        ed = datetime.fromisoformat(end)
    except Exception:
        return jsonify({"error":"dates must be ISO YYYY-MM-DD"}), 400
    if ed <= sd:
        return jsonify({"error":"end must be after start"}), 400

    nights = (ed - sd).days
    room = Room.query.filter_by(external_id=room_id).first()
    if not room:
        return jsonify({"error":"room not found"}), 404

    total = (room.price or 0) * nights
    booking_id = make_booking_id(room.type, room.city)
    hotel = f"{room.city} - {room.title}"

    b = Booking(
        booking_id = booking_id,
        room_id = room.external_id,
        hotel = hotel,
        room_type = room.type,
        start_date = start,
        end_date = end,
        nights = nights,
        guests = guests,
        guest_name = guest_name,
        guest_email = guest_email,
        total = total,
        status = "Confirmed"
    )
    db.session.add(b)
    db.session.commit()
    
    # Send confirmation email
    try:
        send_booking_confirmation_email(b, room)
    except Exception as e:
        print(f"Failed to send email: {e}")
        # Don't fail the booking if email fails, just log it
    
    return jsonify({"message":"booking created","booking": b.to_dict()}), 201

@app.route("/api/admin/load_sample", methods=["POST"])
def api_admin_load_sample():
    cities = ["Mumbai","Delhi","Bengaluru","Indore"]
    types = ["single","double","suite"]
    amen_pool = [
        ["wifi","breakfast"],
        ["wifi","parking"],
        ["wifi","pool"],
        ["wifi","breakfast","parking"],
        ["wifi"]
    ]
    created = 0
    for city in cities:
        for i in range(1,101):
            external = f"r_{city}_{str(i).zfill(3)}"
            if Room.query.filter_by(external_id=external).first():
                continue
            t = types[(i-1) % len(types)]
            base = 1500 if t=="single" else (2800 if t=="double" else 6000)
            price = base + (i * 13 % 2500)
            amenities = amen_pool[i % len(amen_pool)]
            r = Room(
                external_id = external,
                title = f"{t.capitalize()} Room {i}",
                city = city,
                type = t,
                price = price,
                amenities = json.dumps(amenities),
                image = f"https://picsum.photos/seed/{city+'-'+str(i)}/800/600",
                available = True
            )
            db.session.add(r)
            created += 1
    db.session.commit()
    return jsonify({"message":"sample rooms created (idempotent)","created":created})

# ---------------------------
# Frontend static serving
# ---------------------------
@app.route("/")
def serve_index():
    return send_from_directory("Frontend", "index.html")

@app.route("/<path:path>")
def serve_static(path):
    return send_from_directory("Frontend", path)

# ---------------------------
# Startup
# ---------------------------
def create_tables():
    with app.app_context():
        db.create_all()
        print("DB tables ensured / created.")

if __name__ == "__main__":
    try:
        create_tables()
    except Exception as e:
        print("Error during db.create_all():", repr(e))
        raise
        
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", 5000)), debug=(os.getenv("FLASK_ENV")=="development"))