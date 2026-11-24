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
 * A link to a concept in the terminology browser, on the branch Lingo authors against.
 *
 * <p>The browser splits a branch the way its own URL does rather than taking it whole: the first
 * three segments are the edition and anything after is the release, so
 * `MAIN/SNOMEDCT-AU/AUAMT` opens the AU edition on the AUAMT project.
 */
export const conceptBrowserUrl = (
  snowstormBaseUrl: string,
  branch: string,
  conceptId: string,
): string => {
  const parts = branch.split('/');
  const edition = parts.slice(0, 3).join('/');
  const release = parts[3] ?? '';
  return `${snowstormBaseUrl}/browser/?perspective=full&conceptId1=${conceptId}&edition=${edition}&release=${release}&languages=en`;
};
