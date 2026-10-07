// The last page of the app the user was on or asked for, so the login flow
// can take them (back) there. ProtectedRoute records it on every render.

const KEY = 'attemptedRoute';
export const DEFAULT_ROUTE = '/dashboard/tasks';

export function rememberAttemptedRoute(path: string) {
  sessionStorage.setItem(KEY, path);
}

/** Where to go once the user is logged in. */
export function postLoginRoute(): string {
  return sessionStorage.getItem(KEY) || DEFAULT_ROUTE;
}
