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

import { SvgIcon, SvgIconProps } from '@mui/material';

/**
 * Release validation: a checklist of passes and failures, with the gear that ran them.
 *
 * <p>Drawn rather than imported as an image so it takes its colour from whatever it sits in - the
 * menu tints an icon by selected state and by theme, which a raster file cannot follow - and so it
 * stays sharp at any size. Strokes are `currentColor` throughout for the same reason.
 *
 * <p>Two ticks and a cross, which is what a run produces: mostly passes and the few that matter.
 */
const RvfIcon = (props: SvgIconProps) => (
  <SvgIcon viewBox="0 0 24 24" {...props}>
    {/* Window frame, with its title bar filled so the shape reads at rail size. */}
    <path
      d="M3.5 5.5h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M2.5 8.2h16"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="5" cy="6.9" r="0.7" fill="currentColor" />
    <circle cx="7.2" cy="6.9" r="0.7" fill="currentColor" />
    <circle cx="9.4" cy="6.9" r="0.7" fill="currentColor" />

    {/* Two passes. */}
    <path
      d="M4.8 11.4l1.1 1.1 2-2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10.2 11.1h6"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M4.8 14.9l1.1 1.1 2-2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10.2 14.6h4.2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />

    {/* And the one that failed. */}
    <path
      d="M4.9 18.1l2.2 2.2M7.1 18.1l-2.2 2.2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M10.2 19.2h3"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />

    {/* The gear that ran them, overlapping the frame as it does in the reference. */}
    <path
      d="M17.9 13.6l.9.2.5-.8 1 .6-.3.9.6.7.9-.2.3 1.1-.9.3-.1.9.8.5-.6 1-.9-.3-.7.6.1.9-1.1.2-.3-.9-.9-.1-.5.8-1-.6.3-.9-.6-.7-.9.1-.2-1.1.9-.3.1-.9-.8-.5.6-1 .9.3.7-.6z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <circle
      cx="18.6"
      cy="17.2"
      r="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
  </SvgIcon>
);

export default RvfIcon;
