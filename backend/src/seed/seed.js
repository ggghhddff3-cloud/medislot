require('dotenv').config();
const connectDB = require('../config/db');
const Doctor = require('../models/Doctor');

const DOCTORS = [
  { name: 'Dr. Ananya Shah', specialization: 'Cardiology', consultationFee: 500, isAvailable: true },
  { name: 'Dr. Rohan Mehta', specialization: 'Orthopedics', consultationFee: 400, isAvailable: true },
  { name: 'Dr. Kavya Patel', specialization: 'Dermatology', consultationFee: 600, isAvailable: false },
];

async function seed() {
  await connectDB();
  await Doctor.deleteMany({});
  const created = await Doctor.insertMany(DOCTORS);
  console.log(`[SEED] Inserted ${created.length} doctors:`);
  created.forEach((d) =>
    console.log(`  - ${d.name} (${d.specialization}) ₹${d.consultationFee} available=${d.isAvailable} id=${d._id}`)
  );
  process.exit(0);
}

seed().catch((err) => {
  console.error('[SEED] Failed:', err.message);
  process.exit(1);
});
