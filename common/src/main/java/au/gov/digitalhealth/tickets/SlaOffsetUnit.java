/*
 * Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package au.gov.digitalhealth.tickets;

/**
 * The unit a priority's SLA offset is counted in (issue #1949).
 *
 * <p>Days alone cannot express an SLA agreed in whole calendar months. A one-month SLA on a request
 * that arrived on 16 July is due 31 July; thirty days makes it 15 August. Holding the unit beside
 * the number lets a priority say which it means.
 */
public enum SlaOffsetUnit {
  DAYS,
  WEEKS,
  MONTHS
}
