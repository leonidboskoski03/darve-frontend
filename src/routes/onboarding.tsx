import { Navigate, useLocation } from 'react-router-dom';

export function Component() {
  const { search } = useLocation();
  return <Navigate replace to={{ pathname: '/wizard', search }} />;
}
