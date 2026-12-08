-- MediSlot D1 seed. Password hashes are PBKDF2 (100k, SHA-256),
-- base64(salt)$base64(hash) — same format worker.js verifies.
-- Demo logins: patient@medislot.demo / patient123 ; doctor@medislot.demo / doctor123
-- Extra patients: aarav@medislot.demo / aarav123 ; meera@medislot.demo / meera123
-- No secrets other than these demo-account password hashes are in this file.
DELETE FROM appointments;
DELETE FROM users;
DELETE FROM doctors;

INSERT INTO doctors (id, name, specialization, consultationFee, isAvailable) VALUES
  ('d1', 'Dr. Ananya Shah', 'Cardiology', 500, 1),
  ('d2', 'Dr. Rohan Mehta', 'Orthopedics', 400, 1),
  ('d3', 'Dr. Kavya Patel', 'Dermatology', 600, 0),
  ('d4', 'Dr. Priya Sharma', 'General Medicine', 800, 1);

INSERT INTO users (id, name, email, password_hash, phone, role, doctorId) VALUES ('u-patient', 'Demo Patient', 'patient@medislot.demo', 'nf+YmlngvEK+R93/UxHp9A==$rkrZFSgpeL4rAJk2+OX6XH+1iFDCf34YdSpSRPa6cuA=', '9876543210', 'patient', NULL);
INSERT INTO users (id, name, email, password_hash, phone, role, doctorId) VALUES ('u-doctor', 'Dr. Priya Sharma', 'doctor@medislot.demo', 'qPpGB57axCFplMJhu86X5w==$sgLQlHPqgf1P5Y6uwEQOupNVKN3mybWSjwuLK1MmKLA=', '9876543211', 'doctor', 'd4');
INSERT INTO users (id, name, email, password_hash, phone, role, doctorId) VALUES ('u-aarav', 'Aarav Patel', 'aarav@medislot.demo', '3tidYH3PowrIAJpsp8KmWg==$p2PitA20UBa6shXzbtKUCDuPg2xAg/QnRPa0y38EC0A=', '9876543212', 'patient', NULL);
INSERT INTO users (id, name, email, password_hash, phone, role, doctorId) VALUES ('u-meera', 'Meera Nair', 'meera@medislot.demo', 'pGjKTomo/F5dlyEAshxrKQ==$proCJ/H/oB7sV8TNHKBWcFzROQFI3YWbkYlzuT9t3I8=', '9876543213', 'patient', NULL);

INSERT INTO appointments (id, appointmentNo, patientId, doctorId, date, timeSlot, visitType, fee, status, paymentStatus, transactionId, createdAt) VALUES
  ('a-p1', 'MS2026120901', 'u-patient', 'd4', '2026-12-09', '09:00', 'video', 640, 'booked', 'unpaid', NULL, '2026-12-08T09:00:00.000Z'),
  ('a-p2', 'MS2026121001', 'u-aarav', 'd4', '2026-12-10', '10:00', 'in-person', 800, 'checked-in', 'paid', 'PAYSEED1001', '2026-12-08T09:00:00.000Z'),
  ('a-p3', 'MS2026121101', 'u-meera', 'd4', '2026-12-11', '11:00', 'video', 640, 'in-consultation', 'paid', 'PAYSEED1002', '2026-12-08T09:00:00.000Z'),
  ('a-p4', 'MS2026121201', 'u-patient', 'd4', '2026-12-12', '09:30', 'in-person', 800, 'completed', 'paid', 'PAYSEED1003', '2026-12-08T09:00:00.000Z'),
  ('a-d1', 'MS2026120902', 'u-patient', 'd1', '2026-12-09', '10:00', 'in-person', 500, 'booked', 'unpaid', NULL, '2026-12-08T09:00:00.000Z'),
  ('a-d2', 'MS2026121002', 'u-patient', 'd2', '2026-12-10', '11:00', 'in-person', 400, 'checked-in', 'paid', 'PAYSEED1004', '2026-12-08T09:00:00.000Z'),
  ('a-d3', 'MS2026121301', 'u-patient', 'd1', '2026-12-13', '12:00', 'in-person', 500, 'cancelled', 'unpaid', NULL, '2026-12-08T09:00:00.000Z');
