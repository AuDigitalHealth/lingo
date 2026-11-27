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

import jakarta.annotation.Nullable;
import java.io.Serializable;

/**
 * Options for cloning a ticket. The ticket's own fields are always copied; the flags choose whether
 * its attachments and comments come too. A missing flag means "don't copy".
 *
 * @param title the clone's title, or null for {@code "Cloned - "} plus the original's. The UI only
 *     sends one when that default would be longer than a title can be, and the author has
 *     shortened it. Blank counts as not sent.
 */
public record TicketCloneRequest(
    boolean copyAttachments, boolean copyComments, @Nullable String title)
    implements Serializable {

  public TicketCloneRequest {
    title = title == null || title.isBlank() ? null : title.strip();
  }

  public static TicketCloneRequest defaults() {
    return new TicketCloneRequest(false, false, null);
  }
}
