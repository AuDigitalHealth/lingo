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
package au.gov.digitalhealth.lingo.service.validators;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import au.csiro.snowstorm_client.model.SnowstormConceptMini;
import au.csiro.snowstorm_client.model.SnowstormTermLangPojo;
import au.gov.digitalhealth.lingo.configuration.Configuration;
import au.gov.digitalhealth.lingo.product.details.Ingredient;
import au.gov.digitalhealth.lingo.product.details.MedicationProductDetails;
import au.gov.digitalhealth.lingo.product.details.PackageDetails;
import au.gov.digitalhealth.lingo.product.details.ProductQuantity;
import au.gov.digitalhealth.lingo.product.details.Quantity;
import au.gov.digitalhealth.lingo.service.SnowstormClient;
import au.gov.digitalhealth.lingo.service.fhir.FhirClient;
import java.math.BigDecimal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Isolated;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockReset;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * Whether a unit is composite is a property of its relationships, so it can only be answered for a
 * unit that is actually identified. A unit typed into the authoring form but never picked from the
 * autocomplete arrives carrying only a preferred term - see {@code
 * EclAutocomplete.createEmptyConcept} - and the validator previously sent that null concept id
 * straight to Snowstorm, so the author saw the lookup fail rather than a problem with the product.
 *
 * <p>{@link Isolated} for the same reason as {@link AmtBrandedProductNameRejectionTest}: the
 * Snowstorm mock is shared across {@link SpringBootTest} classes in this context.
 */
@SpringBootTest(
    classes = Configuration.class,
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Isolated
class AmtUnidentifiedUnitGuardTest {

  /** Models normalises slashes to underscores, so the underscore form is used directly. */
  private static final String AMT_BRANCH = "MAIN_SNOMEDCT-AU";

  private static final String COMPOSITE_PROBLEM = "Concentration strength unit must be composite";
  private static final String NOT_COMPOSITE_PROBLEM = "Total quantity unit must not be composite";

  @MockitoBean(reset = MockReset.NONE)
  SnowstormClient snowstormClient;

  @MockitoBean(reset = MockReset.NONE)
  FhirClient fhirClient;

  @Autowired AmtMedicationDetailsValidator validator;

  @BeforeEach
  void resetInvocations() {
    // The mock is shared and deliberately not auto-reset, so clear here to keep the never()
    // verifications below about this test only.
    clearInvocations(snowstormClient);
  }

  @Test
  void doesNotAskSnowstormAboutAConcentrationStrengthUnitWithNoConceptId() {
    ValidationResult result = validate(concentrationStrengthOf(unidentifiedUnit("mg/mL")));

    assertThat(result.getProblems())
        .as("a term alone cannot tell a composite unit from a plain one, so nothing is asserted")
        .noneMatch(p -> p.getMessage().contains(COMPOSITE_PROBLEM));
    verify(snowstormClient, never()).isCompositeUnit(anyString(), any());
  }

  @Test
  void doesNotAskSnowstormAboutATotalQuantityUnitWithNoConceptId() {
    ValidationResult result = validate(totalQuantityOf(unidentifiedUnit("mg")));

    assertThat(result.getProblems()).noneMatch(p -> p.getMessage().contains(NOT_COMPOSITE_PROBLEM));
    verify(snowstormClient, never()).isCompositeUnit(anyString(), any());
  }

  /**
   * The guard must not silence the check for units that <em>are</em> identified - that is the case
   * the validation exists for.
   */
  @Test
  void stillReportsAnIdentifiedConcentrationStrengthUnitThatIsNotComposite() {
    when(snowstormClient.isCompositeUnit(anyString(), any())).thenReturn(false);

    ValidationResult result = validate(concentrationStrengthOf(identifiedUnit("258684004", "mg")));

    assertThat(result.getProblems()).anyMatch(p -> p.getMessage().contains(COMPOSITE_PROBLEM));
    verify(snowstormClient).isCompositeUnit(anyString(), any());
  }

  @Test
  void stillReportsAnIdentifiedTotalQuantityUnitThatIsComposite() {
    when(snowstormClient.isCompositeUnit(anyString(), any())).thenReturn(true);

    ValidationResult result = validate(totalQuantityOf(identifiedUnit("1234001", "mg/mL")));

    assertThat(result.getProblems()).anyMatch(p -> p.getMessage().contains(NOT_COMPOSITE_PROBLEM));
    verify(snowstormClient).isCompositeUnit(anyString(), any());
  }

  // -------------------------------------------------------------------------
  // Builders
  // -------------------------------------------------------------------------

  private ValidationResult validate(Ingredient ingredient) {
    MedicationProductDetails productDetails = new MedicationProductDetails();
    productDetails.getActiveIngredients().add(ingredient);

    ProductQuantity<MedicationProductDetails> productQuantity = new ProductQuantity<>();
    productQuantity.setProductDetails(productDetails);
    productQuantity.setValue(BigDecimal.ONE);
    // Non-null with a null conceptId so validateQuantityValueIsOneIfUnitIsEach does not NPE.
    productQuantity.setUnit(new SnowstormConceptMini());

    PackageDetails<MedicationProductDetails> packageDetails = new PackageDetails<>();
    packageDetails.getContainedProducts().add(productQuantity);

    return validator.validatePackageDetails(
        packageDetails, AMT_BRANCH, snowstormClient, fhirClient);
  }

  private static Ingredient concentrationStrengthOf(SnowstormConceptMini unit) {
    Ingredient ingredient = ingredient();
    ingredient.setConcentrationStrength(quantity(unit));
    return ingredient;
  }

  private static Ingredient totalQuantityOf(SnowstormConceptMini unit) {
    Ingredient ingredient = ingredient();
    ingredient.setTotalQuantity(quantity(unit));
    return ingredient;
  }

  private static Ingredient ingredient() {
    Ingredient ingredient = new Ingredient();
    ingredient.setActiveIngredient(identifiedUnit("372897005", "Paracetamol"));
    return ingredient;
  }

  private static Quantity quantity(SnowstormConceptMini unit) {
    Quantity quantity = new Quantity();
    quantity.setValue(BigDecimal.ONE);
    quantity.setUnit(unit);
    return quantity;
  }

  /**
   * What EclAutocomplete produces for a value typed but never selected: a term and nothing else.
   */
  private static SnowstormConceptMini unidentifiedUnit(String term) {
    return mini(null, term);
  }

  private static SnowstormConceptMini identifiedUnit(String conceptId, String term) {
    return mini(conceptId, term);
  }

  private static SnowstormConceptMini mini(String conceptId, String term) {
    SnowstormConceptMini concept = new SnowstormConceptMini();
    concept.setConceptId(conceptId);
    concept.setPt(new SnowstormTermLangPojo().lang("en").term(term));
    // getIdAndFsnTerm requires a non-null FSN when a problem message is built.
    concept.setFsn(new SnowstormTermLangPojo().lang("en").term(term + " (qualifier value)"));
    return concept;
  }
}
