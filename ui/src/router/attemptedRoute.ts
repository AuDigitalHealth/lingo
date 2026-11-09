///
/// Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
///
/// Licensed under the Apache License, Version 2.0 (the "License");
/// you may not use this file except in compliance with the License.
/// You may obtain a copy of the License at
///
///   http://www.apache.org/licenses/LICENSE-2.0
///
/// Unless required by applicable law or agreed to in writing, software
/// distributed under the License is distributed on an "AS IS" BASIS,
/// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
/// See the License for the specific language governing permissions and
/// limitations under the License.
///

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
