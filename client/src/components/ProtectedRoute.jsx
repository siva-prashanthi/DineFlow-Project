import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/contexts';

export default function ProtectedRoute({ roles = ['admin'], children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="container page-section">
        <div className="card">Verifying admin session...</div>
      </div>
    );
  }

  if (!user || (roles && !roles.includes(user.role))) {
    return <Navigate to="/" replace />;
  }

  return children;
}
