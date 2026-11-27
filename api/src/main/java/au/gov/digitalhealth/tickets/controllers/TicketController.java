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
package au.gov.digitalhealth.tickets.controllers;

import static au.gov.digitalhealth.tickets.models.AdditionalFieldType.ADDITIONAL_FIELD_TYPE_NAME_PATTERN;

import au.gov.digitalhealth.lingo.exception.ErrorMessages;
import au.gov.digitalhealth.lingo.exception.LingoProblem;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.lingo.exception.TicketImportProblem;
import au.gov.digitalhealth.lingo.exception.TicketStateClosedProblem;
import au.gov.digitalhealth.lingo.service.TicketProductNameDerivationService;
import au.gov.digitalhealth.tickets.TicketBacklogDto;
import au.gov.digitalhealth.tickets.TicketCloneRequest;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketDtoOptionals;
import au.gov.digitalhealth.tickets.TicketHistoryEntryDto;
import au.gov.digitalhealth.tickets.TicketImportDto;
import au.gov.digitalhealth.tickets.TicketMergePreviewDto;
import au.gov.digitalhealth.tickets.TicketMergeRequest;
import au.gov.digitalhealth.tickets.TicketMinimalDto;
import au.gov.digitalhealth.tickets.helper.BulkAddExternalRequestorsRequest;
import au.gov.digitalhealth.tickets.helper.BulkAddExternalRequestorsResponse;
import au.gov.digitalhealth.tickets.helper.HalPageResponse;
import au.gov.digitalhealth.tickets.helper.SafeUtils;
import au.gov.digitalhealth.tickets.helper.SearchCondition;
import au.gov.digitalhealth.tickets.helper.SearchConditionBody;
import au.gov.digitalhealth.tickets.helper.StringUtils;
import au.gov.digitalhealth.tickets.helper.TicketMetadata;
import au.gov.digitalhealth.tickets.helper.TicketPredicateBuilder;
import au.gov.digitalhealth.tickets.helper.TicketSubmissionResponse;
import au.gov.digitalhealth.tickets.helper.TicketUtils;
import au.gov.digitalhealth.tickets.models.Iteration;
import au.gov.digitalhealth.tickets.models.Schedule;
import au.gov.digitalhealth.tickets.models.State;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.mappers.TicketMapper;
import au.gov.digitalhealth.tickets.repository.IterationRepository;
import au.gov.digitalhealth.tickets.repository.ScheduleRepository;
import au.gov.digitalhealth.tickets.repository.StateRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import au.gov.digitalhealth.tickets.service.TicketCloneService;
import au.gov.digitalhealth.tickets.service.TicketHistoryService;
import au.gov.digitalhealth.tickets.service.TicketMergeService;
import au.gov.digitalhealth.tickets.service.TicketServiceImpl;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.querydsl.core.types.Predicate;
import jakarta.annotation.Nullable;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.transaction.Transactional;
import java.io.File;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.apache.commons.logging.Log;
import org.apache.commons.logging.LogFactory;
import org.apache.coyote.BadRequestException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TicketController {

  private static final String STATE_NOT_FOUND_MESSAGE = "State with ID %s not found";
  private static final Pattern ADDITIONAL_FIELD_TYPE_NAME_REGEX =
      Pattern.compile(ADDITIONAL_FIELD_TYPE_NAME_PATTERN);
  protected final Log logger = LogFactory.getLog(getClass());
  private final TicketServiceImpl ticketService;
  private final TicketMergeService ticketMergeService;
  private final TicketCloneService ticketCloneService;

  private final TicketHistoryService ticketHistoryService;
  private final TicketRepository ticketRepository;
  private final StateRepository stateRepository;

  private final ScheduleRepository scheduleRepository;
  private final IterationRepository iterationRepository;
  private final TicketMapper ticketMapper;
  private final TicketProductNameDerivationService ticketProductNameDerivationService;

  /** The zone whose calendar days ticket date searches are resolved against. */
  private final ZoneId businessZoneId;

  @Value("${snomio.import.allowed.directory}")
  private String allowedImportDirectory;

  @Value("${snomio.ticket.number.prefix}")
  private String ticketNumberPrefix;

  public TicketController(
      TicketServiceImpl ticketService,
      TicketMergeService ticketMergeService,
      TicketCloneService ticketCloneService,
      TicketHistoryService ticketHistoryService,
      TicketRepository ticketRepository,
      StateRepository stateRepository,
      ScheduleRepository scheduleRepository,
      IterationRepository iterationRepository,
      TicketMapper ticketMapper,
      TicketProductNameDerivationService ticketProductNameDerivationService,
      ZoneId businessZoneId) {
    this.ticketService = ticketService;
    this.ticketMergeService = ticketMergeService;
    this.ticketCloneService = ticketCloneService;
    this.ticketHistoryService = ticketHistoryService;
    this.ticketRepository = ticketRepository;
    this.stateRepository = stateRepository;
    this.scheduleRepository = scheduleRepository;
    this.iterationRepository = iterationRepository;
    this.ticketMapper = ticketMapper;
    this.ticketProductNameDerivationService = ticketProductNameDerivationService;
    this.businessZoneId = businessZoneId;
  }

  private static final String TICKET_BACKLOG_DTO_EMBEDDED_RELATION = "ticketBacklogDtoList";

  @GetMapping("/api/tickets")
  public ResponseEntity<HalPageResponse<TicketDto>> getAllTickets(
      @RequestParam(defaultValue = "0") final Integer page,
      @RequestParam(defaultValue = "20") final Integer size) {
    Pageable pageable = PageRequest.of(page, size);
    final Page<TicketDto> pagedTicketDto = ticketService.findAllTickets(pageable);
    if (page > pagedTicketDto.getTotalPages()) {
      throw new ResourceNotFoundProblem("Page does not exist");
    }

    return new ResponseEntity<>(
        HalPageResponse.of(pagedTicketDto, TICKET_BACKLOG_DTO_EMBEDDED_RELATION), HttpStatus.OK);
  }

  @GetMapping("/api/tickets/search")
  public ResponseEntity<HalPageResponse<TicketBacklogDto>> searchTickets(
      HttpServletRequest request,
      @RequestParam(defaultValue = "0") final Integer page,
      @RequestParam(defaultValue = "20") final Integer size) {
    Pageable pageable = PageRequest.of(page, size);

    String search =
        URLDecoder.decode(
            StringUtils.removePageAndAfter(request.getQueryString()), StandardCharsets.UTF_8);

    Predicate predicate = TicketPredicateBuilder.buildPredicate(search, businessZoneId);
    Page<TicketBacklogDto> ticketDtos =
        ticketService.findAllTicketsByQueryParam(predicate, pageable, null, null);

    return new ResponseEntity<>(
        HalPageResponse.of(ticketDtos, TICKET_BACKLOG_DTO_EMBEDDED_RELATION), HttpStatus.OK);
  }

  @PostMapping(value = "/api/tickets/search", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<HalPageResponse<TicketBacklogDto>> searchTicketsByBody(
      @RequestParam(defaultValue = "0") final Integer page,
      @RequestParam(defaultValue = "20") final Integer size,
      @RequestBody final SearchConditionBody searchConditionBody) {
    Pageable pageable = PageRequest.of(page, size);
    List<SearchCondition> searchConditions = searchConditionBody.allConditions();

    Predicate predicate =
        TicketPredicateBuilder.buildPredicate(searchConditionBody, businessZoneId);

    Page<TicketBacklogDto> ticketDtos =
        ticketService.findAllTicketsByQueryParam(
            predicate, pageable, searchConditionBody.getOrderCondition(), searchConditions);

    return new ResponseEntity<>(
        HalPageResponse.of(ticketDtos, TICKET_BACKLOG_DTO_EMBEDDED_RELATION), HttpStatus.OK);
  }

  @PostMapping(value = "/api/tickets", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<TicketDto> createTicket(@RequestBody TicketDto ticketDto) {
    Ticket responseTicket = ticketService.createTicketFromDto(ticketDto);
    return new ResponseEntity<>(ticketMapper.toDto(responseTicket), HttpStatus.OK);
  }

  @PatchMapping(value = "/api/tickets/{ticketId}", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<TicketDto> patchTicket(
      @RequestBody TicketDtoOptionals ticketDto, @PathVariable Long ticketId) {
    return new ResponseEntity<>(ticketService.patchTicket(ticketDto, ticketId), HttpStatus.OK);
  }

  @PutMapping(value = "/api/tickets/bulk", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<List<TicketBacklogDto>> bulkUpdateTicket(
      @RequestBody List<TicketBacklogDto> ticketDtos) {

    return new ResponseEntity<>(ticketService.bulkUpdateTickets(ticketDtos), HttpStatus.OK);
  }

  /**
   * Reports what merging one ticket into another would transfer, without changing either of them.
   *
   * <p>Returns 200 even when the merge is blocked; the reasons travel in the body so the
   * confirmation dialog can explain itself rather than parsing an error.
   */
  @GetMapping(value = "/api/tickets/merge/preview")
  public ResponseEntity<TicketMergePreviewDto> previewTicketMerge(
      @RequestParam Long retainedTicketId,
      @RequestParam Long discardedTicketId,
      @RequestParam(required = false, defaultValue = "true") boolean transferAttachments) {

    return new ResponseEntity<>(
        ticketMergeService.preview(retainedTicketId, discardedTicketId, transferAttachments),
        HttpStatus.OK);
  }

  /** Merges one ticket into another and deletes the discarded one. */
  @PostMapping(value = "/api/tickets/merge", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<TicketDtoExtended> mergeTickets(
      @RequestBody TicketMergeRequest mergeRequest) {

    return new ResponseEntity<>(ticketMergeService.merge(mergeRequest), HttpStatus.OK);
  }

  /**
   * Creates a copy of a ticket, titled "Cloned - " plus the original title, and links it to the
   * original. The body chooses whether attachments and comments are copied too; it may be omitted.
   */
  @PostMapping(value = "/api/tickets/{ticketId}/clone")
  public ResponseEntity<TicketDtoExtended> cloneTicket(
      @PathVariable Long ticketId, @RequestBody(required = false) TicketCloneRequest cloneRequest) {

    return new ResponseEntity<>(
        ticketCloneService.cloneTicket(ticketId, cloneRequest), HttpStatus.OK);
  }

  @DeleteMapping(value = "/api/tickets/{ticketId}")
  public ResponseEntity<Void> deleteTicket(@PathVariable Long ticketId) {
    ticketService.deleteTicket(ticketId);

    return ResponseEntity.noContent().build();
  }

  @GetMapping("/api/tickets/{additionalFieldTypeName}/{valueOf}")
  public ResponseEntity<List<TicketDto>> searchByAdditionalFieldTypeNameValueOf(
      @PathVariable String additionalFieldTypeName, @PathVariable String valueOf) {
    List<TicketDto> tickets =
        ticketService.findDtoByAdditionalFieldTypeValueOf(additionalFieldTypeName, valueOf);

    if (tickets.isEmpty()) {
      throw new ResourceNotFoundProblem(String.format("Ticket with ARTGID %s not found", valueOf));
    }

    return new ResponseEntity<>(tickets, HttpStatus.OK);
  }

  @PostMapping(
      value = "/api/tickets/search/additionalFieldType/{additionalFieldTypeName}",
      consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<List<TicketMinimalDto>> searchByAdditionalFieldTypeNameValueOfList(
      @PathVariable String additionalFieldTypeName, @RequestBody List<String> valueOfs) {

    if (!ADDITIONAL_FIELD_TYPE_NAME_REGEX.matcher(additionalFieldTypeName).matches()) {
      throw new LingoProblem(
          "ticket-search",
          "Invalid Additional Field Type Name specified",
          HttpStatus.BAD_REQUEST,
          "Additional Field Type Name must be from 1 to 30 upper or lower case characters with no spaces or special characters");
    }

    if (valueOfs.stream()
        .anyMatch(
            value ->
                !org.apache.commons.lang3.StringUtils.isAsciiPrintable(value)
                    || value.length() > 30)) {
      throw new LingoProblem(
          "ticket-search",
          "Invalid field value specified",
          HttpStatus.BAD_REQUEST,
          "Field value must be less than 30 ordinary ASCII characters");
    }

    List<TicketMinimalDto> tickets =
        ticketService.findByAdditionalFieldTypeNameAndListValueOf(
            additionalFieldTypeName, valueOfs);

    return new ResponseEntity<>(tickets, HttpStatus.OK);
  }

  @PutMapping(value = "/api/tickets/{ticketId}", consumes = MediaType.APPLICATION_JSON_VALUE)
  @Transactional
  public ResponseEntity<TicketDto> updateTicket(
      @RequestBody TicketDto ticketDto, @PathVariable Long ticketId) {

    Ticket savedTicket = ticketService.updateTicketFromDto(ticketDto, ticketId);
    return new ResponseEntity<>(ticketMapper.toDto(savedTicket), HttpStatus.OK);
  }

  @GetMapping("/api/tickets/{ticketId}")
  public ResponseEntity<TicketDtoExtended> getTicket(@PathVariable Long ticketId) {
    return new ResponseEntity<>(ticketService.findTicket(ticketId), HttpStatus.OK);
  }

  public record BrandedProductNameResponse(@Nullable String brandedProductName) {}

  @GetMapping("/api/tickets/{ticketId}/branded-product-name")
  public ResponseEntity<BrandedProductNameResponse> getBrandedProductName(
      @PathVariable Long ticketId) {
    return ResponseEntity.ok(
        new BrandedProductNameResponse(
            ticketProductNameDerivationService.derive(ticketId).orElse(null)));
  }

  @GetMapping("/api/tickets/ticketNumber/{ticketNumber}/history")
  @Transactional
  public ResponseEntity<List<TicketHistoryEntryDto>> getTicketHistory(
      @PathVariable String ticketNumber) {
    try {
      List<TicketHistoryEntryDto> history = ticketHistoryService.getTicketHistory(ticketNumber);
      return ResponseEntity.ok(history);
    } catch (Exception e) {
      logger.error("Error retrieving ticket history for ticket Number: " + ticketNumber, e);
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
    }
  }

  @GetMapping("/api/tickets/ticketNumber/{ticketNumber}")
  public ResponseEntity<TicketDtoExtended> getTicketByTicketNumber(
      @PathVariable String ticketNumber) throws BadRequestException {
    if (!ticketNumber.startsWith(ticketNumberPrefix)) {
      throw new BadRequestException(
          "Ticket number must start with the prefix: " + ticketNumberPrefix);
    }
    return new ResponseEntity<>(
        ticketService.findTicketByTicketNumber(ticketNumber), HttpStatus.OK);
  }

  @PostMapping("/api/tickets/searchByList")
  public ResponseEntity<List<TicketMinimalDto>> getTickets(@RequestBody List<String> ids) {
    return new ResponseEntity<>(ticketService.getTickets(ids), HttpStatus.OK);
  }

  @PutMapping(value = "/api/tickets/{ticketId}/state/{stateId}")
  public ResponseEntity<State> updateTicketState(
      @PathVariable Long ticketId, @PathVariable Long stateId) {
    Optional<State> stateOptional = stateRepository.findById(stateId);
    Optional<Ticket> ticketOptional = ticketRepository.findById(ticketId);
    if (ticketOptional.isPresent() && stateOptional.isPresent()) {
      Ticket ticket = ticketOptional.get();
      State state = stateOptional.get();
      ticket.setState(state);
      ticketRepository.save(ticket);
      return new ResponseEntity<>(state, HttpStatus.OK);
    } else {
      String message =
          String.format(
              ticketOptional.isPresent()
                  ? STATE_NOT_FOUND_MESSAGE
                  : ErrorMessages.TICKET_ID_NOT_FOUND);
      Long id = ticketOptional.isPresent() ? stateId : ticketId;
      throw new ResourceNotFoundProblem(String.format(message, id));
    }
  }

  @DeleteMapping(value = "/api/tickets/{ticketId}/state")
  public ResponseEntity<Void> deleteTicketState(@PathVariable Long ticketId) {
    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format(ErrorMessages.TICKET_ID_NOT_FOUND, ticketId)));
    ticket.setState(null);
    ticketRepository.save(ticket);
    return ResponseEntity.noContent().build();
  }

  @PutMapping("/api/tickets/{ticketId}/schedule/{scheduleId}")
  public ResponseEntity<Schedule> updateTicketSchedule(
      @PathVariable Long ticketId, @PathVariable Long scheduleId) {
    Optional<Schedule> scheduleOptional = scheduleRepository.findById(scheduleId);
    Optional<Ticket> ticketOptional = ticketRepository.findById(ticketId);
    if (ticketOptional.isPresent() && scheduleOptional.isPresent()) {
      Ticket ticket = ticketOptional.get();
      Schedule schedule = scheduleOptional.get();
      ticket.setSchedule(schedule);
      ticketRepository.save(ticket);
      return new ResponseEntity<>(schedule, HttpStatus.OK);
    } else {
      String message =
          String.format(
              ticketOptional.isPresent()
                  ? "Schedule not found for id: %d"
                  : "Ticket not found for id: %d",
              ticketOptional.isPresent() ? scheduleId : ticketId);
      throw new ResourceNotFoundProblem(message);
    }
  }

  @DeleteMapping("/api/tickets/{ticketId}/schedule")
  public ResponseEntity<Void> deleteTicketSchedule(@PathVariable Long ticketId) {
    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(() -> new ResourceNotFoundProblem("Ticket not found for id: " + ticketId));
    ticket.setSchedule(null);
    ticketRepository.save(ticket);
    return ResponseEntity.noContent().build();
  }

  @PutMapping(value = "/api/tickets/{ticketId}/iteration/{iterationId}")
  public ResponseEntity<Iteration> updateIteration(
      @PathVariable Long ticketId, @PathVariable Long iterationId) {
    Optional<Ticket> ticketOptional = ticketRepository.findById(ticketId);
    Optional<Iteration> iterationOption = iterationRepository.findById(iterationId);

    if (ticketOptional.isPresent() && iterationOption.isPresent()) {
      Ticket ticket = ticketOptional.get();
      ticketService.validateTicketState(ticket);
      Iteration iteration = iterationOption.get();
      ticket.setIteration(iteration);
      ticketRepository.save(ticket);
      return new ResponseEntity<>(iteration, HttpStatus.OK);
    } else {
      String message =
          String.format(
              ticketOptional.isPresent()
                  ? STATE_NOT_FOUND_MESSAGE
                  : ErrorMessages.TICKET_ID_NOT_FOUND);
      Long id = ticketOptional.isPresent() ? iterationId : ticketId;
      throw new ResourceNotFoundProblem(String.format(message, id));
    }
  }

  @DeleteMapping(value = "/api/tickets/{ticketId}/iteration")
  public ResponseEntity<Void> deleteIteration(@PathVariable Long ticketId) {
    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format(ErrorMessages.TICKET_ID_NOT_FOUND, ticketId)));
    ticketService.validateTicketState(ticket);

    ticket.setIteration(null);
    ticketRepository.save(ticket);
    return ResponseEntity.noContent().build();
  }

  @PostMapping(value = "/api/tickets/request", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<TicketSubmissionResponse> createOrGetTicket(
      @RequestBody TicketMetadata ticketMetadata) {
    if (ticketMetadata.getDedupeKey() != null && !ticketMetadata.getDedupeKey().isBlank()) {
      List<Ticket> tickets = ticketService.createOrGetTicketsByArtgId(ticketMetadata);
      Ticket ticket =
          tickets.stream()
              .filter(t -> !TicketUtils.isTicketClosed(t) && !TicketUtils.isTicketDuplicate(t))
              .findFirst()
              .orElseThrow(
                  () ->
                      new TicketStateClosedProblem(
                          "No active ticket could be created or found for dedupeKey: "
                              + ticketMetadata.getDedupeKey()));
      return new ResponseEntity<>(new TicketSubmissionResponse(ticket), HttpStatus.CREATED);
    }
    Ticket ticket = ticketService.createOrGetTicket(ticketMetadata);
    return new ResponseEntity<>(new TicketSubmissionResponse(ticket), HttpStatus.CREATED);
  }

  @GetMapping("/api/tickets/{ticketNumber}/status")
  public ResponseEntity<TicketSubmissionResponse> fetchTicketStatus(
      @PathVariable String ticketNumber) {
    TicketSubmissionResponse response = ticketService.fetchTicketStatus(ticketNumber);
    return new ResponseEntity<>(response, HttpStatus.OK);
  }

  @PostMapping(
      value = "/api/tickets/bulkAddExternalRequestors",
      consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<BulkAddExternalRequestorsResponse> bulkAddExternalRequestors(
      @RequestBody BulkAddExternalRequestorsRequest bulkAddExternalRequestorsRequest) {
    BulkAddExternalRequestorsResponse bulkAddExternalRequestorsResponse =
        ticketService.bulkAddExternalRequestors(bulkAddExternalRequestorsRequest);
    return new ResponseEntity<>(bulkAddExternalRequestorsResponse, HttpStatus.CREATED);
  }

  record UpdateDueDateRequest(LocalDate dueDate) {}

  @PutMapping("/api/tickets/{ticketId}/dueDate")
  @Transactional
  public ResponseEntity<TicketDto> updateTicketDueDate(
      @PathVariable Long ticketId, @RequestBody UpdateDueDateRequest body) {
    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format(ErrorMessages.TICKET_ID_NOT_FOUND, ticketId)));
    ticket.setDueDate(body.dueDate());
    ticketRepository.save(ticket);
    return new ResponseEntity<>(ticketMapper.toDto(ticket), HttpStatus.OK);
  }

  /*
   * Ticket import requires a local copy of the Jira Attachment directory from
   * $JIRA_HIME/data/attachments/AA directory on the Blue Jira server and the matching Jira export
   * JSON file that was created with the utils/jira-ticket-export tool pointing to the Jira
   * attachment directory.
   *
   * Example process to export is: - Run the following rsync command to sync the attachment
   * directory to the local machine: `rsync -avz -e "ssh -i ~/devops.pem" --rsync-path='sudo rsync'
   * usertouse@jira.aws.tooling:/home/jira/jira-home/data/attachments/AA/
   * /opt/jira-export/attachments/` This needs to finish before starting the Jira export as the
   * export process generates SHA256 suns from the actual attacments - export JIRA_USERNAME and
   * JIRA_PASSWORD environment variables then spin up the utils/jira-ticket-export NodeJS tool witn
   * `npm run dev` and use /opt/jira-export as an export path. This will create the export JSON file
   * at /opt/jira-export/snomio-jira-export.json - Then call this export REST call with
   * importPath=/opt/jira-export/snomio-jira-export.json e.g.:
   * http://localhost:8080/api/ticketimport?importPath=/opt/jira-export/snomio-jira-export.json -
   * This will import all tickets into Snomio database and import the attachment files and
   * thumbnails from /opt/jira-export/attachments to /opt/data/attachments for Snomio to host those
   * files.
   *
   * @param importPath is the path to the Jira export JSON file. It must be under
   * `snomio.import.allowed.directory` and it must be in the same directory where the Jira
   * attachments are.
   *
   * @param startAt is the first item to import
   */
  @PostMapping(value = "/api/ticketimport")
  public ResponseEntity<ImportResponse> importTickets(
      @RequestParam() String importPath,
      @RequestParam(required = false) Long startAt,
      @RequestParam(required = false) Long size) {

    long startTime = System.currentTimeMillis();
    ObjectMapper objectMapper = new ObjectMapper();
    objectMapper.configure(DeserializationFeature.ACCEPT_EMPTY_STRING_AS_NULL_OBJECT, true);
    objectMapper.registerModule(new JavaTimeModule());

    File importFile = new File(importPath);
    SafeUtils.checkFile(importFile, allowedImportDirectory, TicketImportProblem.class);
    SafeUtils.loginfo(logger, "Importing tickets using " + importPath);
    TicketImportDto[] ticketImportDtos;
    try {
      ticketImportDtos = objectMapper.readValue(importFile, TicketImportDto[].class);
    } catch (IOException e) {
      throw new TicketImportProblem(e.getMessage());
    }
    if (startAt == null) {
      startAt = 0L;
    }
    if (size == null) {
      size = (long) ticketImportDtos.length;
    }
    logger.info("Import starting, number of tickets to import: " + size + "...");
    int importedTickets =
        ticketService.importTickets(ticketImportDtos, startAt.intValue(), size.intValue());

    long endTime = System.currentTimeMillis();
    Long importTime = endTime - startTime;
    String duration =
        String.format(
            "%d min, %d sec",
            TimeUnit.MILLISECONDS.toMinutes(importTime.intValue()),
            TimeUnit.MILLISECONDS.toSeconds(importTime.intValue())
                - TimeUnit.MINUTES.toSeconds(
                    TimeUnit.MILLISECONDS.toMinutes(importTime.intValue())));
    logger.info("Finished importing in " + duration);
    return new ResponseEntity<>(
        ImportResponse.builder()
            .message(importedTickets + " tickets have been imported successfully in " + duration)
            .status(HttpStatus.OK)
            .build(),
        HttpStatus.OK);
  }

  @PostMapping(value = "/api/ticketimport/createupdatefiles")
  public ResponseEntity<ImportResponse> importTickets(
      @RequestParam() String oldImportFilePath, @RequestParam() String newImportFilePath) {

    File oldFile = new File(oldImportFilePath);
    File newFile = new File(newImportFilePath);
    String updateImportFilePath = ticketService.generateImportFile(oldFile, newFile);

    SafeUtils.loginfo(logger, "Saving import file with updates to:  " + updateImportFilePath);
    return new ResponseEntity<>(
        ImportResponse.builder()
            .message(
                "Successfully created new import files at ["
                    + updateImportFilePath
                    + "]. Please revise the files before import!")
            .status(HttpStatus.OK)
            .build(),
        HttpStatus.OK);
  }
}
