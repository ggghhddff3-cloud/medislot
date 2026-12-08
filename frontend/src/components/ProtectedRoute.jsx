import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Redirects users without a token to / (Login).
// Optional `role` prop: also redirects when the role does not match.
export default function ProtectedRoute({ children, role }) {
  const { token, role: userRole } = useAuth();

  if (!token) {
    return <Navigate to="/" replace />;
  }
  if (role && userRole !== role) {
    return <Navigate to="/my-appointments" replace />;
  }
  return children;
}
