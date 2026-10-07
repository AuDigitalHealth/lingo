import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Form } from '@rjsf/mui';
import {
  Alert,
  Box,
  Button,
  Container,
  FormControlLabel,
  Paper,
  Switch,
} from '@mui/material';
import { useMutation, useQuery } from '@tanstack/react-query';
import _ from 'lodash';
import AutoCompleteField from './fields/AutoCompleteField.tsx';

import ProductLoader from '../components/ProductLoader.tsx';
import ProductPreviewManageModal from '../components/ProductPreviewManageModal.tsx';
import CustomArrayFieldTemplate from './templates/CustomArrayFieldTemplate.tsx';

import OneOfArrayWidget from './widgets/OneOfArrayWidget.tsx';
import productService from '../../../api/ProductService.ts';
import { ConfigService } from '../../../api/ConfigService.ts';
import { isValueSetExpansionContains } from '../../../types/predicates/isValueSetExpansionContains.ts';
import { validator } from './helpers/validator.ts';
import { Concept } from '../../../types/concept.ts';
import type { ValueSetExpansionContains } from 'fhir/r4';
import { Task } from '../../../types/task.ts';
import {
  ProductAction,
  Ticket,
  TicketProductAuditDto,
} from '../../../types/tickets/ticket.ts';
import {
  DevicePackageDetails,
  ProductActionType,
  ProductSaveDetails,
  ProductType,
} from '../../../types/product.ts';

import { useTicketProductQuery } from './hooks/useTicketProductQuery.ts';
import ProductPartialSaveModal from './components/ProductPartialSaveModal.tsx';
import { DraftSubmitPanel } from './components/DarftSubmitPanel.tsx';
import MuiGridTemplate from './templates/MuiGridTemplate.tsx';
import ExternalIdentifiers from './fields/bulkBrandPack/ExternalIdentifiers.tsx';
import useAuthoringStore from '../../../stores/AuthoringStore.ts';
import WarningIcon from '@mui/icons-material/Warning';
import CustomTextFieldWidget from './widgets/CustomTextFieldWidget.tsx';
import BrandedProductNameWidget from './widgets/BrandedProductNameWidget.tsx';
import {
  buildErrorSchema,
  resetDiscriminators,
} from './helpers/validationHelper.ts';
import {
  applyBrandRename,
  type LastBrands,
} from './helpers/brandRenameHelper.ts';
import { ErrorDisplay } from './components/ErrorDisplay.tsx';
import UnableToEditTooltip from '../../tasks/components/UnableToEditTooltip.tsx';
import { useActiveConceptIdsByIds } from '../../../hooks/eclRefset/useConceptsById.tsx';
import { isOriginalConceptActive } from '../../../utils/helpers/conceptUtils.ts';
import { showError } from '../../../types/ErrorHandler.ts';
import useCanEditTask from '../../../hooks/useCanEditTask.tsx';

export interface DeviceAuthoringV2Props {
  selectedProduct: Concept | ValueSetExpansionContains | null;
  task: Task;
  ticket: Ticket;
  ticketProductId?: string;
  productAuditDto?: TicketProductAuditDto;
}

function DeviceAuthoring({
  task,
  selectedProduct,
  ticket,
  ticketProductId,
  productAuditDto,
}: DeviceAuthoringV2Props) {
  const [brandedProductNamePrefill, setBrandedProductNamePrefill] = useState<{
    status: 'suggested' | 'empty' | 'none';
    value?: string;
    index?: number;
  }>({ status: 'none' });
  const [formData, setFormData] = useState({});
  const [initialFormData, setInitialFormData] = useState({});
  const [snowStormFormData, setSnowStormFormData] = useState<any>({});
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [errorSchema, setErrorSchema] = useState({});
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const formRef = useRef<any>(null); // Ref to access the RJSF Form instance
  const clearSeqRef = useRef(0);
  const lastBrandRef = useRef<LastBrands>({});
  const [formErrors, setFormErrors] = useState<any[]>([]);
  const [staleModeOn, setStaleModeOn] = useState(false);
  const [manualLoading, setManualLoading] = useState(false);
  const [partialUpdateMode, setPartialUpdateMode] = useState(false);
  const { canEdit, lockDescription } = useCanEditTask();
  const existingConceptToLoad = selectedProduct
    ? isValueSetExpansionContains(selectedProduct)
      ? selectedProduct.code
      : selectedProduct.conceptId
    : undefined;

  const { data: schema, isLoading: isSchemaLoading } = useSchemaQuery(
    task.branchPath,
  );
  const { data: uiSchema, isLoading: isUiSchemaLoading } = useUiSchemaQuery(
    task.branchPath,
  );
  const {
    originalConceptId,
    setOriginalConceptId,
    setProductPreviewDetails,
    setProductSaveDetails,
    productSaveDetails,
    loadingPreview,
    isProductUpdate,
    setIsProductUpdate,
    handleClearForm,
    mode,
    setMode,
  } = useAuthoringStore();

  // See useTicketProductQuery: results are applied from `data` in effects, never from inside
  // queryFn, so a write cannot land on an unmounted instance's setters and be lost.
  const applyLoadedProduct = useCallback((data: any) => {
    lastBrandRef.current = {};
    setBrandedProductNamePrefill({ status: 'none' });
    setFormData(data);
    setInitialFormData(data);
  }, []);

  const {
    isLoading,
    isFetching,
    refetchWithParam,
    data: loadedProduct,
  } = useProductQuery({
    productId: existingConceptToLoad,
    task,
    setFunction: applyLoadedProduct,
  });

  useEffect(() => {
    if (loadedProduct) {
      applyLoadedProduct(loadedProduct);
    }
  }, [loadedProduct, applyLoadedProduct]);

  const {
    isLoading: originalConceptIsLoading,
    isFetching: originalConceptIsFetching,
    data: originalConceptProduct,
  } = useProductQuery({
    productId: originalConceptId ? originalConceptId : existingConceptToLoad,
    task,
    disabled: mode != 'update',
  });

  useEffect(() => {
    if (originalConceptProduct) {
      setSnowStormFormData(originalConceptProduct);
    }
  }, [originalConceptProduct]);

  const applyTicketProduct = useCallback(
    (data: any) => {
      lastBrandRef.current = {};
      setBrandedProductNamePrefill({ status: 'none' });
      setMode(
        data.action === 'UPDATE' && data.originalConceptId
          ? 'update'
          : 'create',
      );
      if (
        data.action === 'UPDATE' &&
        data.originalConceptId &&
        !data.conceptId
      ) {
        setPartialUpdateMode(true);
      } else {
        setPartialUpdateMode(false);
      }
      setFormData(data.packageDetails);
      setInitialFormData(data.packageDetails);
      setOriginalConceptId(
        data.originalConceptId ? data.originalConceptId : data.conceptId,
      );
      if (data.originalConceptId || data.conceptId) {
        setStaleModeOn(true);
      }
    },
    [setMode, setOriginalConceptId],
  );

  const {
    isLoading: isTicketProductLoading,
    isFetching: isTicketProductFetching,
    data: ticketProduct,
    error: ticketProductError,
  } = useTicketProductQuery({
    ticketProductId,
    productAuditDto,
    ticket,
  });

  useEffect(() => {
    if (ticketProduct) {
      applyTicketProduct(ticketProduct);
    }
  }, [ticketProduct, applyTicketProduct]);

  useEffect(() => {
    if (ticketProductError) {
      showError(
        `Could not load the saved product details: ${
          ticketProductError instanceof Error
            ? ticketProductError.message
            : String(ticketProductError)
        }`,
      );
    }
  }, [ticketProductError]);
  const mutation = useCalculateProduct();
  const { isPending, data } = mutation;

  const handleSaveToggleModal = () => {
    setSaveModalOpen(!saveModalOpen);
  };
  const handleToggleCreateModal = useCallback(() => {
    setCreateModalOpen(!createModalOpen);
  }, [createModalOpen]);

  const handleChange = ({ formData: incomingFormData }: any) => {
    const updatedFormData = resetDiscriminators(
      schema,
      incomingFormData,
      uiSchema,
    );
    const renamed = applyBrandRename(
      formData,
      updatedFormData,
      lastBrandRef.current,
    );
    setFormData(renamed);
    if (!_.isEmpty(renamed.productName || renamed.containedProducts)) {
      setIsDirty(true);
    }
  };

  const handleFormSubmit = ({ formData }: any) => {
    mutation.mutate({
      formData,
      initialFormData,
      ticket,
      toggleModalOpen: handleToggleCreateModal,
      task,
      // Derived from the mode, not read from the store: the preview button sets
      // isProductUpdate in its onClick, and this submit handler runs in the
      // same click with the value from the previous render, so the first
      // preview after turning on Update Mode was calculated as a new product.
      isProductUpdate: mode === 'update',
      selectedProduct,
      setProductPreviewDetails,
      setProductSaveDetails,
      originalConceptId,
      ticketProductId: ticketProductId ? Number(ticketProductId) : null,
    });
  };
  const saveDraft = () => {
    setSaveModalOpen(true);
  };

  const handleClear = useCallback(() => {
    lastBrandRef.current = {};
    setInitialFormData({});
    setErrorSchema({});
    setIsDirty(false);
    if (formRef.current) {
      formRef.current.reset();
    }
    setMode('create');
    handleClearForm();
    setOriginalConceptId(undefined);
    setBrandedProductNamePrefill({ status: 'none' });
    // Clear immediately so the form never shows stale data.
    setFormData({});
    // Capture this clear's sequence so a stale/raced response from a previous
    // clear cannot overwrite state that belongs to a newer clear.
    const seq = ++clearSeqRef.current;
    // NMPC: prefill brandedProductName from the ticket's HPRA feed data on blank/clear.
    // The backend returns null for AMT and HPRA-less tickets, so null-guarding is
    // sufficient to ensure we only seed the field when a suggestion is available.
    productService
      .fetchBrandedProductNameSuggestion(ticket.id)
      .then(suggestion => {
        if (clearSeqRef.current !== seq) return;
        if (suggestion != null) {
          setBrandedProductNamePrefill({
            status: 'suggested',
            value: suggestion,
            index: 0,
          });
          // Applied by BrandedProductNameWidget from this prefill state; see MedicationAuthoring
          // handleClear — no setFormData here, to avoid racing/clobbering the product-load write.
        } else {
          setBrandedProductNamePrefill({ status: 'empty', index: 0 });
        }
      })
      .catch(() => {
        // Suggestion fetch failed (network/auth). Show the "couldn't derive" hint rather
        // than silently leaving the field unseeded with no explanation (CUST1737896).
        if (clearSeqRef.current !== seq) return;
        setBrandedProductNamePrefill({ status: 'empty', index: 0 });
      });
  }, [ticket.id]);

  const { activeConceptIds, activeConceptsLoading } = useActiveConceptIdsByIds(
    task.branchPath,
    originalConceptId ? [originalConceptId] : [],
  );

  // Keep the validator prop's identity stable across renders: RJSF compares it
  // by reference and rebuilds its schemaUtils (losing internal caches) whenever
  // it changes, which an inline object literal forced on every render (#1932).
  const formValidator = useMemo(
    () => ({
      ...validator,
      validateFormData: (formData: any, schema: any) =>
        validator.validateFormData(formData, schema, uiSchema),
    }),
    [uiSchema],
  );

  const isProductUpdateDisabled = () => {
    if (mode === 'update') {
      if (!selectedProduct && !originalConceptId) {
        return true;
      } else if (
        originalConceptId &&
        !isOriginalConceptActive(originalConceptId, activeConceptIds)
      ) {
        return true;
      }
    }
    return false;
  };
  const getLockDescription = () => {
    if (!canEdit) {
      return lockDescription;
    }

    if (mode === 'update') {
      if (staleModeOn && !partialUpdateMode) {
        return 'Update disabled to prevent stale data. Please click reload to get the latest before updating.';
      }
      return 'Update disabled: product is partially saved or the form was opened without an existing product.';
    }

    return 'Submitting ...';
  };

  // A layout effect, not a passive one, because this reset must happen BEFORE the effects that
  // apply a loaded product - and those are declared above this, so as a passive effect it would
  // run last and wipe what they just wrote. See MedicationAuthoring for the full reasoning.
  useLayoutEffect(() => {
    handleClear();
  }, [handleClear]);

  if (
    isLoading ||
    manualLoading ||
    isFetching ||
    isTicketProductLoading ||
    isTicketProductFetching ||
    loadingPreview
  ) {
    return <ProductLoader message="Loading Product details" />;
  }

  if (isPending) {
    return (
      <ProductLoader
        message={
          isProductUpdate
            ? 'Previewing update product'
            : 'Previewing new product'
        }
      />
    );
  }

  if (isSchemaLoading || isUiSchemaLoading) {
    return <ProductLoader message="Loading Schema" />;
  }

  const formContext = {
    onChange: (newFormData: any) => {
      setFormData(newFormData);
    },
    formData,
    uiSchema,
    errorSchema,
    snowStormFormData,
    mode,
    task,
    brandedProductNamePrefill,
  };

  const onError = (errors: any) => {
    const newErrorSchema = buildErrorSchema(errors);
    setErrorSchema(newErrorSchema);
    setFormErrors(errors);
  };

  return (
    <Paper sx={{ bgcolor: '#fff', borderRadius: 2, boxShadow: 1 }}>
      <Box m={2} p={2}>
        <Container data-testid="product-creation-grid">
          {staleModeOn &&
            isOriginalConceptActive(originalConceptId, activeConceptIds) && (
              <Alert
                severity="warning"
                sx={{
                  mb: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={async () => {
                      if (originalConceptId) {
                        setManualLoading(true);
                        try {
                          await refetchWithParam(originalConceptId);
                          setStaleModeOn(false);
                        } catch (error) {
                          showError(error.message);
                        } finally {
                          setManualLoading(false);
                        }
                      }
                    }}
                  >
                    Reload
                  </Button>
                }
              >
                Data loaded from the author’s saved action - useful for review
                but may be stale. Reload from terminology for the latest data to
                perform a product update.
              </Alert>
            )}
          {staleModeOn &&
            !isOriginalConceptActive(originalConceptId, activeConceptIds) && (
              <Alert
                severity="warning"
                variant="outlined"
                sx={{
                  mb: 2,
                }}
              >
                Data loaded from the author’s saved action — useful for review,
                but it may be outdated. Reload option is unavailable because the
                original concept could not be found or is inactive; therefore,
                the update action has been disabled.
              </Alert>
            )}
          <ErrorDisplay errors={formErrors} />
          <Form
            ref={formRef}
            schema={schema}
            uiSchema={uiSchema}
            formData={formData}
            formContext={formContext}
            onChange={handleChange}
            onSubmit={handleFormSubmit}
            onError={onError}
            fields={{
              AutoCompleteField,
              ExternalIdentifiers,
            }}
            templates={{
              ArrayFieldTemplate: CustomArrayFieldTemplate,
              ObjectFieldTemplate: MuiGridTemplate,
            }}
            validator={formValidator}
            widgets={{
              OneOfArrayWidget,
              TextWidget: CustomTextFieldWidget,
              brandedProductNameWidget: BrandedProductNameWidget,
            }}
            disabled={isPending}
            noHtml5Validate={true}
            showErrorList={false}
            omitExtraData={true}
          >
            <Box
              sx={{
                mt: 2,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 2,
              }}
            >
              <Button
                variant="outlined"
                color="secondary"
                onClick={handleClear}
                disabled={isPending}
              >
                Clear
              </Button>
              <DraftSubmitPanel isDirty={isDirty} saveDraft={saveDraft} />
              <Box>
                <UnableToEditTooltip
                  canEdit={!(!selectedProduct && !originalConceptId)}
                  lockDescription={
                    'Update disabled: product is partially saved or the form was opened without an existing product.'
                  }
                >
                  <FormControlLabel
                    control={
                      <Switch
                        checked={mode === 'update'}
                        onChange={(_, checked) =>
                          setMode(checked ? 'update' : 'create')
                        }
                        color="primary"
                        disabled={!selectedProduct && !originalConceptId}
                        data-testid="update-mode-switch"
                      />
                    }
                    label="Update Mode"
                  />
                </UnableToEditTooltip>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                <UnableToEditTooltip
                  canEdit={
                    canEdit && !mutation.isPending && !isProductUpdateDisabled()
                  }
                  lockDescription={getLockDescription()}
                >
                  <Button
                    data-testid="preview-btn"
                    type="submit"
                    variant="contained"
                    color={mode === 'create' ? 'primary' : 'warning'}
                    sx={mode === 'update' ? { color: '#000' } : {}}
                    disabled={
                      mutation.isPending ||
                      isProductUpdateDisabled() ||
                      !canEdit
                    }
                    onClick={() => {
                      setIsProductUpdate(mode === 'update');
                    }}
                  >
                    {isPending
                      ? 'Submitting...'
                      : mode === 'create'
                        ? 'Create New Product'
                        : 'Update Existing Product'}
                  </Button>
                </UnableToEditTooltip>
              </Box>
            </Box>
            {mode === 'update' && (
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  mt: 2,
                  mb: 2,
                }}
              >
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    color: '#000',
                    fontWeight: 500,
                  }}
                >
                  <WarningIcon sx={{ color: '#ed6c02', mr: 1 }} />
                  Updating existing product &nbsp;
                  <strong style={{ color: '#ed6c02' }}>
                    {selectedProduct?.pt.term}
                  </strong>
                  .
                </span>
              </Box>
            )}
          </Form>
          <ProductPartialSaveModal
            packageDetails={formData}
            originalPackageDetails={initialFormData}
            originalConceptId={selectedProduct?.id ?? originalConceptId}
            handleClose={handleSaveToggleModal}
            open={saveModalOpen}
            ticket={ticket}
            existingProductId={ticketProductId}
            actionType={
              mode === 'update' ? ProductAction.UPDATE : ProductAction.CREATE
            }
          />
          <ProductPreviewManageModal
            open={createModalOpen}
            handleClose={handleToggleCreateModal}
            productCreationDetails={productSaveDetails}
            branch={task.branchPath}
            ticket={ticket}
            productType={ProductType.device}
            isProductUpdate={isProductUpdate}
          />
        </Container>
      </Box>
    </Paper>
  );
}

interface UseCalculateProductArguments {
  formData: any;
  initialFormData: any;
  ticket: Ticket;
  toggleModalOpen: () => void;
  task: Task;
  isProductUpdate: boolean;
  selectedProduct: Concept | ValueSetExpansionContains | null;
  setProductPreviewDetails: (details: DevicePackageDetails | undefined) => void;
  setProductSaveDetails: (details: ProductSaveDetails | undefined) => void;
  originalConceptId: string | undefined;
  ticketProductId?: number | null;
}

export function useCalculateProduct() {
  const mutation = useMutation({
    mutationFn: async ({
      formData,
      initialFormData,
      ticket,
      task,
      isProductUpdate,
      selectedProduct,
      setProductPreviewDetails,
      setProductSaveDetails,
      originalConceptId,
      ticketProductId,
    }: UseCalculateProductArguments) => {
      let productSummary;
      const originalConcept = selectedProduct
        ? selectedProduct.id
        : originalConceptId;

      if (isProductUpdate) {
        productSummary = await productService.previewUpdateDeviceProduct(
          formData,
          originalConcept,
          task.branchPath,
        );
      } else {
        productSummary = await productService.previewNewDeviceProduct(
          formData,
          task.branchPath,
        );
      }

      const productSaveDetails: ProductSaveDetails = {
        type: isProductUpdate
          ? ProductActionType.update
          : ProductActionType.create,
        productSummary,
        packageDetails: formData as DevicePackageDetails,
        ticketId: ticket.id,
        ticketProductId: ticketProductId || null,
        nameOverride: null,
        originalConceptId: originalConcept,
        originalPackageDetails: initialFormData as DevicePackageDetails,
      };

      setProductPreviewDetails(formData);
      setProductSaveDetails(productSaveDetails);

      return productSaveDetails;
    },
    onSuccess: (_, variables) => {
      variables.toggleModalOpen();
    },
  });
  return mutation;
}

export const useSchemaQuery = (branchPath: string) => {
  return useQuery({
    queryKey: ['device-schema', branchPath],
    queryFn: () => ConfigService.fetchDeviceSchemaData(branchPath),
    enabled: !!branchPath,
  });
};

export const useUiSchemaQuery = (branchPath: string) => {
  return useQuery({
    queryKey: ['device-uiSchema', branchPath],
    queryFn: () => ConfigService.fetchDeviceUiSchemaData(branchPath),
    enabled: !!branchPath,
  });
};

interface ProductQueryProps {
  productId: string | null | undefined;
  task: Task;
  setFunction?: ({}) => void;
  disabled?: boolean;
}

const fetchProductDataFn = async ({ productId, task }: ProductQueryProps) => {
  if (!productId) return null;
  return await productService.fetchDevice(productId || '', task.branchPath);
};

export const useProductQuery = ({
  productId,
  task,
  setFunction,
  disabled,
}: ProductQueryProps) => {
  const queryKey = ['product', productId, task?.branchPath];
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const data = await fetchProductDataFn({ productId, task });
      if (setFunction && data) setFunction(data);
      return data;
    },
    enabled: !!productId && !!task?.branchPath && !disabled,
  });
  const refetchWithParam = async (productId: string | null) => {
    const data = await fetchProductDataFn({
      productId,
      task,
    });
    if (setFunction && data) setFunction(data);
    return data;
  };

  return { ...query, refetchWithParam };
};

export default DeviceAuthoring;
