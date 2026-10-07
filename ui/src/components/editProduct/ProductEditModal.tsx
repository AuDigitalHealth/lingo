import {
  Button,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import BaseModal from '../modal/BaseModal';
import BaseModalBody from '../modal/BaseModalBody';

import BaseModalHeader from '../modal/BaseModalHeader';
import {
  Acceptability,
  CaseSignificance,
  caseSignificanceDisplay,
  DefinitionType,
  Description,
  Product,
} from '../../types/concept.ts';
import { Box, Stack } from '@mui/system';
import {
  FieldLabelRequired,
  InnerBoxSmall,
} from '../../pages/products/components/style/ProductBoxes.tsx';
import {
  createDefaultDescription,
  findDefaultLangRefset,
  isAcceptabilityReadOnly,
  isActiveToggleDisabled,
  isDescriptionContentReadOnly,
  isInternationalModule,
  isPreferredTerm,
  sortDescriptions,
} from '../../utils/helpers/conceptUtils.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  Control,
  Controller,
  FieldArrayWithId,
  useController,
  useFieldArray,
  useForm,
  UseFormGetValues,
  UseFormSetValue,
  useFormState,
  UseFormWatch,
  useWatch,
} from 'react-hook-form';
import { ProductUpdateRequest } from '../../types/product.ts';

import { useUpdateProduct } from '../../hooks/api/products/useUpdateProduct.tsx';
import { Ticket } from '../../types/tickets/ticket.ts';
import { useTheme } from '@mui/material/styles';

import { getSearchConceptsByEclOptions } from '../../hooks/api/useInitializeConcepts.tsx';
import { generateEclFromBinding } from '../../utils/helpers/EclUtils.ts';
import { useFieldBindings } from '../../hooks/api/useInitializeConfig.tsx';
import { useQueryClient } from '@tanstack/react-query';
import {
  extractSemanticTag,
  removeDescriptionSemanticTag,
} from '../../utils/helpers/ProductPreviewUtils.ts';
import { AxiosError } from 'axios';
import { SnowstormError } from '../../types/ErrorHandler.ts';
import { useSearchConceptByIdNoCache } from '../../hooks/api/products/useSearchConcept.tsx';
import { cloneDeep, isEqual } from 'lodash';
import { Add, AutoFixHigh, Delete, Lock } from '@mui/icons-material';
import useAvailableProjects from '../../hooks/api/useInitializeProjects.tsx';
import useApplicationConfigStore from '../../stores/ApplicationConfigStore.ts';
import { LanguageRefset } from '../../types/Project.ts';
import ConfirmationModal from '../../themes/overrides/ConfirmationModal.tsx';
import Loading from '../Loading.tsx';
import { enqueueSnackbar } from 'notistack';
import { yupResolver } from '@hookform/resolvers/yup';
import { productUpdateValidationSchema } from '../../types/productValidations.ts';
import WarningModal from '../../themes/overrides/WarningModal.tsx';
import { deepClone } from '@mui/x-data-grid/utils/utils';
import { ExistingDescriptionsSection } from './ExistingDescriptionsSection.tsx';
import useProjectLangRefsets from '../../hooks/api/products/useProjectLangRefsets.tsx';
import { normalizeWhitespace } from '../../types/productValidationUtils.ts';
import { useProjectFromUrlTaskPath } from '../../hooks/useProjectFromUrlPath.tsx';
import { useAllSynonymConfigurations } from '../../hooks/api/tickets/useUpdateSynonymConfiguration.tsx';
import { resolvePreferredTermMaxLength } from '../../utils/helpers/FieldBindingUtils.ts';

const typeMap: Record<DefinitionType, string> = {
  [DefinitionType.FSN]: '900000000000003001',
  [DefinitionType.SYNONYM]: '900000000000013009',
};

interface ProductEditModalProps {
  open: boolean;
  handleClose: () => void;
  product: Product;
  keepMounted: boolean;
  branch: string;
  ticket: Ticket;
  isCtpp: boolean;
  sevenBoxConceptId?: string;
}

export default function ProductEditModal({
  open,
  handleClose,
  keepMounted,
  product,
  branch,
  ticket,
  isCtpp,
  sevenBoxConceptId,
}: ProductEditModalProps) {
  const closeHandle = () => {
    handleClose();
  };

  return (
    <>
      {open && (
        <BaseModal
          open={open}
          handleClose={closeHandle}
          keepMounted={keepMounted}
          sx={{ width: '80%' }}
        >
          <BaseModalHeader title={'Edit Terms'} />
          <BaseModalBody>
            <EditConceptBody
              product={product}
              branch={branch}
              handleClose={handleClose}
              ticket={ticket}
              isCtpp={isCtpp}
              sevenBoxConceptId={sevenBoxConceptId}
            />
          </BaseModalBody>
        </BaseModal>
      )}
    </>
  );
}
interface EditConceptBodyProps {
  product: Product;
  branch: string;
  handleClose: () => void;
  ticket: Ticket;
  isCtpp: boolean;
  sevenBoxConceptId?: string;
}

function EditConceptBody({
  product,
  branch,
  handleClose,
  ticket,
  isCtpp,
  sevenBoxConceptId,
}: EditConceptBodyProps) {
  const { data, isFetching } = useSearchConceptByIdNoCache(
    product.conceptId,
    branch,
  );

  const { data: projects } = useAvailableProjects();
  const { applicationConfig } = useApplicationConfigStore();

  const defaultSemanticTag = extractSemanticTag(
    data?.descriptions.find(desc => {
      return desc.type === 'FSN' && desc.active === true;
    })?.term,
  );

  const project = useProjectFromUrlTaskPath();

  const [displayRetiredDescriptions, setDisplayRetiredDescriptions] =
    useState(false);

  const [ctppModalOpen, setCtppModalOpen] = useState(false);
  const [semanticTagWarningModalOpen, setSemanticTagWarningModalOpen] =
    useState(false);

  const langRefsets = useProjectLangRefsets({ project: project });

  const descriptions = useMemo(() => {
    const existingDescriptions = data?.descriptions ? data.descriptions : [];
    return existingDescriptions;
  }, [data?.descriptions]);

  const defaultLangRefset = findDefaultLangRefset(langRefsets);
  const langRefsetCode = defaultLangRefset?.en;

  const sortedDescriptions = useMemo(() => {
    if (!descriptions) return [];

    return sortDescriptions(descriptions, defaultLangRefset);
  }, [descriptions, defaultLangRefset]);

  const sortedDescriptionsWithoutSemanticTags = useMemo(() => {
    return sortedDescriptions.map(desc => {
      return removeDescriptionSemanticTag(desc);
    });
  }, [sortedDescriptions]);

  const { fieldBindings } = useFieldBindings(branch);

  const ctppSearchEcl = generateEclFromBinding(fieldBindings, 'product.search');
  const [storedSemanticTag, setStoredSemanticTag] = useState<string>();

  const ptMaxLength = resolvePreferredTermMaxLength(
    fieldBindings,
    langRefsetCode,
  );

  const defaultValues = useMemo(() => {
    return {
      ticketId: ticket.id,
      descriptionUpdate: {
        descriptions: descriptions,
      },
    } as ProductUpdateRequest;
  }, [ticket, descriptions]);

  const {
    handleSubmit,
    control,
    setError,
    reset,
    getValues,
    setValue,
    trigger,
    watch,
  } = useForm<ProductUpdateRequest>({
    mode: 'all',
    reValidateMode: 'onChange',
    criteriaMode: 'all',
    defaultValues,
    resolver: yupResolver(productUpdateValidationSchema),
    context: { ptMaxLength, langRefsetCode },
  });

  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (name?.includes('term')) return;
      void trigger();
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line
  }, [trigger]);

  const { fields, append } = useFieldArray({
    control,
    name: 'descriptionUpdate.descriptions',
  });

  useEffect(() => {
    if (fields.length === 0 && sortedDescriptions.length > 0) {
      setValue('descriptionUpdate.descriptions', sortedDescriptions);
    }
  }, [sortedDescriptions, setValue, fields.length]);

  useEffect(() => {
    const currentDescriptions = getValues('descriptionUpdate.descriptions');
    if (
      sortedDescriptionsWithoutSemanticTags.length > 0 &&
      !isEqual(currentDescriptions, sortedDescriptionsWithoutSemanticTags)
    ) {
      reset({
        ...defaultValues,
        descriptionUpdate: {
          ...defaultValues.descriptionUpdate,
          descriptions: sortedDescriptionsWithoutSemanticTags,
        },
      });
    }
    // eslint-disable-next-line
  }, [sortedDescriptionsWithoutSemanticTags, reset, getValues]);

  const theme = useTheme();
  const updateProductMutation = useUpdateProduct();

  const { isPending, data: updateProductDescriptionData } =
    updateProductMutation;

  const isUpdating = isPending;

  useEffect(() => {
    if (!isUpdating && updateProductDescriptionData) {
      reset();
      handleClose();
    }
  }, [reset, handleClose, isUpdating, updateProductDescriptionData]);

  const formSubmissionData = useRef<ProductUpdateRequest | null>(null);

  const onSubmit = (data: ProductUpdateRequest) => {
    let shouldReturn = false;
    if (!isCtpp) {
      setCtppModalOpen(true);
      formSubmissionData.current = data;
      shouldReturn = true;
    }

    if (defaultSemanticTag) {
      const clonedDescriptions = deepClone(
        data.descriptionUpdate?.descriptions,
      ) as Description[];

      const withReattached = processDescriptionsWithSemanticTags(
        clonedDescriptions,
        descriptions,
        defaultSemanticTag,
      );

      const fsn = withReattached?.find(description => {
        return description.type === 'FSN' && description.active === true;
      });
      if (fsn) {
        const newSemanticTag = extractSemanticTag(fsn.term);

        if (newSemanticTag && newSemanticTag !== defaultSemanticTag) {
          setStoredSemanticTag(newSemanticTag);
          setSemanticTagWarningModalOpen(true);
          formSubmissionData.current = data;
          shouldReturn = true;
        }
      }
    }

    if (shouldReturn) return;

    void updateProduct(data);
  };

  const queryClient = useQueryClient();

  const sendUpdateProductRequest = (request: ProductUpdateRequest) => {
    const productId = product.conceptId;
    request.conceptId = productId;
    updateProductMutation.mutate(
      {
        productUpdateRequest: cloneDeep(request),
        productId: sevenBoxConceptId as string,
        branch: branch,
      },
      {
        onSuccess: () => {
          const bulkQueryKey = ['ticket-bulk-product-actions', `${ticket.id}`];
          const queryKey = getSearchConceptsByEclOptions(
            descriptions.find(d => d.type === 'FSN')?.term as string,
            ctppSearchEcl,
            branch,
            false,
            undefined,
            true,
          ).queryKey;
          void queryClient.invalidateQueries({ queryKey: queryKey });

          const queryKeyConceptModel = `concept-model-${branch}-${sevenBoxConceptId}`;

          void queryClient.refetchQueries({
            queryKey: [queryKeyConceptModel],
            exact: true,
          });
          enqueueSnackbar('Product edited successfully.', {
            variant: 'success',
          });
          formSubmissionData.current = null;
          void queryClient.invalidateQueries({ queryKey: bulkQueryKey });
        },
      },
    );
  };

  /**
   * Handling sequential call. Snowstorm is throwing error simultaneously updating artg id and product descriptions
   * @param data
   */
  const updateProduct = (data: ProductUpdateRequest) => {
    const newFsnIndex = data.descriptionUpdate?.descriptions?.findIndex(
      description => {
        return description.type === 'FSN' && description.active === true;
      },
    );

    const readOnlyLangRefsetsIds = langRefsets
      .filter(langRefset => {
        return langRefset.readOnly === 'true';
      })
      .map(langRefset => langRefset.en);

    // remove the "NOT ACCEPTABLE"
    data.descriptionUpdate.descriptions?.forEach(description => {
      if (description.acceptabilityMap) {
        Object.keys(description.acceptabilityMap).forEach(key => {
          if (
            readOnlyLangRefsetsIds.includes(key) &&
            description.acceptabilityMap &&
            description.acceptabilityMap[key] === 'NOT ACCEPTABLE'
          ) {
            delete description.acceptabilityMap[key];
          }
        });
      }
    });

    if (data.descriptionUpdate) {
      data.descriptionUpdate.descriptions = processDescriptionsWithSemanticTags(
        data.descriptionUpdate?.descriptions,
        sortedDescriptions,
        defaultSemanticTag,
      );
    }

    if (data.descriptionUpdate) {
      data.descriptionUpdate.descriptions =
        data.descriptionUpdate.descriptions?.map(desc => {
          return removeNotAcceptable(desc);
        });

      data.descriptionUpdate.descriptions =
        data.descriptionUpdate.descriptions?.map(desc => {
          return adjustTypeIds(desc);
        });
    }

    const anyDescriptionModified = !isEqual(
      sortedDescriptions,
      data.descriptionUpdate?.descriptions,
    );

    try {
      if (anyDescriptionModified) {
        sendUpdateProductRequest(data);
      }
    } catch (error) {
      const err = error as AxiosError<SnowstormError>;
      if (
        err.response?.data.detail.includes(
          'already exists. Cannot create a new concept with the same name.',
        )
      ) {
        setError(`descriptionUpdate.descriptions.${newFsnIndex}.term`, {
          type: 'manual',
          message: 'This name already exists!',
        });
      }
    }
  };

  const resetAndClose = () => {
    reset(defaultValues);

    handleClose();
  };

  const toggleDisplayRetiredDescriptions = () => {
    setDisplayRetiredDescriptions(!displayRetiredDescriptions);
  };

  const handleAddDescription = () => {
    const tempDescription = createDefaultDescription(
      product.conceptId,
      '900000000000013009',
      defaultLangRefset?.en,
    );

    tempDescription.acceptabilityMap = langRefsets.reduce(
      (acc, langRefset) => {
        acc[langRefset.en] = 'NOT ACCEPTABLE' as Acceptability; // Use langRefset.en as the key
        return acc;
      },
      {} as Record<string, Acceptability>,
    );
    append(tempDescription);
  };

  const handleDeleteDescription = (index: number) => {
    const updatedDescriptions = getValues('descriptionUpdate.descriptions');
    if (updatedDescriptions) {
      updatedDescriptions.splice(index, 1);
      setValue('descriptionUpdate.descriptions', updatedDescriptions, {
        shouldDirty: true,
      });
    }
  };

  const handleCloseModal = () => {
    setCtppModalOpen(false);
    setSemanticTagWarningModalOpen(false);
  };

  const handleConfirmAction = () => {
    setCtppModalOpen(false);
    const dataToSubmit = formSubmissionData.current;
    if (dataToSubmit && !semanticTagWarningModalOpen) {
      void updateProduct(dataToSubmit);
    }
  };

  const handleCloseSemanticTagWarningModal = () => {
    setCtppModalOpen(false);
    setSemanticTagWarningModalOpen(false);
  };

  const handleConfirmSemanticTagWarning = () => {
    setSemanticTagWarningModalOpen(false);
    const dataToSubmit = formSubmissionData.current;
    if (dataToSubmit && !ctppModalOpen) {
      void updateProduct(dataToSubmit);
    }
  };

  return (
    <>
      <Box
        sx={{
          width: '100%',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Grid
          container
          direction="row"
          spacing={3}
          paddingTop={2}
          paddingBottom={3}
          alignItems="start"
        >
          {/* Main Content */}
          <Grid item xs={12}>
            <Grid container spacing={2} sx={{ width: '100%' }} paddingLeft={2}>
              {/* Wrapper for Left and Right Sections */}
              <Grid
                item
                container
                xs={12}
                sx={{
                  display: 'flex',
                  alignItems: 'stretch', // Ensures both sections stretch equally
                }}
              >
                <Grid
                  item
                  xs={6}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {/* Left Section */}
                  <ExistingDescriptionsSection
                    displayRetiredDescriptions={displayRetiredDescriptions}
                    isFetching={isFetching}
                    descriptions={sortedDescriptions}
                    isCtpp={isCtpp}
                    dialects={langRefsets}
                    title={'Existing'}
                    product={product}
                    branch={branch}
                    displayMode="input"
                    showBorder
                    hideNonDefiningProperties={true}
                  />
                </Grid>
                <Grid
                  item
                  xs={6}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    paddingLeft: 1,
                    position: 'relative',
                  }}
                >
                  <Typography variant="h6" marginBottom={1}>
                    New
                  </Typography>
                  <Box
                    border={0.1}
                    borderColor="grey.200"
                    padding={2}
                    sx={{
                      height: '100%',
                      width: '100%',
                      flexGrow: 1,
                    }}
                  >
                    <form
                      onSubmit={event => void handleSubmit(onSubmit)(event)}
                    >
                      <ConfirmationModal
                        keepMounted={true}
                        open={ctppModalOpen}
                        content={
                          'Any Changes to the FSN or PT will not cascade to any other products that use this concept. Is that okay?'
                        }
                        handleClose={handleCloseModal}
                        title={'Confirm Change'}
                        action={'Confirm'}
                        handleAction={handleConfirmAction}
                      />
                      <WarningModal
                        open={semanticTagWarningModalOpen && !ctppModalOpen}
                        handleClose={handleCloseSemanticTagWarningModal}
                        handleAction={handleConfirmSemanticTagWarning}
                        action={'Ignore Warning'}
                        content={`The Semantic entered is not a valid semantic tag for this concept type. You have entered: ${storedSemanticTag} the original for this concept is ${defaultSemanticTag}. This may occur if the fsn ends with text inside of '()' to fix this, please enter at the end of the the fsn text field the desired semantic tag in '()'`}
                      />
                      <RightSection
                        branch={branch}
                        product={product}
                        isFetching={isFetching}
                        fields={fields}
                        displayRetiredDescriptions={displayRetiredDescriptions}
                        sortedDescriptions={sortedDescriptions}
                        sortedDescriptionsWithoutSemanticTags={
                          sortedDescriptionsWithoutSemanticTags
                        }
                        handleDeleteDescription={handleDeleteDescription}
                        isUpdating={isUpdating}
                        langRefsets={langRefsets}
                        control={control}
                        handleAddDescription={handleAddDescription}
                        setValue={setValue}
                        getValues={getValues}
                        watch={watch}
                      />
                      <ActionButton
                        control={control}
                        resetAndClose={resetAndClose}
                        isSubmitting={isUpdating}
                        toggleDisplayRetiredDescriptions={
                          toggleDisplayRetiredDescriptions
                        }
                        displayRetiredDescriptions={displayRetiredDescriptions}
                      />
                    </form>
                  </Box>
                </Grid>
              </Grid>
            </Grid>
          </Grid>

          {/* Buttons - Positioned at the Right Bottom */}
        </Grid>
      </Box>
    </>
  );
}

interface RightSectionProps {
  branch: string;
  product: Product;
  isFetching: boolean;
  fields: FieldArrayWithId<
    ProductUpdateRequest,
    'descriptionUpdate.descriptions',
    'id'
  >[];
  displayRetiredDescriptions: boolean;
  sortedDescriptions: Description[];
  sortedDescriptionsWithoutSemanticTags: Description[];
  handleDeleteDescription: (index: number) => void;
  isUpdating: boolean;
  langRefsets: LanguageRefset[];
  control: Control<ProductUpdateRequest>;
  handleAddDescription: React.MouseEventHandler<HTMLButtonElement> | undefined;
  setValue: UseFormSetValue<ProductUpdateRequest>;
  getValues: UseFormGetValues<ProductUpdateRequest>;
  watch: UseFormWatch<ProductUpdateRequest>;
}

// Update RightSection component
function RightSection({
  branch,
  product,
  isFetching,
  fields,
  displayRetiredDescriptions,
  sortedDescriptions,
  sortedDescriptionsWithoutSemanticTags,
  handleDeleteDescription,
  isUpdating,
  langRefsets,
  control,
  handleAddDescription,
  setValue,
  getValues,
  watch,
}: RightSectionProps) {
  const { synonymConfigurations } = useAllSynonymConfigurations(); // You'll need to import this hook
  const defaultLangRefset = findDefaultLangRefset(langRefsets);

  // Function to perform substitutions on a term
  const performSubstitutions = (term: string | undefined): string | null => {
    if (!term || !synonymConfigurations || synonymConfigurations.length === 0) {
      return null;
    }

    let result = term;
    let hasChanged = false;

    // Apply all synonym configurations
    for (const config of synonymConfigurations) {
      const regex = new RegExp(config.searchString, 'g');
      const newResult = result.replace(regex, config.replacementString);
      if (newResult !== result) {
        hasChanged = true;
        result = newResult;
      }
    }

    return hasChanged ? result : null;
  };

  // Function to calculate what synonym would be generated
  const calculateGeneratedSynonym = (): string | null => {
    // Find FSN and PT
    const fsnIndex = fields.findIndex(
      (field, idx) =>
        sortedDescriptionsWithoutSemanticTags[idx]?.type === 'FSN' &&
        sortedDescriptionsWithoutSemanticTags[idx]?.active,
    );

    const ptIndex = fields.findIndex((field, idx) => {
      const desc = sortedDescriptionsWithoutSemanticTags[idx];
      return (
        desc?.type === 'SYNONYM' &&
        desc?.active &&
        isPreferredTerm(desc, defaultLangRefset)
      );
    });

    if (fsnIndex === -1 && ptIndex === -1) {
      return null;
    }

    const fsn =
      fsnIndex !== -1
        ? getValues(`descriptionUpdate.descriptions.${fsnIndex}.term`)
        : undefined;
    const pt =
      ptIndex !== -1
        ? getValues(`descriptionUpdate.descriptions.${ptIndex}.term`)
        : undefined;

    const substitutedFSN = performSubstitutions(fsn);
    const substitutedPT = performSubstitutions(pt);

    let synonymToAdd: string | null = null;

    // Apply the rules from the comment
    if (substitutedFSN && substitutedPT) {
      // Both FSN and PT have substitutions - use PT
      synonymToAdd = substitutedPT;
    } else if (substitutedFSN) {
      // Only FSN has substitution
      synonymToAdd = substitutedFSN;
    } else if (substitutedPT) {
      // Only PT has substitution
      synonymToAdd = substitutedPT;
    }

    return synonymToAdd;
  };

  // Check if the generated synonym already exists
  const generatedSynonymExists = (): boolean => {
    const synonymToAdd = calculateGeneratedSynonym();
    if (!synonymToAdd) return false;

    const currentDescriptions = getValues('descriptionUpdate.descriptions');
    return currentDescriptions.some(
      (desc: Description) =>
        desc.term?.trim().toLowerCase() === synonymToAdd.trim().toLowerCase() &&
        desc.active,
    );
  };

  // Function to generate synonym based on rules
  const handleGenerateSynonym = () => {
    const synonymToAdd = calculateGeneratedSynonym();

    if (!synonymToAdd) {
      enqueueSnackbar('No substitutions found - synonym not generated', {
        variant: 'info',
      });
      return;
    }

    // Check if synonym already exists
    if (generatedSynonymExists()) {
      enqueueSnackbar('This synonym already exists', {
        variant: 'warning',
      });
      return;
    }

    // Create the synonym
    const tempDescription = createDefaultDescription(
      product.conceptId,
      '900000000000013009',
      defaultLangRefset?.en,
    );

    tempDescription.acceptabilityMap = langRefsets.reduce(
      (acc, langRefset) => {
        acc[langRefset.en] = 'NOT ACCEPTABLE' as Acceptability;
        return acc;
      },
      {} as Record<string, Acceptability>,
    );

    tempDescription.term = synonymToAdd;

    // Use the append function from the parent
    const currentDescriptions = getValues('descriptionUpdate.descriptions');
    setValue(
      'descriptionUpdate.descriptions',
      [...currentDescriptions, tempDescription],
      {
        shouldDirty: true,
      },
    );

    enqueueSnackbar('Synonym generated successfully', {
      variant: 'success',
    });
  };

  return (
    <>
      <InnerBoxSmall component="fieldset">
        <FieldLabelRequired>FSN</FieldLabelRequired>
        {isFetching && <Loading />}
        {!isFetching &&
          fields.map((field, index) => {
            return (
              <FieldDescriptions
                key={index}
                displayRetiredDescriptions={displayRetiredDescriptions}
                field={field}
                sortedDescriptionsWithSemanticTag={sortedDescriptions}
                sortedDescriptionsWithoutSemanticTag={
                  sortedDescriptionsWithoutSemanticTags
                }
                index={index}
                handleDeleteDescription={handleDeleteDescription}
                langRefsets={langRefsets}
                control={control}
                disabled={isUpdating}
                setValue={setValue}
              />
            );
          })}
      </InnerBoxSmall>
      <Stack direction="row" spacing={1} alignItems="center">
        <IconButton
          onClick={handleAddDescription}
          aria-label="add description"
          disabled={isUpdating}
        >
          <Add />
        </IconButton>
        <IconButton
          onClick={handleGenerateSynonym}
          aria-label="generate synonym"
          disabled={isUpdating || generatedSynonymExists()}
          color="primary"
        >
          <AutoFixHigh />
        </IconButton>
      </Stack>
    </>
  );
}

interface ActionButtonProps {
  control: Control<ProductUpdateRequest>;
  resetAndClose: () => void;
  isSubmitting: boolean;
  toggleDisplayRetiredDescriptions: () => void;
  displayRetiredDescriptions: boolean;
}

function ActionButton({
  control,
  resetAndClose,
  isSubmitting,
  toggleDisplayRetiredDescriptions,
  displayRetiredDescriptions,
}: ActionButtonProps) {
  const { dirtyFields, errors } = useFormState({ control });
  const hasErrors = Object.keys(errors).length > 0;
  const isDirty = Object.keys(dirtyFields).length > 0;

  const isButtonDisabled = () => isSubmitting || !isDirty || hasErrors;

  return (
    <Grid
      item
      xs={12}
      sx={{
        display: 'flex',
        justifyContent: 'flex-end',
        paddingTop: 2,
        marginLeft: -2,
      }}
    >
      <Stack direction="row" spacing={2}>
        <FormControlLabel
          control={
            <Switch
              color="primary"
              checked={displayRetiredDescriptions}
              onChange={() => {
                toggleDisplayRetiredDescriptions();
              }}
              disabled={isSubmitting}
            />
          }
          label="Display Retired Descriptions"
          labelPlacement="start"
          sx={{
            '& .MuiSwitch-root': {
              padding: 0,
            },
          }}
        />
        <Button
          variant="contained"
          type="button"
          color="error"
          data-testid={'edit-product-cancel-btn'}
          onClick={() => {
            resetAndClose();
          }}
          disabled={isSubmitting}
          sx={{
            '&.Mui-disabled': {
              color: '#696969',
            },
          }}
        >
          Cancel
        </Button>

        <Button
          variant="contained"
          type="submit"
          color="primary"
          disabled={isButtonDisabled()}
          data-testid={'edit-product-btn'}
          sx={{
            '&.Mui-disabled': {
              color: '#696969',
            },
          }}
        >
          {isSubmitting ? 'Updating...' : 'Update'}
        </Button>
      </Stack>
    </Grid>
  );
}

interface FieldDescriptionsProps {
  displayRetiredDescriptions: boolean;
  sortedDescriptionsWithoutSemanticTag: Description[];
  sortedDescriptionsWithSemanticTag: Description[];
  index: number;
  handleDeleteDescription: (index: number) => void;
  langRefsets: LanguageRefset[];
  field: FieldArrayWithId<
    ProductUpdateRequest,
    'descriptionUpdate.descriptions',
    'id'
  >;
  control: Control<ProductUpdateRequest>;
  disabled: boolean;
  setValue: UseFormSetValue<ProductUpdateRequest>;
}
const FieldDescriptions = ({
  displayRetiredDescriptions,
  sortedDescriptionsWithoutSemanticTag,
  sortedDescriptionsWithSemanticTag,
  index,
  handleDeleteDescription,
  langRefsets,
  field,
  control,
  disabled,
  setValue,
}: FieldDescriptionsProps) => {
  const description = sortedDescriptionsWithoutSemanticTag[index] as
    | Description
    | undefined;
  const descriptionWithSemanticTag = sortedDescriptionsWithSemanticTag[
    index
  ] as Description | undefined;

  const isActive = useWatch({
    control,
    name: `descriptionUpdate.descriptions.${index}.active`,
    defaultValue: description?.active ?? true,
  });

  const containsSemanticTag =
    descriptionWithSemanticTag?.type === DefinitionType.FSN
      ? extractSemanticTag(descriptionWithSemanticTag?.term)
          ?.trim()
          .toLocaleLowerCase()
      : undefined;

  const defaultLangRefset = findDefaultLangRefset(langRefsets);
  const descriptionType = sortedDescriptionsWithoutSemanticTag[index]?.type;
  const isPreferred = isPreferredTerm(
    sortedDescriptionsWithoutSemanticTag[index],
    defaultLangRefset,
  );
  const label =
    descriptionType === 'FSN'
      ? 'FSN'
      : isPreferred
        ? 'Preferred Term'
        : 'Synonym';

  const isFsnOrPreferred = descriptionType === 'FSN' || isPreferred;

  if (!displayRetiredDescriptions && description && !description.active) {
    return <></>;
  }

  // Editability is decided per description from its own module (not the concept's):
  // International-module descriptions are read-only, an author's own-module
  // descriptions stay editable. The active toggle is locked only when an active
  // International description would be inactivated; reactivation stays allowed.
  const isContentReadOnly = isDescriptionContentReadOnly(
    description,
    disabled,
    isActive,
  );

  const isReleased = description?.released;

  const caseSensitivityEnabled = false;

  return (
    <>
      <Grid container spacing={1} key={field.id} alignItems="center">
        <Grid item xs={12} md={2}>
          <Controller
            name={`descriptionUpdate.descriptions.${index}.type`}
            control={control}
            render={({ field: controllerField, fieldState }) => {
              return (
                <FormControl
                  fullWidth
                  margin="dense"
                  size="small"
                  error={!!fieldState.error}
                >
                  <InputLabel>Type</InputLabel>
                  <Select
                    {...controllerField}
                    margin="dense"
                    disabled={
                      description?.descriptionId !== undefined ||
                      isContentReadOnly
                    }
                  >
                    {['FSN', 'SYNONYM'].map((value: string) => (
                      <MenuItem key={value} value={value}>
                        {value}
                      </MenuItem>
                    ))}
                  </Select>
                  {fieldState.error && (
                    <FormHelperText>{fieldState.error.message}</FormHelperText>
                  )}
                </FormControl>
              );
            }}
          />
        </Grid>
        <Grid item xs={12} md={caseSensitivityEnabled ? 4.5 : 7}>
          {isInternationalModule(description?.moduleId) && (
            <Chip
              icon={<Lock fontSize="small" />}
              label="SNOMED International – read-only"
              size="small"
              variant="outlined"
              color="default"
              sx={{ mb: 0.5 }}
            />
          )}
          <Controller
            name={`descriptionUpdate.descriptions.${index}.active`}
            control={control}
            render={({ field: controllerField }) => {
              return (
                <Switch
                  {...controllerField}
                  disabled={isActiveToggleDisabled(description, disabled)}
                  checked={controllerField.value}
                  onChange={e => {
                    const newActiveState = e.target.checked;
                    controllerField.onChange(newActiveState);

                    // If switched to inactive, update all acceptability values to NOT ACCEPTABLE
                    if (!newActiveState) {
                      // Get all dialect entries from langRefsets
                      langRefsets.forEach(dialect => {
                        // Update each acceptability value to NOT ACCEPTABLE
                        const fieldName =
                          `descriptionUpdate.descriptions.${index}.acceptabilityMap.${dialect.en}` as 'descriptionUpdate.descriptions.${index}.acceptabilityMap.${dialect.en}';

                        setValue(fieldName, 'NOT ACCEPTABLE');
                      });
                    }
                  }}
                  color="primary"
                  size="small"
                />
              );
            }}
          />
          <DescriptionTextInput
            control={control}
            index={index}
            label={label}
            isDisabled={isContentReadOnly}
            isReleased={isReleased || false}
            isFsnOrPreferred={isFsnOrPreferred}
            descriptions={sortedDescriptionsWithoutSemanticTag}
          />
          {/* Display Semantic Tag if available */}
          {containsSemanticTag && (
            <Typography
              variant="caption"
              color="textSecondary"
              style={{ marginTop: '4px' }}
            >
              Semantic Tag: {containsSemanticTag}
            </Typography>
          )}
        </Grid>

        <Grid item xs={12} md={3}>
          <Grid container direction="column" spacing={1}>
            {langRefsets.map(dialect => {
              return (
                <Grid item key={dialect.dialectName}>
                  <Controller
                    name={`descriptionUpdate.descriptions.${index}.acceptabilityMap.${dialect.en}`}
                    control={control}
                    defaultValue={
                      sortedDescriptionsWithoutSemanticTag[index]
                        ?.acceptabilityMap?.[dialect.en] ||
                      ('NOT ACCEPTABLE' as Acceptability)
                    }
                    render={({ field: controllerField, fieldState }) => {
                      return (
                        <>
                          <FormControl
                            fullWidth
                            margin="dense"
                            size="small"
                            error={!!fieldState.error}
                          >
                            <InputLabel>{dialect.dialectName}</InputLabel>
                            <Select
                              {...controllerField}
                              disabled={isAcceptabilityReadOnly(
                                dialect,
                                description,
                                disabled,
                              )}
                              error={!!fieldState.error}
                            >
                              {['PREFERRED', 'ACCEPTABLE'].map(
                                (value: string) => (
                                  <MenuItem key={value} value={value}>
                                    {value}
                                  </MenuItem>
                                ),
                              )}
                              <MenuItem value={'NOT ACCEPTABLE'}>
                                NOT ACCEPTABLE
                              </MenuItem>
                            </Select>
                            {fieldState.error && (
                              <FormHelperText>
                                {fieldState.error.message}
                              </FormHelperText>
                            )}
                          </FormControl>
                        </>
                      );
                    }}
                  />
                </Grid>
              );
            })}
          </Grid>
        </Grid>

        {caseSensitivityEnabled && (
          <Grid item xs={12} md={1.5}>
            <FormControl fullWidth margin="dense" size="small">
              <InputLabel>Case Sensitivity</InputLabel>
              <Controller
                name={`descriptionUpdate.descriptions.${index}.caseSignificance`}
                control={control}
                render={({ field: controllerField }) => (
                  <Select {...controllerField} disabled={isContentReadOnly}>
                    {Object.values(CaseSignificance).map(value => (
                      <MenuItem key={value} value={value}>
                        {caseSignificanceDisplay[value]}
                      </MenuItem>
                    ))}
                  </Select>
                )}
              />
            </FormControl>
          </Grid>
        )}
        {/* Add Delete Button for New Descriptions */}
        {description?.descriptionId === undefined && (
          <Grid item xs={12} md={1}>
            <IconButton
              disabled={disabled}
              onClick={() => handleDeleteDescription(index)}
              color="error"
            >
              <Delete />
            </IconButton>
          </Grid>
        )}
        {/* Display UNRELEASED text if not released */}
        {!isReleased && (
          <Grid item xs={12} sx={{ padding: 0 }}>
            <Typography
              variant="caption"
              color="error.main"
              sx={{
                fontWeight: 'bold',
                display: 'block',
              }}
            >
              UNRELEASED
            </Typography>
          </Grid>
        )}
        <Divider sx={{ width: '100%', my: 1 }} />
      </Grid>
    </>
  );
};

function processDescriptionsWithSemanticTags(
  updatedDescriptions: Description[] | undefined,
  existingDescriptions: Description[],
  defaultSemanticTag: string | undefined,
): Description[] {
  if (!updatedDescriptions) return [];
  const existingDescriptionsMap = new Map(
    existingDescriptions.map(desc => [desc.descriptionId, desc]),
  );

  const returnVal = updatedDescriptions.map(updatedDesc => {
    updatedDesc.term = updatedDesc.term.trim();
    const existingDesc = existingDescriptionsMap.get(updatedDesc.descriptionId);

    const updatedTag = extractSemanticTag(updatedDesc.term);
    const existingTag = extractSemanticTag(existingDesc?.term);

    let newTerm = updatedDesc.term;

    if (
      updatedTag === undefined &&
      existingTag !== undefined &&
      updatedDesc.type === DefinitionType.FSN
    ) {
      // Updated description DOES NOT have a tag, but the old one DOES
      newTerm = `${updatedDesc.term.replace(/\s*\(.*?\)\s*$/, '').trim()} ${existingTag}`;
    } else if (updatedTag !== existingTag) {
      // Updated description HAS a tag, and it DIFFERS from the old one. OR Updated description has a tag and the old one doesn't
      // if the updated description has a tag, keep that one regardless of if the old one has one or not
      newTerm = updatedDesc.term;
    } else {
      // Updated description tag is the same as the existing tag, OR neither has a tag
      // if the updated description has no tag, but the old description has one, we should remove the old one
      if (!updatedTag && existingTag) {
        newTerm = updatedDesc.term.replace(/\s*\(.*?\)\s*$/, '').trim();
      } else {
        newTerm = updatedDesc.term;
      }
      // If this is the fsn, there is no existing description, this fsn has no descriptionId, and if there is a defaultSemanticTag, add it
      if (
        updatedDesc.type === 'FSN' &&
        !updatedDesc.descriptionId &&
        defaultSemanticTag
      ) {
        if (!updatedTag) {
          newTerm = `${updatedDesc.term} ${defaultSemanticTag}`;
        }
      }
    }

    return {
      ...updatedDesc,
      term: newTerm,
    };
  });
  return returnVal;
}

function removeNotAcceptable(desc: Description) {
  // Filter out entries where value is "NOT ACCEPTABLE"
  if (desc.acceptabilityMap) {
    desc.acceptabilityMap = Object.fromEntries(
      Object.entries(desc.acceptabilityMap).filter(
        ([_, value]) => value !== 'NOT ACCEPTABLE',
      ),
    );
  }

  return desc;
}

function adjustTypeIds(desc: Description): Description {
  return {
    ...desc,
    typeId: typeMap[desc.type],
  };
}

interface DescriptionTextInputProps {
  control: Control<ProductUpdateRequest>;
  index: number;
  label: string;
  isDisabled: boolean;
  isReleased: boolean;
  isFsnOrPreferred: boolean;
  descriptions: Description[];
}

const DescriptionTextInput = ({
  control,
  index,
  label,
  isDisabled,
  isReleased,
  isFsnOrPreferred,
  descriptions,
}: DescriptionTextInputProps) => {
  const { field, fieldState } = useController({
    name: `descriptionUpdate.descriptions.${index}.term`,
    control,
  });

  const initialValueRef = useRef(field.value);

  const hasChanged = field.value !== initialValueRef.current;

  const currentType = useWatch({
    control,
    name: `descriptionUpdate.descriptions.${index}.type`,
  });
  const currentLang = useWatch({
    control,
    name: `descriptionUpdate.descriptions.${index}.lang`,
  });

  // When the edited term matches an existing inactive (retired) description of the same type and
  // language on this concept, the update reactivates that description rather than retiring/editing
  // this one - so neither the "retire and replace" nor the "edit in place" message is accurate.
  const matchesRetiredDescription = useMemo(() => {
    const value = (field.value ?? '').trim();
    if (!value) return false;
    return descriptions.some(
      description =>
        description.active === false &&
        description.type === currentType &&
        description.lang === currentLang &&
        (description.term ?? '').trim() === value,
    );
  }, [descriptions, field.value, currentType, currentLang]);

  return (
    <>
      <TextField
        {...field}
        data-testid={`description-term-${index}`}
        label={`${label}`}
        fullWidth
        margin="dense"
        error={!!fieldState.error}
        helperText={fieldState.error?.message}
        multiline
        minRows={1}
        maxRows={4}
        disabled={isDisabled}
        onBlur={e => {
          const trimmed = normalizeWhitespace(e.target.value);
          field.onChange(trimmed);
        }}
      />
      {hasChanged && matchesRetiredDescription && (
        <FormHelperText sx={{ color: t => `${t.palette.warning.main}` }}>
          This term matches a retired description on this concept, which will be
          reactivated.
        </FormHelperText>
      )}
      {hasChanged && !matchesRetiredDescription && isReleased && (
        <FormHelperText sx={{ color: t => `${t.palette.warning.main}` }}>
          This change will retire this description and create a replacement.
        </FormHelperText>
      )}
      {hasChanged && !matchesRetiredDescription && !isReleased && (
        <FormHelperText sx={{ color: t => `${t.palette.warning.main}` }}>
          This change will <u>NOT</u> retire this description, instead it will
          be edited.
        </FormHelperText>
      )}
    </>
  );
};
