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
package au.gov.digitalhealth.lingo.configuration;

import java.util.List;
import java.util.Set;
import lombok.Builder;
import lombok.Value;

@Value
@Builder
public class UserInterfaceConfiguration {

  String appName = "lingo";

  String imsUrl;

  String apUrl;

  Set<String> apProjectKeys;

  String apDefaultBranch;

  String apSnodineDefaultBranch;

  String apLanguageHeader;

  String apApiBaseUrl;

  String fhirServerBaseUrl;

  String fhirServerExtension;

  String fhirPreferredForLanguage;

  String fhirRequestCount;

  String snodineSnowstormProxy;

  List<String> snodineExtensionModules;

  String appEnvironment;

  /**
   * Whether a validation server is set up, and so whether Release Validation is offered at all.
   *
   * <p>Either server will do - the NCTS one or SNOMED International's - because the page reads
   * whichever answers. Decided on the server: the addresses and the primary's credentials are not
   * sent to the browser, so it cannot work this out for itself.
   */
  boolean rvfConfigured;

  /**
   * The IANA zone the people using this deployment work in, from {@code snomio.timezone}.
   *
   * <p>Sent so the browser can show times and decide what "today" is in that zone rather than in
   * whatever zone the viewer's machine happens to be set to.
   */
  String timezone;
}
