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
package au.gov.digitalhealth.tickets.models;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.Column;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Transient;
import jakarta.persistence.Version;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import lombok.experimental.SuperBuilder;
import org.springframework.data.annotation.CreatedBy;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedBy;
import org.springframework.data.annotation.LastModifiedDate;

@Getter
@Setter
@ToString
@MappedSuperclass
@SuperBuilder(toBuilder = true)
@NoArgsConstructor
@AllArgsConstructor
public abstract class BaseAuditableEntity {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Version private Integer version;

  @Column(name = "created", nullable = false, updatable = false)
  @CreatedDate
  private Instant created;

  @Column(name = "created_by", updatable = false)
  @CreatedBy
  private String createdBy;

  @Column(name = "modified")
  @LastModifiedDate
  private Instant modified;

  @Column(name = "modified_by")
  @LastModifiedBy
  private String modifiedBy;

  /**
   * An entity this one is a copy of, whose creation and modification details it should keep. Set
   * through {@link #keepAuditDetailsOf} and applied on persist; never stored or serialised.
   */
  @Transient
  @JsonIgnore
  @ToString.Exclude
  @Getter(AccessLevel.NONE)
  @Setter(AccessLevel.NONE)
  private BaseAuditableEntity auditDetailsSource;

  /**
   * Makes this new entity keep the original's author and timestamps when it is saved, instead of
   * the current user and time. Used when copying rows onto another ticket (ticket clone), so a
   * copied comment still reads as written by its author, on the day they wrote it.
   */
  public void keepAuditDetailsOf(BaseAuditableEntity original) {
    this.auditDetailsSource = original;
  }

  /**
   * Applies {@link #keepAuditDetailsOf}. JPA runs entity listeners before the entity's own
   * callbacks, so this overwrites what {@code AuditingEntityListener} has just filled in. Named
   * uniquely so a subclass's own {@code prePersist} does not override it.
   */
  @PrePersist
  void applyKeptAuditDetails() {
    if (auditDetailsSource == null) {
      return;
    }
    created = auditDetailsSource.getCreated();
    createdBy = auditDetailsSource.getCreatedBy();
    modified = auditDetailsSource.getModified();
    modifiedBy = auditDetailsSource.getModifiedBy();
  }
}
