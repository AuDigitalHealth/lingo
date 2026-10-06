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

import { beforeEach, describe, expect, it } from 'vitest';
import useTicketStore from './TicketStore';
import { Ticket } from '../types/tickets/ticket';

const ticket = (id: number, title = `Ticket ${id}`, orderIndex?: number) =>
  ({
    id,
    title,
    priorityBucket:
      orderIndex === undefined
        ? null
        : { name: String(orderIndex), description: '', orderIndex },
  }) as Ticket;

const store = () => useTicketStore.getState();

describe('useTicketStore', () => {
  beforeEach(() => {
    useTicketStore.setState({ tickets: [], pagedTickets: [] });
  });

  describe('mergeTicket', () => {
    it('replaces a ticket in both lists', () => {
      useTicketStore.setState({
        tickets: [ticket(1), ticket(2)],
        pagedTickets: [ticket(1)],
      });

      store().mergeTicket(ticket(1, 'Renamed'));

      expect(store().tickets.map(t => t.title)).toEqual([
        'Renamed',
        'Ticket 2',
      ]);
      expect(store().pagedTickets?.map(t => t.title)).toEqual(['Renamed']);
    });

    it('returns the merged ticket from getTicketById', () => {
      useTicketStore.setState({
        tickets: [ticket(1)],
        pagedTickets: [ticket(1)],
      });

      store().mergeTicket(ticket(1, 'Renamed'));

      expect(store().getTicketById(1)?.title).toBe('Renamed');
    });

    it('adds a ticket it does not have yet without changing the previous state', () => {
      const before = [ticket(1)];
      useTicketStore.setState({ tickets: before });

      store().mergeTicket(ticket(2));

      expect(store().tickets.map(t => t.id)).toEqual([1, 2]);
      expect(before.map(t => t.id)).toEqual([1]);
    });
  });

  describe('mergeTickets', () => {
    it('keeps the merged tickets', () => {
      useTicketStore.setState({
        tickets: [ticket(1), ticket(2)],
        pagedTickets: [ticket(1), ticket(2)],
      });

      store().mergeTickets([ticket(1, 'One'), ticket(2, 'Two')]);

      expect(store().tickets.map(t => t.title)).toEqual(['One', 'Two']);
      expect(store().pagedTickets?.map(t => t.title)).toEqual(['One', 'Two']);
    });
  });

  describe('addTickets', () => {
    it('ignores tickets it already has and sorts by priority', () => {
      useTicketStore.setState({ tickets: [ticket(1, 'Low', 3)] });

      store().addTickets([
        ticket(1, 'Duplicate', 3),
        ticket(2, 'High', 0),
        ticket(3, 'None'),
      ]);

      expect(store().tickets.map(t => t.title)).toEqual([
        'None',
        'High',
        'Low',
      ]);
    });
  });

  describe('getTicketById', () => {
    it('falls back to the paged tickets', () => {
      useTicketStore.setState({ tickets: [], pagedTickets: [ticket(7)] });

      expect(store().getTicketById(7)?.id).toBe(7);
      expect(store().getTicketById(8)).toBeUndefined();
    });
  });

  describe('deleteTicket', () => {
    it('removes the ticket from the paged tickets', () => {
      useTicketStore.setState({ pagedTickets: [ticket(1), ticket(2)] });

      store().deleteTicket(1);

      expect(store().pagedTickets?.map(t => t.id)).toEqual([2]);
    });
  });
});
