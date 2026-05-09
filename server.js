// =============================================
// SISTec IoT Application 2026 - server.js
// =============================================

const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// ── File Paths ──────────────────────────────
const DATA_DIR   = path.join(__dirname, "data");
const DB_PATH    = path.join(DATA_DIR, "db.json");
const USERS_PATH = path.join(DATA_DIR, "users.json");
const LCD_PATH   = path.join(DATA_DIR, "lcd.txt");

// ── Auto Create data/ folder and files ───────
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR);
  console.log("✅ data/ folder created");
}
if (!fs.existsSync(DB_PATH)) {
  fs.writeFileSync(DB_PATH, "[]");
  console.log("✅ db.json created");
}
if (!fs.existsSync(USERS_PATH)) {
  fs.writeFileSync(USERS_PATH, "[]");
  console.log("✅ users.json created");
}
if (!fs.existsSync(LCD_PATH)) {
  fs.writeFileSync(LCD_PATH, "SISTec IoT 2026");
  console.log("✅ lcd.txt created");
}

// ── Middleware ───────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

app.use(session({
  secret: "sistec_iot_secret_2026",
  resave: false,
  saveUninitialized: false
}));

// ── Root Redirect ────────────────────────────
app.get("/", (req, res) => {
  res.redirect("/index.html");
});

// ── Timezone Helper (Asia/Kolkata +5:30) ─────
function getIndiaDateTime() {
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const ist = new Date(utc + istOffset);

  let hours = ist.getHours();
  const minutes = String(ist.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const time = `${String(hours).padStart(2, "0")}:${minutes} ${ampm}`;

  const day   = String(ist.getDate()).padStart(2, "0");
  const month = String(ist.getMonth() + 1).padStart(2, "0");
  const year  = ist.getFullYear();
  const date  = `${day}-${month}-${year}`;

  return { time, date };
}

// ── DB Helpers ───────────────────────────────
function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch {
    return [];
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function readUsers() {
  try {
    return JSON.parse(fs.readFileSync(USERS_PATH, "utf8"));
  } catch {
    return [];
  }
}

function writeUsers(data) {
  fs.writeFileSync(USERS_PATH, JSON.stringify(data, null, 2));
}

// ── Auth Middleware ──────────────────────────
function isLoggedIn(req, res, next) {
  if (req.session && req.session.user) {
    next();
  } else {
    res.status(401).json({ success: false, message: "Not logged in" });
  }
}

// ============================================
//  AUTH ROUTES
// ============================================

// Register
app.post("/api/register", async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.json({ success: false, message: "All fields are required" });
  }

  const users = readUsers();
  const exists = users.find(u => u.email === email);
  if (exists) {
    return res.json({ success: false, message: "Email already registered" });
  }

  const hashed = await bcrypt.hash(password, 10);
  const newUser = { id: Date.now(), name, email, password: hashed };
  users.push(newUser);
  writeUsers(users);

  res.json({ success: true, message: "Registered successfully!" });
});

// Login
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  const users = readUsers();
  const user = users.find(u => u.email === email);

  if (!user) {
    return res.json({ success: false, message: "User not found" });
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    return res.json({ success: false, message: "Wrong password" });
  }

  req.session.user = { id: user.id, name: user.name, email: user.email };
  res.json({ success: true, name: user.name });
});

// Logout
app.get("/api/logout", (req, res) => {
  req.session.destroy();
  res.redirect("/index.html");
});

// Get logged-in user info
app.get("/api/me", (req, res) => {
  if (req.session && req.session.user) {
    res.json({ success: true, user: req.session.user });
  } else {
    res.json({ success: false, message: "Not logged in" });
  }
});

// ============================================
//  SENSOR API (Called by ESP8266)
// ============================================

// API 1: Save Temperature & Humidity
// GET  /api/sensor?temp=25&hum=60
app.all("/api/sensor", (req, res) => {
  const temp = req.query.temp || req.body.temp;
  const hum  = req.query.hum  || req.body.hum;

  if (temp === undefined || hum === undefined) {
    return res.json({ success: false, message: "temp and hum are required" });
  }

  const { time, date } = getIndiaDateTime();

  const record = {
    id: Date.now(),
    temperature: parseFloat(temp),
    humidity: parseFloat(hum),
    time,
    date
  };

  const db = readDB();
  db.push(record);
  writeDB(db);

  res.json({ success: true, message: "Data saved", record });
});

// ============================================
//  LCD API (Called by ESP8266)
// ============================================

// API 2: Fetch LCD Text
app.get("/api/lcd", (req, res) => {
  try {
    let text = fs.readFileSync(LCD_PATH, "utf8").trim();
    text = text.substring(0, 16);
    res.json({ success: true, text });
  } catch {
    res.json({ success: true, text: "SISTec IoT 2026" });
  }
});

// ============================================
//  DASHBOARD APIs (Called by Browser)
// ============================================

// Get all sensor records
app.get("/api/records", isLoggedIn, (req, res) => {
  const db = readDB();
  res.json({ success: true, records: db });
});

// Get latest sensor record
app.get("/api/latest", isLoggedIn, (req, res) => {
  const db = readDB();
  if (db.length === 0) {
    return res.json({ success: false, message: "No data yet" });
  }
  const latest = db[db.length - 1];
  res.json({ success: true, record: latest });
});

// Delete a record
app.delete("/api/records/:id", isLoggedIn, (req, res) => {
  const id = parseInt(req.params.id);
  let db = readDB();
  db = db.filter(r => r.id !== id);
  writeDB(db);
  res.json({ success: true, message: "Deleted" });
});

// Save LCD text
app.post("/api/lcd", isLoggedIn, (req, res) => {
  let { text } = req.body;
  if (!text) return res.json({ success: false, message: "Text is required" });

  text = text.substring(0, 16);
  fs.writeFileSync(LCD_PATH, text);
  res.json({ success: true, message: "LCD text saved", text });
});

// ============================================
//  START SERVER
// ============================================
app.listen(PORT, () => {
  console.log(`✅ SISTec IoT Server running on port ${PORT}`);
  console.log(`🌐 Open: http://localhost:${PORT}`);
  console.log(`🌐 Open: http://127.0.0.1:${PORT}`);
});