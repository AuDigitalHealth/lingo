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

/** Strips a trailing `/individual/<ticketNumber>` so drawers replace rather than nest. */
const WITH_DRAWER = /\/individual\/[^/]*$/;

/**
 * Where the Tickets column of a task list should send the author.
 *
 * `/individual/:ticketNumber` means "open this ticket in a drawer over the current page"
 * throughout the app. This used to be hard-coded to the backlog's copy of that path, so clicking
 * a ticket from a task list navigated the author away from the page they were working on
 * (#2070).
 *
 * @param pathname the page the list is rendered on
 * @param ticketNumber the ticket to open
 * @param openInPlace whether this page hosts an `/individual/:ticketNumber` route. Pages that do
 *     not - the ECL refset task lists - must keep linking to the backlog, which is the only place
 *     their tickets can be shown.
 */
export function buildTicketLink(
  pathname: string,
  ticketNumber: string,
  openInPlace: boolean,
): string {
  if (!openInPlace) {
    return `/dashboard/tickets/backlog/individual/${ticketNumber}`;
  }
  return `${pathname.replace(WITH_DRAWER, '')}/individual/${ticketNumber}`;
}
