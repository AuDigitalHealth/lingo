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
package au.gov.digitalhealth.lingo.util;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class TaskStatusDeserializationTest {

  private final ObjectMapper objectMapper =
      new ObjectMapper().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

  @ParameterizedTest
  @EnumSource(Task.Status.class)
  void knownStatusesRoundTrip(Task.Status status) throws Exception {
    String json = objectMapper.writeValueAsString(status);

    assertThat(json).isEqualTo("\"" + status.getValue() + "\"");
    assertThat(objectMapper.readValue(json, Task.Status.class)).isEqualTo(status);
  }

  @Test
  void unrecognisedStatusDoesNotFailTheTaskList() throws Exception {
    String json =
        """
        [
          {"key": "TASK-1", "status": "In Progress"},
          {"key": "TASK-2", "status": "Some Status Added Later"}
        ]
        """;

    List<Task> tasks = objectMapper.readValue(json, new TypeReference<>() {});

    assertThat(tasks)
        .extracting(Task::getStatus)
        .containsExactly(Task.Status.IN_PROGRESS, Task.Status.UNKNOWN);
  }
}
