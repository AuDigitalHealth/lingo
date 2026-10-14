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
 * How a date is snapped after a priority's SLA offset has been added (issue #1949).
 *
 * <p>{@code END_OF_MONTH} is what makes "the end of next month" expressible: an offset of one month
 * rounded to the end of the month. An offset of zero months rounded the same way says "the end of
 * the month the request arrived in".
 */
public enum SlaRounding {
  NONE,
  END_OF_MONTH
}
