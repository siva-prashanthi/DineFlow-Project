import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/contexts';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="container page-section">
        <div className="card">Verifying session...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container page-section">
        <div className="alert alert-danger">
          Access denied. Your account ({user.role}) does not have permission for this dashboard.
        </div>
      </div>
    );
  }

  return children;
}
