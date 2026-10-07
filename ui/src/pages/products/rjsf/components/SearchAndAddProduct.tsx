import React, { useState, useEffect } from 'react';

import { Button, Box, Typography, CircularProgress } from '@mui/material';
import EclAutocomplete from './EclAutocomplete';
import { ConceptMini } from '../../../../types/concept.ts';
import {
  MedicationProductQuantity,
  ProductAddDetails,
} from '../../../../types/product.ts';
import productService from '../../../../api/ProductService.ts';
import useTaskByKey from '../../../../hooks/useTaskByKey.tsx';
import ProductService from '../../../../api/ProductService.ts';
import BaseModalFooter from '../../../../components/modal/BaseModalFooter.tsx';
import BaseModal from '../../../../components/modal/BaseModal.tsx';
import BaseModalBody from '../../../../components/modal/BaseModalBody.tsx';
import BaseModalHeader from '../../../../components/modal/BaseModalHeader.tsx';
import { useDefaultUnit } from '../../../../hooks/api/useInitializeConcepts.tsx';
import { FieldProps } from '@rjsf/utils';

interface SearchAndAddProductProps extends FieldProps {
  open: boolean;
  onClose: () => void;
  onAddProduct: (product: ProductAddDetails) => void;
  uiSchema: any;
}

const SearchAndAddProduct: React.FC<SearchAndAddProductProps> = ({
  idSchema,
  name,
  open,
  onClose,
  onAddProduct,
  uiSchema,
}) => {
  const [selectedProduct, setSelectedProduct] = useState<ConceptMini | null>(
    null,
  );
  const [productDetails, setProductDetails] =
    useState<ProductAddDetails | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const task = useTaskByKey();
  const ecl = uiSchema?.['ui:options']?.searchAndAddProduct.ecl;
  const isPackage = uiSchema?.['ui:options']?.searchAndAddProduct.package;
  const type = uiSchema?.['ui:options']?.searchAndAddProduct.type;
  const productTitle = isPackage ? 'Package' : 'Product';
  const { defaultUnit } = useDefaultUnit(task?.branchPath as string);

  // Fetch product details when a product is selected
  useEffect(() => {
    const getDetails = async () => {
      // Guard on conceptId, not just selectedProduct: a selection whose conceptId is undefined
      // otherwise interpolated the string "undefined" into the product-fetch URL, 500ing the
      // Long path-param conversion server-side (SNOMIO-4C).
      if (selectedProduct?.conceptId) {
        setLoading(true);
        setError('');
        try {
          let productDetails;

          if (type === 'device') {
            const deviceDetails = await productService.fetchDeviceProduct(
              selectedProduct.conceptId,
              task?.branchPath as string,
            );
            productDetails = {
              productDetails: deviceDetails,
              value: 1,
              unit: defaultUnit,
            };
          } else if (type === 'medication') {
            if (isPackage) {
              const medicationPackageDetails =
                await ProductService.fetchMedication(
                  selectedProduct.conceptId,
                  task?.branchPath as string,
                );
              productDetails = {
                packageDetails: medicationPackageDetails,
                value: 1,
                unit: defaultUnit,
              };
            } else {
              const medicationProductDetails =
                await productService.fetchMedicationProduct(
                  selectedProduct.conceptId,
                  task?.branchPath as string,
                );
              productDetails = {
                productDetails: medicationProductDetails,
                value: 1,
                unit: defaultUnit,
              };
            }
          }

          setProductDetails(productDetails);
        } catch (err) {
          setError('Failed to fetch product details');
          setProductDetails(null);
        } finally {
          setLoading(false);
        }
      } else {
        setProductDetails(null);
      }
    };

    getDetails();
  }, [selectedProduct, type, task?.branchPath]);

  // Handle adding the product
  const handleAdd = () => {
    if (productDetails) {
      onAddProduct(productDetails);
      handleClose();
    }
  };

  // Reset and close the modal
  const handleClose = () => {
    setSelectedProduct(null);
    setProductDetails(null);
    setError('');
    onClose();
  };

  return (
    <BaseModal open={open} handleClose={handleClose}>
      <BaseModalHeader title={`Add ${productTitle}`} />
      <BaseModalBody sx={{ width: '600px' }}>
        <Box width={500} data-testid="search-and-add-modal">
          {task?.branchPath && (
            <EclAutocomplete
              idSchema={idSchema}
              name={name}
              value={selectedProduct}
              onChange={(conceptMini: ConceptMini | null) =>
                setSelectedProduct(conceptMini)
              }
              ecl={ecl}
              branch={task?.branchPath}
              showDefaultOptions={false}
              isDisabled={false}
              title={`Search and Add ${productTitle}`}
              errorMessage={error}
            />
          )}

          {loading && <CircularProgress size={24} sx={{ mt: 2 }} />}
          {productDetails && !loading && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2">
                <strong>{`${productTitle} Name:`}</strong>{' '}
                {productDetails.productName?.pt?.term}
              </Typography>
              <Typography variant="body2">
                <strong>ConceptId:</strong>{' '}
                {productDetails.productName?.conceptId}
              </Typography>
            </Box>
          )}
          {error && !loading && (
            <Typography color="error" sx={{ mt: 2 }}>
              {error}
            </Typography>
          )}
        </Box>
      </BaseModalBody>
      <BaseModalFooter
        startChildren={<></>}
        endChildren={
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              variant="contained"
              color="primary"
              onClick={handleAdd}
              disabled={!productDetails || loading}
              data-testid="search-and-add-btn"
              size="small"
            >
              Add
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleClose}
              disabled={loading}
            >
              Cancel
            </Button>
          </Box>
        }
      />
    </BaseModal>
  );
};

export default SearchAndAddProduct;
