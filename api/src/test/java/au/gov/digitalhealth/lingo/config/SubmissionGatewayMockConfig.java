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
package au.gov.digitalhealth.lingo.config;

import static com.github.tomakehurst.wiremock.client.WireMock.stubFor;

import com.github.tomakehurst.wiremock.client.WireMock;

/**
 * Stubs the submission gateway on whichever WireMock server the test has configured, so a ticket
 * created by ARTG ID can be composed without the real gateway.
 */
public class SubmissionGatewayMockConfig {

  public static final String TOKEN_PATH = "/oauth2/token";

  private static final String COMPOSED_CONTENT_URL = "/api/lookup/artg/%s/composed";

  /** Stubs the OAuth2 client-credentials token the gateway client fetches before each lookup. */
  public static void stubToken() {
    stubFor(
        WireMock.post(WireMock.urlPathEqualTo(TOKEN_PATH))
            .willReturn(
                WireMock.aResponse()
                    .withHeader("Content-Type", "application/json")
                    .withStatus(200)
                    .withBody("{\"access_token\":\"test-token\",\"expires_in\":3600}")));
  }

  /** Stubs the composed ticket content for an ARTG ID with just the name the gateway requires. */
  public static void stubComposedContent(Long artgId) {
    stubFor(
        WireMock.get(WireMock.urlPathEqualTo(String.format(COMPOSED_CONTENT_URL, artgId)))
            .willReturn(
                WireMock.aResponse()
                    .withHeader("Content-Type", "application/json")
                    .withStatus(200)
                    .withBody(
                        String.format(
                            "{\"name\":\"ARTG %1$s\",\"description\":\"Composed for ARTG %1$s\"}",
                            artgId))));
  }
}
