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

import { Embedded, PagedItem } from '../pagesResponse';
import {
  BrandPackSizeCreationDetails,
  DevicePackageDetails,
  MedicationPackageDetails,
  ProductUpdate,
  ProductUpdateCreationDetails,
} from '../product.ts';
import { SearchConditionBody } from './search.ts';
import { ColorCode } from '../ColorCode.ts';

export interface TicketDtoMinimal {
  title: string;
}
export interface TicketDto extends VersionedEntity {
  id: number;
  title: string;
  ticketNumber: string;
  description: string;
  ticketType?: TicketType;
  state: State | null;
  labels: LabelType[];
  externalRequestors: TicketExternalRequestorDto[];
  assignee: string | null;
  iteration: Iteration | null;
  schedule: Schedule | null;
  priorityBucket?: PriorityBucket | null;
  dueDate?: string;
  comments?: Comment[];
  attachments?: Attachment[];
  'ticket-additional-fields'?: AdditionalFieldValue[];
}

export interface Ticket extends VersionedEntity {
  id: number;
  title: string;
  ticketNumber: string;
  description: string;
  ticketType?: TicketType;
  state: State | null;
  schedule: Schedule | null;
  labels: LabelType[];
  externalRequestors: TicketExternalRequestorDto[];
  assignee: string | null;
  iteration: Iteration | null;
  priorityBucket?: PriorityBucket | null;
  dueDate?: string;
  ticketSourceAssociations?: TicketAssociation[];
  ticketTargetAssociations?: TicketAssociation[];
  comments?: Comment[];
  attachments?: Attachment[];
  'ticket-additional-fields'?: AdditionalFieldValue[];
  taskAssociation?: TaskAssocationDto | null;
  products?: TicketProductDto[];
  bulkProductActions?: TicketBulkProductActionDto[];
  productUpdates?: ProductUpdate[];
  history?: TicketHistoryEntryDto[];
}

export interface TicketHistoryValueDto {
  entityId: number | null;
  value: string | null;
}

export interface TicketHistoryEntryDto {
  revisionNumber: number;
  timestamp: string;
  revisionType: 'INSERT' | 'UPDATE' | 'DELETE';
  fieldName: string;
  oldValue: TicketHistoryValueDto | null;
  newValue: TicketHistoryValueDto | null;
  changeDescription: string;
  username: string;
}

export interface PagedTicket extends PagedItem {
  _embedded?: EmbeddedTicketDto;
}

interface EmbeddedTicketDto extends Embedded {
  ticketBacklogDtoList?: TicketDto[];
}

export type Id = number;
export interface BaseEntity {
  id: Id;
  created: string;
  createdBy: string;
}
export interface VersionedEntity extends BaseEntity {
  version?: number;
  modified?: string;
  modifiedBy?: string;
}
export interface TicketType extends VersionedEntity {
  name: string;
  description: string;
}

export interface State extends VersionedEntity {
  label: string;
  description: string;
}

export interface Schedule extends VersionedEntity {
  name: string;
  description: string;
  grouping: number;
}

/** How a priority turns a ticket's requested date into a due date. */
export type DueDateRule = 'OFFSET' | 'RELEASE_END';

/** The unit a priority's SLA offset is counted in. */
export type SlaOffsetUnit = 'DAYS' | 'WEEKS' | 'MONTHS';

/** How the offset date is snapped once the offset has been added. */
export type SlaRounding = 'NONE' | 'END_OF_MONTH';

export interface PriorityBucket extends VersionedEntity {
  name: string;
  description: string;
  orderIndex: number;
  /**
   * Which rule derives the due date. `RELEASE_END` dues the ticket when a release ships, counted
   * `releasesAfter` releases on from the one the request landed in. It uses the offset below only
   * when the release calendar cannot answer.
   */
  dueDateRule?: DueDateRule;
  /** Under `RELEASE_END`: 0 is the release the request landed in, 1 the one after it. */
  releasesAfter?: number;
  /**
   * SLA offset counted in `slaOffsetUnit`. The backend derives a ticket's due date from its
   * requested date plus this offset when a priority is selected and the ticket has no due date
   * yet. Blank opts the priority out of due date calculation.
   */
  slaOffset?: number;
  slaOffsetUnit?: SlaOffsetUnit;
  slaRounding?: SlaRounding;
}

export interface TicketAssociation extends VersionedEntity {
  associationSource: TinyTicket;
  associationTarget: TinyTicket;
}

export interface TicketAssociationDto {
  associationSource?: number;
  associationTarget?: number;
  description: string;
}

export interface TinyTicket {
  id: number;
  title: string;
  ticketNumber: string;
  description: string;
  assignee: string | null;
  state: State | null;
}

export interface LabelType extends VersionedEntity {
  name: string;
  description: string;
  displayColor?: ColorCode;
}

export interface ExternalRequestor extends VersionedEntity {
  name: string;
  description: string;
  displayColor?: ColorCode;
}

export interface TicketExternalRequestorDto {
  externalRequestorId: number;
  name: string;
  description?: string;
  displayColor?: ColorCode;
  dateRequested?: string;
}

export interface UpdateExternalRequestorDateRequest {
  dateRequested: string;
}

export interface BulkAddExternalRequestorRequest {
  additionalFieldTypeName?: string;
  fieldValues: string[];
  externalRequestors: string[];
  /** Date the batch was requested, as YYYY-MM-DD. Omitted means today. */
  dateRequested?: string;
  /** Name of the priority bucket to apply across the batch. */
  priorityBucketName?: string;
  /**
   * Due date to apply across the batch, as YYYY-MM-DD. Pre-filled on the bulk screen from the
   * request date plus the priority's slaDays, and editable. Omitted lets the backend derive it.
   */
  dueDate?: string;
  /** A single comment added to every ticket in the batch. */
  comment?: string;
}

export interface BulkAddExternalRequestorResponse {
  updatedTickets: Ticket[];
  createdTickets: Ticket[];
  skippedAdditionalFieldValues: string[];
}

/** The editable fields of a priority, as sent by the priority settings page. */
export interface PriorityBucketDto {
  name: string;
  description: string;
  dueDateRule?: DueDateRule;
  releasesAfter?: number;
  /** Blank opts the priority out of due date calculation. */
  slaOffset?: number | null;
  slaOffsetUnit?: SlaOffsetUnit;
  slaRounding?: SlaRounding;
  orderIndex?: number;
  id?: number;
}

export interface LabelTypeDto {
  name: string;
  description: string;
  displayColor?: ColorCode;
  id?: number;
}
export interface ExternalRequestorDto {
  name: string;
  description: string;
  displayColor?: ColorCode;
  id?: number;
}
export interface ExternalRequestorBasic {
  id?: string;
  externalRequestorId?: string;
  externalRequestorName?: string;
}

export interface LabelBasic {
  id?: string;
  labelTypeId?: string;
  labelTypeName?: string;
}

export interface Iteration extends VersionedEntity {
  name: string;
  startDate: string;
  endDate?: string;
  active: boolean;
  completed: boolean;
}

export interface IterationDto {
  name: string;
  startDate: string;
  endDate?: string | null;
  active?: boolean;
  completed?: boolean;
  id?: number;
}
export interface AdditionalFieldValueDto extends VersionedEntity {
  type: string;
  value: string;
}

export interface AdditionalFieldValue extends VersionedEntity {
  additionalFieldType: AdditionalFieldType;
  valueOf: string;
}

export interface AdditionalFieldValueUnversioned {
  additionalFieldType: AdditionalFieldType;
  valueOf: string;
}

export interface AdditionalFieldTypeOfListType {
  typeId: number;
  typeName: string;
  values: AdditionalFieldValue[];
}

export interface AdditionalFieldType extends VersionedEntity {
  /** Identifier — letters only, unique. Used for lookups, DOM ids and export preset config. */
  name: string;
  /** User-facing label. Free text — render this, not `name`. */
  displayName: string;
  description: string;
  type: AdditionalFieldTypeEnum;
  display: boolean;
}

export enum AdditionalFieldTypeEnum {
  DATE = 'DATE',
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  LIST = 'LIST',
}

export interface Comment extends VersionedEntity {
  jiraCreated: string;
  text: string;
  /**
   * The ticket this comment was merged from, or absent if it was created on this ticket. Set only
   * by a merge - the comment endpoints build from `text` alone, so it cannot be edited away.
   */
  mergedFromTicketNumber?: string;
}

export interface Attachment extends VersionedEntity {
  jiraCreated: string;
  description: string;
  filename: string;
  location: string;
  thumbnailLocation: string;
  length: number;
  sha256: string;
}

export interface TaskAssocation extends VersionedEntity {
  ticketId: number;
  ticketNumber: string;
  taskId: string;
  id: number;
}

export interface TaskAssocationDto {
  ticketId: number;
  taskId: string;
  id?: number;
}

export enum ProductAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
}

export interface TicketProductDto {
  id?: number;
  ticketId: number;
  version: number | null;
  created?: string;
  modified?: string;
  createdBy?: string;
  modifiedBy?: string;
  name: string;
  conceptId: string | null;
  packageDetails: MedicationPackageDetails | DevicePackageDetails;
  originalPackageDetails:
    | MedicationPackageDetails
    | DevicePackageDetails
    | null;
  originalConceptId: string | null;
  action: ProductAction;
}
export interface TicketProductAuditDto extends TicketProductDto {
  revisionType: string;
  revisionDate: string;
  revisionNumber: number;
}

export interface TicketAuthoringHistoryDto {
  creates: string[];
  updates: string[];
}

export interface TicketBulkProductActionDto {
  id?: number;
  ticketId: number;
  name: string;
  conceptIds: string[];
  details: BrandPackSizeCreationDetails | ProductUpdateCreationDetails;
  created: string;
  createdBy: string;
}

export interface AutocompleteGroupOption {
  name: string;
  group: AutocompleteGroupOptionType;
}
export enum AutocompleteGroupOptionType {
  New = 'New',
  Existing = 'Existing',
}

export interface TicketFilter extends BaseEntity {
  name: string;
  filter: SearchConditionBody;
}

export interface TicketFilterDto {
  name: string;
  filter: SearchConditionBody;
}

export interface ExportPresetConfig {
  columns: string[];
  additionalFieldColumns?: string[];
  externalRequestorColumns?: string[];
  erDateRequested?: boolean;
  erDateAdded?: boolean;
  erWithDateRequested?: boolean;
  // Explicit, user-defined order of the exported CSV columns (backend column keys).
  columnOrder?: string[];
}

export interface ExportPreset extends BaseEntity {
  name: string;
  config: ExportPresetConfig;
}

export interface ExportPresetDto {
  name: string;
  config: ExportPresetConfig;
}

export interface ExternalProcess {
  id: number;
  processName: string;
  enabled: boolean;
}

export interface ExternalProcessDto {
  processName: string;
  enabled: boolean;
}

export interface UiSearchConfiguration extends VersionedEntity {
  username: string;
  name: string;
  filter: TicketFilter;
  grouping: number;
}

export interface UiSearchConfigurationDto {
  username?: string;
  name: string;
  filter: TicketFilter;
  grouping: number;
}

export interface SynonymConfiguration {
  id?: number;
  searchString: string;
  replacementString: string;
  created?: string;
  modified?: string;
  createdBy?: string;
  modifiedBy?: string;
}

export interface SynonymConfigurationDto {
  searchString: string;
  replacementString: string;
}

export type TicketMergeFieldSource = 'RETAINED' | 'DISCARDED';

export type TicketMergeBlockerType =
  | 'PRODUCTS'
  | 'BULK_PRODUCT_ACTIONS'
  | 'TASK_ASSOCIATION'
  | 'RETAINED_TICKET_CLOSED'
  | 'DUPLICATE_ADDITIONAL_FIELD_TYPE';

export interface TicketMergeBlocker {
  type: TicketMergeBlockerType;
  detail: string;
  items: string[];
}

export interface TicketMergeAdditionalFieldChoice {
  /** AdditionalFieldType id - the axis a conflict exists on, not the value id. */
  additionalFieldTypeId: number;
  keep: TicketMergeFieldSource;
}

export interface TicketMergeAdditionalFieldConflict {
  additionalFieldTypeId: number;
  additionalFieldTypeName: string;
  additionalFieldTypeDisplayName: string;
  retainedValueOf: string;
  discardedValueOf: string;
}

export interface TicketMergeAssociation {
  associationId: number;
  otherTicketNumber: string;
  otherTicketTitle?: string;
  discardedIsSource: boolean;
}

/** Body of POST /api/tickets/merge. */
export interface TicketMergeRequest {
  retainedTicketId: number;
  discardedTicketId: number;
  transferAttachments: boolean;
  /** Only sent for field types where both tickets hold a differing value. */
  additionalFieldChoices: TicketMergeAdditionalFieldChoice[];
}

/** Body of POST /api/tickets/{id}/clone. The ticket's own fields are always copied. */
export interface TicketCloneRequest {
  copyAttachments: boolean;
  copyComments: boolean;
  // Only sent when "Cloned - " plus the original title is too long and the author shortened it.
  title?: string;
}

/** Response of GET /api/tickets/merge/preview. */
export interface TicketMergePreview {
  retainedTicket: TicketDto;
  discardedTicket: TicketDto;
  mergeable: boolean;
  blockers: TicketMergeBlocker[];
  additionalFieldConflicts: TicketMergeAdditionalFieldConflict[];
  commentsToTransfer: number;
  descriptionToComment?: string;
  attachmentsToTransfer: number;
  attachmentsToDiscard: number;
  externalRequestorsToAdd: TicketExternalRequestorDto[];
  externalRequestorDatesToAdvance: TicketExternalRequestorDto[];
  labelsToAdd: LabelType[];
  additionalFieldValuesToAdd: AdditionalFieldValue[];
  jsonFieldNamesToCopy: string[];
  jsonFieldNamesDropped: string[];
  associationsToRepoint: TicketMergeAssociation[];
  associationsToDrop: TicketMergeAssociation[];
}
