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
package au.gov.digitalhealth.lingo.exception;

import org.springframework.http.HttpStatus;

/**
 * Raised when a request to reorder the priority buckets does not name every priority exactly once.
 * Accepting a partial or duplicated list would let a stale client silently drop priorities out of
 * the ordering.
 */
public class InvalidPriorityOrderProblem extends LingoProblem {

  public InvalidPriorityOrderProblem(String message) {
    super("invalid-priority-order", "Invalid Priority Order", HttpStatus.BAD_REQUEST, message);
  }
}
