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

/**
 * A ticket created by an internal ("robot") account, such as the Sergio automation, has a
 * description that account wrote. Nobody else may edit it, so a person cannot overwrite generated
 * text; the account that created the ticket still can, so it can keep its own text up to date.
 */
export function isDescriptionLockedForUser(
  createdBy: string | undefined | null,
  internalUsers: string[] | undefined,
  login: string | undefined | null,
): boolean {
  if (!createdBy || !internalUsers?.includes(createdBy)) {
    return false;
  }
  return createdBy !== login;
}
