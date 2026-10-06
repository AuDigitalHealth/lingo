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

import { create } from 'zustand';
import { TaskAssocation, Ticket, TicketDto } from '../types/tickets/ticket';
import { sortTicketsByPriority } from '../utils/helpers/tickets/priorityUtils';

export interface TicketStoreConfig {
  tickets: TicketDto[];
  pagedTickets: TicketDto[] | undefined;
  setPagedTickets: (tickets: TicketDto[] | undefined) => void;
  clearPagedTickets: () => void;
  addTickets: (newTickets: TicketDto[]) => void;
  getTicketById: (id: number) => TicketDto | undefined;
  getAllTicketsByTaskAssociations: (
    taskAssociations: TaskAssocation[],
  ) => Ticket[];
  deleteTicket: (ticketId: number) => void;
  mergeTicket: (updatedTicket: Ticket) => void;
  mergeTickets: (updatedTickets: Ticket[]) => void;
  addTicket: (newTicket: Ticket) => void;
}

const useTicketStore = create<TicketStoreConfig>()((set, get) => ({
  tickets: [],
  pagedTickets: [],
  setPagedTickets: (tickets: TicketDto[] | undefined) => {
    set({ pagedTickets: tickets });
  },
  addTickets: (newTickets: TicketDto[]) => {
    newTickets = newTickets !== null ? newTickets : [];
    const existingIds = new Set(get().tickets.map(ticket => ticket.id));
    const merged = [
      ...get().tickets,
      ...newTickets.filter(ticket => !existingIds.has(ticket.id)),
    ];
    const mergedAndSorted = sortTicketsByPriority(merged);
    set({ tickets: mergedAndSorted });
  },
  clearPagedTickets: () => {
    set({ pagedTickets: [] });
  },
  getTicketById: (id: number): TicketDto | undefined => {
    const extendedTicket = get().tickets.find(ticket => {
      return ticket?.id === id;
    });
    if (extendedTicket) {
      return extendedTicket;
    }
    return get().pagedTickets?.find(ticket => {
      return ticket.id === id;
    });
  },
  getAllTicketsByTaskAssociations: (taskAssociations: TaskAssocation[]) => {
    const returnTickets = get().tickets.filter(ticket => {
      return taskAssociations.some((taskAssociation: TaskAssocation) => {
        return taskAssociation.ticketId === ticket.id;
      });
    });
    return returnTickets;
  },
  mergeTicket: (updatedTicket: Ticket) => {
    const tickets = get().tickets;
    // Replace the ticket if the store has it, else add it. Always a new array, so the previous
    // state is left as it was.
    const updatedTickets = tickets.some(
      ticket => ticket.id === updatedTicket.id,
    )
      ? tickets.map(ticket =>
          ticket.id === updatedTicket.id ? updatedTicket : ticket,
        )
      : [...tickets, updatedTicket];

    const updatedPagedTickets = get().pagedTickets?.map(ticket =>
      ticket.id === updatedTicket.id ? updatedTicket : ticket,
    );

    set({ tickets: updatedTickets, pagedTickets: updatedPagedTickets });
  },
  deleteTicket: (ticketId: number) => {
    // Remove the ticket from pagedTickets if it exists
    if (get().pagedTickets !== undefined) {
      const updatedPagedTickets = get().pagedTickets?.filter(ticket => {
        return ticketId !== ticket.id;
      });

      // Update the store with the modified pagedTickets
      set({ pagedTickets: updatedPagedTickets });
    }
  },
  mergeTickets: (updatedTickets: Ticket[]) => {
    updatedTickets.forEach(updatedTicket => {
      if (get().pagedTickets?.some(ticket => ticket.id === updatedTicket.id)) {
        get().mergeTicket(updatedTicket);
      }
    });

    // Sorted after the merges, from the current state rather than a copy taken before them.
    set({ tickets: sortTicketsByPriority([...get().tickets]) });
  },
  addTicket: (newTicket: Ticket) => {
    set({ tickets: get().tickets.concat(newTicket) });
  },
}));

export default useTicketStore;
