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

import au.gov.digitalhealth.tickets.DueDateRule;
import au.gov.digitalhealth.tickets.SlaOffsetUnit;
import au.gov.digitalhealth.tickets.SlaRounding;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.util.Objects;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import lombok.experimental.SuperBuilder;
import org.hibernate.annotations.Cache;
import org.hibernate.annotations.CacheConcurrencyStrategy;
import org.hibernate.annotations.NaturalId;
import org.hibernate.envers.Audited;
import org.hibernate.proxy.HibernateProxy;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

@Entity
@Getter
@Setter
@ToString
@SuperBuilder
@AllArgsConstructor
@NoArgsConstructor
@Table(name = "priority_bucket")
@Audited
@EntityListeners(AuditingEntityListener.class)
@Cache(usage = CacheConcurrencyStrategy.READ_WRITE)
public class PriorityBucket extends BaseAuditableEntity {

  /**
   * Mutable natural id: priorities are renameable from the settings UI. Without {@code mutable =
   * true} Hibernate assumes the natural id never changes and leaves a stale entry behind in the
   * natural-id cache after a rename — this entity is {@code @Cache(READ_WRITE)}, so that cache is
   * live.
   */
  @Column(unique = true)
  @NaturalId(mutable = true)
  private String name;

  private Integer orderIndex;

  private String description;

  /**
   * Which rule turns a ticket's requested date into its due date (issue #1949).
   *
   * <p>Never null in practice — the column carries a default and {@link #applyDefaults()} coerces
   * the setter path — so {@code TicketDueDateService} can switch on it without a null check.
   */
  @Enumerated(EnumType.STRING)
  @Column(name = "due_date_rule", nullable = false)
  @Builder.Default
  private DueDateRule dueDateRule = DueDateRule.OFFSET;

  /**
   * Under {@link DueDateRule#RELEASE_END}, how many releases after the one the request landed in
   * the ticket is due: 0 is that release, 1 the one after it (issue #1949). Ignored by the other
   * rules. Defaulted, never null, never negative — see {@link #dueDateRule}.
   */
  @Column(name = "releases_after", nullable = false)
  @Builder.Default
  private Integer releasesAfter = 0;

  /**
   * Service-level-agreement offset for this priority, counted in {@link #slaOffsetUnit}. The
   * ticket's due date is the requested date plus this offset, snapped by {@link #slaRounding}
   * (issue #1949).
   *
   * <p>Nullable: a bucket with no offset opts out of due date calculation. Zero is a value, not an
   * absence — zero months rounded to the end of the month means "the end of the requesting month".
   *
   * <p>Named {@code slaOffset} rather than {@code slaDays} because a field named for days that
   * holds 1 to mean one month is a lie in the schema, the entity, the DTO and the form label.
   */
  private Integer slaOffset;

  /**
   * The unit {@link #slaOffset} is counted in. Defaulted, never null — see {@link #dueDateRule}.
   */
  @Enumerated(EnumType.STRING)
  @Column(name = "sla_offset_unit", nullable = false)
  @Builder.Default
  private SlaOffsetUnit slaOffsetUnit = SlaOffsetUnit.DAYS;

  /** How the offset date is snapped. Defaulted, never null — see {@link #dueDateRule}. */
  @Enumerated(EnumType.STRING)
  @Column(name = "sla_rounding", nullable = false)
  @Builder.Default
  private SlaRounding slaRounding = SlaRounding.NONE;

  /**
   * Covers the write paths that copy a field across as given — a client that omits the enums, or
   * clears them, must not write a null into a non-null column. Mirrors {@code
   * IterationMilestoneType.defaultDisplayName}.
   */
  @PrePersist
  @PreUpdate
  private void applyDefaults() {
    if (dueDateRule == null) {
      dueDateRule = DueDateRule.OFFSET;
    }
    if (releasesAfter == null) {
      releasesAfter = 0;
    }
    if (slaOffsetUnit == null) {
      slaOffsetUnit = SlaOffsetUnit.DAYS;
    }
    if (slaRounding == null) {
      slaRounding = SlaRounding.NONE;
    }
  }

  @Override
  // S6201: code is direct from JPABuddy advice. S8947 ("JPA entity classes and methods should not
  // be final") does not apply to this pattern: the rule exists because Hibernate cannot intercept
  // final methods on its proxy subclass, but this implementation unwraps HibernateProxy itself and
  // compares persistent classes, so it is correct across a proxy/instance pair without being
  // overridden. Every entity in this codebase declares equals/hashCode final for that reason.
  @SuppressWarnings({"java:S6201", "java:S8947"})
  public final boolean equals(Object o) {
    if (this == o) return true;
    if (o == null) return false;
    Class<?> oEffectiveClass =
        o instanceof HibernateProxy
            ? ((HibernateProxy) o).getHibernateLazyInitializer().getPersistentClass()
            : o.getClass();
    Class<?> thisEffectiveClass =
        this instanceof HibernateProxy
            ? ((HibernateProxy) this).getHibernateLazyInitializer().getPersistentClass()
            : this.getClass();
    if (thisEffectiveClass != oEffectiveClass) return false;
    PriorityBucket that = (PriorityBucket) o;
    return getName() != null && Objects.equals(getName(), that.getName());
  }

  @Override
  // See the note on equals above - S8947 does not apply to a proxy-aware implementation.
  @SuppressWarnings({"java:S6201", "java:S8947"})
  public final int hashCode() {
    return this instanceof HibernateProxy
        ? ((HibernateProxy) this).getHibernateLazyInitializer().getPersistentClass().hashCode()
        : getClass().hashCode();
  }
}
