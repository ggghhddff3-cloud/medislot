import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import NavBar from './components/NavBar';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import BookAppointmentPage from './pages/BookAppointmentPage';
import MyAppointmentsPage from './pages/MyAppointmentsPage';
import { AppointmentCardSkeleton, Skeleton } from './components/Skeleton';

// Lazy-loaded route: DoctorPanel is split into its own bundle chunk,
// downloaded only when /doctor is opened.
const DoctorPanel = lazy(() => import('./pages/DoctorPanel'));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NavBar />
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route
            path="/book"
            element={
              <ProtectedRoute>
                <BookAppointmentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-appointments"
            element={
              <ProtectedRoute>
                <MyAppointmentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/doctor"
            element={
              <ProtectedRoute role="doctor">
                <Suspense
                  fallback={
                    <main className="page" aria-label="Loading doctor tools">
                      <Skeleton width="35%" height={28} />
                      <Skeleton width="60%" height={14} style={{ marginTop: 10 }} />
                      <div className="cards" style={{ marginTop: 24 }}>
                        {[0, 1, 2].map((n) => <AppointmentCardSkeleton key={n} />)}
                      </div>
                    </main>
                  }
                >
                  <DoctorPanel />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<p className="page">Page not found.</p>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
