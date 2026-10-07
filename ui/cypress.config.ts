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

import { defineConfig } from 'cypress';
import dotenv from 'dotenv';

dotenv.config();

const username = `${process.env.IMS_USERNAME || ''}`;
const password = `${process.env.IMS_PASSWORD || ''}`;
const imsUrl = `${process.env.VITE_IMS_URL || ''}`;
const frontendUrl = `${process.env.VITE_SNOMIO_UI_TEST_URL || 'https://localhost:5173/'}`;
const apUrl = `${process.env.VITE_AP_URL || ''}`;
const snowStormUrl = `${process.env.VITE_SNOWSTORM_URL || ''}`;
const apProjectKey = `${process.env.IHTSDO_PROJECT_KEY || 'AUAMT'}`;
const apDefaultBranch = 'MAIN/SNOMEDCT-AU/AUAMT';
// ProductCreation takes upwards of 30 minutes, so it is left out of a default run. Set
// CYPRESS_RUN_PRODUCT_CREATION=true to include it.
const runProductCreation = process.env.CYPRESS_RUN_PRODUCT_CREATION === 'true';
// The regression specs (cypress/e2e/regression) author real products on a throwaway task and
// take a long time, so they too are left out of a default run. `npm run cypress:regression`
// runs them on their own.
const runRegression = process.env.CYPRESS_RUN_REGRESSION === 'true';

export default defineConfig({
  projectId: 'jvymjj',
  env: {
    frontend_url: frontendUrl,
    backend_url: '',
    ims_url: imsUrl,
    ims_username: username,
    ims_password: password,
    apUrl: apUrl,
    apProjectKey: apProjectKey,
    apDefaultBranch: apDefaultBranch,
    snowStormUrl: snowStormUrl,
  },
  viewportHeight: 1080,
  viewportWidth: 1920,
  e2e: {
    setupNodeEvents(on, _config) {
      on('task', {
        table(message) {
          console.table(message);
          return null;
        },
        log(message) {
          console.log(message);
          return null;
        },
      });
    },
    baseUrl: frontendUrl,
    excludeSpecPattern: [
      ...(runProductCreation ? [] : ['**/ProductCreation.cy.ts']),
      ...(runRegression ? [] : ['**/regression/**']),
    ],
    experimentalStudio: false,
    experimentalMemoryManagement: true,
    numTestsKeptInMemory: 4,
    screenshotOnRunFailure: true,
    video: true,
    // The product-authoring flows depend on many sequential debounced
    // autocomplete searches against the shared dev terminology server, whose
    // index occasionally lags (a 200 returns but the MUI listbox renders no
    // option). Each such step is individually reliable, so retry failed tests
    // in CI rather than let a transient empty-listbox fail the run.
    retries: {
      runMode: 2,
      openMode: 0,
    },
  },
});
