import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

interface PrivateRouteProps {
  children: React.ReactNode;
}

export function PrivateRoute({ children }: Readonly<PrivateRouteProps>) {
  const auth = useAuth();

  if (auth?.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-600">Loading...</div>
      </div>
    );
  }

  if (!auth?.user) {
    return <Navigate to="/login" />;
  }

  return <>{children}</>;
}
