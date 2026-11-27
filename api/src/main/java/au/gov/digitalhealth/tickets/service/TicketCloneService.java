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
package au.gov.digitalhealth.tickets.service;

import au.gov.digitalhealth.lingo.exception.ErrorMessages;
import au.gov.digitalhealth.lingo.exception.LingoProblem;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.tickets.JsonFieldDto;
import au.gov.digitalhealth.tickets.TicketCloneRequest;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.models.AdditionalFieldType;
import au.gov.digitalhealth.tickets.models.AdditionalFieldValue;
import au.gov.digitalhealth.tickets.models.Attachment;
import au.gov.digitalhealth.tickets.models.Comment;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketAssociation;
import au.gov.digitalhealth.tickets.models.mappers.TicketMapper;
import au.gov.digitalhealth.tickets.repository.AdditionalFieldValueRepository;
import au.gov.digitalhealth.tickets.repository.AttachmentRepository;
import au.gov.digitalhealth.tickets.repository.CommentRepository;
import au.gov.digitalhealth.tickets.repository.TicketAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates a copy of a ticket (issue #2083).
 *
 * <p>The ticket's own fields go through the ordinary create path, {@link
 * TicketServiceImpl#createTicketFromDto}, so lookups by name and the due-date rule behave exactly
 * as they do for a ticket created by hand. Only the parts that path cannot express are handled
 * here:
 *
 * <ul>
 *   <li>JSON field DTOs carry the source's ids, which are cleared first. Left in place, the create
 *       path would edit the source's rows instead of adding the clone's own.
 *   <li>Additional field values are copied as entities rather than through the create path, which
 *       would re-parse stored DATE values as user input. See {@link #copyAdditionalFields}.
 *   <li>Comments and attachments are not on {@link TicketDto}. They are copied as new rows, and
 *       saved explicitly because {@code Ticket} cascades neither on persist.
 *   <li>Attachments are content-addressed by sha256, so a copy is a new row pointing at the same
 *       stored file. Nothing is copied on disk, and the reference-counted delete in {@code
 *       AttachmentService#deleteAttachmentFiles} keeps the file while any row still points at it.
 * </ul>
 *
 * <p>Products, bulk product actions and the task association are authoring work tied to the source
 * ticket and are never copied. The source's own ticket associations are not copied either; instead
 * the clone is associated with the source.
 */
@Service
public class TicketCloneService {

  static final String CLONED_TITLE_PREFIX = "Cloned - ";

  /** {@code ticket.title} is {@code varchar(255)} (V1_1__initial.sql). */
  static final int TITLE_MAX_LENGTH = 255;

  private final TicketRepository ticketRepository;
  private final CommentRepository commentRepository;
  private final AttachmentRepository attachmentRepository;
  private final AdditionalFieldValueRepository additionalFieldValueRepository;
  private final TicketAssociationRepository ticketAssociationRepository;
  private final TicketServiceImpl ticketService;
  private final TicketMapper ticketMapper;

  public TicketCloneService(
      TicketRepository ticketRepository,
      CommentRepository commentRepository,
      AttachmentRepository attachmentRepository,
      AdditionalFieldValueRepository additionalFieldValueRepository,
      TicketAssociationRepository ticketAssociationRepository,
      TicketServiceImpl ticketService,
      TicketMapper ticketMapper) {
    this.ticketRepository = ticketRepository;
    this.commentRepository = commentRepository;
    this.attachmentRepository = attachmentRepository;
    this.additionalFieldValueRepository = additionalFieldValueRepository;
    this.ticketAssociationRepository = ticketAssociationRepository;
    this.ticketService = ticketService;
    this.ticketMapper = ticketMapper;
  }

  /**
   * Clones a ticket and links the clone to it.
   *
   * @return the new ticket, including any comments and attachments copied onto it
   */
  @Transactional
  public TicketDtoExtended cloneTicket(Long sourceTicketId, TicketCloneRequest request) {
    TicketCloneRequest options = request == null ? TicketCloneRequest.defaults() : request;

    Ticket source =
        ticketRepository
            .findById(sourceTicketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format(ErrorMessages.TICKET_ID_NOT_FOUND, sourceTicketId)));

    String title = options.title() != null ? options.title() : cloneTitle(source.getTitle());
    if (title.length() > TITLE_MAX_LENGTH) {
      throw new LingoProblem(
          "ticket-clone-title-too-long",
          "Title Too Long",
          HttpStatus.BAD_REQUEST,
          String.format(
              "The clone's title would be %d characters long, and a title can be at most %d."
                  + " Shorten the title and try again.",
              title.length(), TITLE_MAX_LENGTH));
    }

    Ticket clone = ticketService.createTicketFromDto(toCloneDto(source, title));
    // The create path calculates a due date from the priority when there is none. A clone keeps
    // the source's, including having none.
    clone.setDueDate(source.getDueDate());
    copyAdditionalFields(source, clone);

    if (options.copyComments()) {
      copyComments(source, clone);
    }
    if (options.copyAttachments()) {
      copyAttachments(source, clone);
    }

    TicketAssociation association =
        ticketAssociationRepository.save(
            TicketAssociation.builder().associationSource(clone).associationTarget(source).build());
    if (clone.getTicketSourceAssociations() != null) {
      clone.getTicketSourceAssociations().add(association);
    }

    return ticketMapper.toExtendedDto(clone);
  }

  static String cloneTitle(String title) {
    return CLONED_TITLE_PREFIX + Objects.toString(title, "");
  }

  private TicketDto toCloneDto(Ticket source, String title) {
    TicketDto dto = ticketMapper.toDto(source);

    dto.setId(null);
    dto.setVersion(null);
    dto.setCreated(null);
    dto.setCreatedBy(null);
    dto.setModified(null);
    dto.setModifiedBy(null);
    dto.setTicketNumber(null);
    dto.setTitle(title);
    dto.setTaskAssociation(null);

    if (dto.getJsonFields() != null) {
      Set<JsonFieldDto> jsonFields = new LinkedHashSet<>();
      dto.getJsonFields()
          .forEach(
              field ->
                  jsonFields.add(
                      JsonFieldDto.builder()
                          .name(field.getName())
                          .value(field.getValue())
                          .build()));
      dto.setJsonFields(jsonFields);
    }

    // Copied by copyAdditionalFields instead; see there.
    dto.setAdditionalFieldValues(new LinkedHashSet<>());

    return dto;
  }

  /**
   * Gives the clone the source's additional field values without passing them back through the
   * create path. That path parses DATE values as user input, so a stored value in a format it does
   * not accept (legacy imports hold several) would fail the whole clone. Copying the entity keeps
   * the value exactly as stored.
   *
   * <p>Shared-value and LIST types point many tickets at one row, so the clone links the same row.
   * Every other type gets its own row, so editing the clone's value leaves the source's alone.
   */
  private void copyAdditionalFields(Ticket source, Ticket clone) {
    for (AdditionalFieldValue original : source.getAdditionalFieldValues()) {
      AdditionalFieldType type = original.getAdditionalFieldType();
      if (type.isSharedValue() || AdditionalFieldType.Type.LIST.equals(type.getType())) {
        clone.getAdditionalFieldValues().add(original);
      } else {
        clone
            .getAdditionalFieldValues()
            .add(
                additionalFieldValueRepository.save(
                    AdditionalFieldValue.builder()
                        .additionalFieldType(type)
                        .valueOf(original.getValueOf())
                        .build()));
      }
    }
  }

  /**
   * Copies comments with their original author and timestamps. They are saved oldest first, so the
   * copies' ids follow the source's order, then listed newest first in the response, matching
   * {@code Ticket.comments}' {@code @OrderBy("created DESC")} on every later read.
   */
  private void copyComments(Ticket source, Ticket clone) {
    Comparator<Comment> oldestFirst =
        Comparator.comparing(Comment::getCreated, Comparator.nullsFirst(Comparator.naturalOrder()))
            .thenComparing(Comment::getId, Comparator.nullsFirst(Comparator.naturalOrder()));
    List<Comment> comments = new ArrayList<>(commentRepository.findByTicket_Id(source.getId()));
    comments.sort(oldestFirst);

    if (clone.getComments() == null) {
      clone.setComments(new ArrayList<>());
    }
    for (Comment original : comments) {
      Comment copy = Comment.copyOf(original);
      copy.setTicket(clone);
      clone.getComments().add(commentRepository.save(copy));
    }
    clone.getComments().sort(oldestFirst.reversed());
  }

  /** Copies attachments as new rows on the same stored files; see {@link Attachment#copyOf}. */
  private void copyAttachments(Ticket source, Ticket clone) {
    if (clone.getAttachments() == null) {
      clone.setAttachments(new ArrayList<>());
    }
    for (Attachment original : source.getAttachments()) {
      Attachment copy = Attachment.copyOf(original);
      copy.setTicket(clone);
      clone.getAttachments().add(attachmentRepository.save(copy));
    }
  }
}
