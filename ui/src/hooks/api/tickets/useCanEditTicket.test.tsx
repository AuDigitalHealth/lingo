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

import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCanEditTicket } from './useCanEditTicket';
import { Ticket } from '../../../types/tickets/ticket.ts';

const ticketIn = (label: string | undefined) =>
  ({
    id: 1,
    state: label === undefined ? null : { label, description: '' },
  }) as Ticket;

describe('useCanEditTicket', () => {
  it('lets an open ticket be edited', () => {
    const { result } = renderHook(() => useCanEditTicket(ticketIn('To Do')));

    expect(result.current.canEdit).toBe(true);
    expect(result.current.lockDescription).toBeUndefined();
  });

  it('lets a ticket with no state be edited', () => {
    const { result } = renderHook(() => useCanEditTicket(ticketIn(undefined)));

    expect(result.current.canEdit).toBe(true);
  });

  it.each(['Closed', ' closed '])('locks a ticket in state "%s"', label => {
    const { result } = renderHook(() => useCanEditTicket(ticketIn(label)));

    expect(result.current.canEdit).toBe(false);
    expect(result.current.lockDescription).toBe(
      `Unable to edit ticket as it is "${label}"`,
    );
  });

  it('clears the lock when a closed ticket is reopened', () => {
    const { result, rerender } = renderHook(
      ({ ticket }) => useCanEditTicket(ticket),
      { initialProps: { ticket: ticketIn('Closed') } },
    );

    rerender({ ticket: ticketIn('To Do') });

    expect(result.current.canEdit).toBe(true);
    expect(result.current.lockDescription).toBeUndefined();
  });
});
