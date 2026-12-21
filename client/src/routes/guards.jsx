import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePathFor, useAuth } from '../hooks/useAuth.jsx';
import { Loading } from '../components/StateViews.jsx';
import { can } from '../utils/permissions.js';

/** Only logged-in users, optionally only some roles or a permission (string, or array = any of). The server enforces the same rules. */
export function RequireAuth({ roles, permission }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />;
  if (permission && !can(user, permission)) return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}

/** Login / activation pages: send logged-in users to their home page. */
export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}

export function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user)} replace />;
}
