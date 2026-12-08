-- MediSlot D1 schema (Cloudflare D1 / SQLite).
-- Users store PBKDF2 hashes as base64(salt)$base64(hash) (see worker.js).
-- Doctors: isAvailable is INTEGER 0/1. Appointments: date is TEXT YYYY-MM-DD.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'patient',
  doctorId TEXT
);

CREATE TABLE IF NOT EXISTS doctors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  specialization TEXT NOT NULL,
  consultationFee INTEGER NOT NULL,
  isAvailable INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  appointmentNo TEXT NOT NULL UNIQUE,
  patientId TEXT NOT NULL,
  doctorId TEXT NOT NULL,
  date TEXT NOT NULL,
  timeSlot TEXT NOT NULL,
  visitType TEXT NOT NULL DEFAULT 'in-person',
  fee INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked',
  paymentStatus TEXT NOT NULL DEFAULT 'unpaid',
  transactionId TEXT,
  createdAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_slot
  ON appointments (doctorId, date, timeSlot);
CREATE INDEX IF NOT EXISTS idx_appointments_patient
  ON appointments (patientId, date);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor
  ON appointments (doctorId, date);
