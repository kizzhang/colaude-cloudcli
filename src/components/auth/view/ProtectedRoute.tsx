import type { ReactNode } from 'react';

type ProtectedRouteProps = {
  children: ReactNode;
};

// Local single-user mode: registration / login UI is disabled.
// The backend resolves the request user from the first row in the user table.
export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  return <>{children}</>;
}
