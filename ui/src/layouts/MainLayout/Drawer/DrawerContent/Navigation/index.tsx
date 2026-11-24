import { useLayoutEffect, useState } from 'react';

// material-ui
import { useTheme } from '@mui/material/styles';
import { Box, Typography, useMediaQuery } from '@mui/material';

// project import
import NavGroup from './NavGroup';
import menuItem from '../../../../../menu-items';

import useLayoutStore from '../../../../../stores/LayoutStore';
import useApplicationConfigStore from '../../../../../stores/ApplicationConfigStore';
import useConfig from '../../../../../hooks/useConfig';
import { HORIZONTAL_MAX_ITEM } from '../../../../../config';

// types
import { useRvfDailyDiff } from '../../../../../hooks/api/useRvfDailyDiff';
import { NavItemType } from '../../../../../types/menu';
import { MenuOrientation } from '../../../../../types/config';

// ==============================|| DRAWER CONTENT - NAVIGATION ||============================== //

const Navigation = () => {
  const theme = useTheme();

  const downLG = useMediaQuery(theme.breakpoints.down('lg'));

  const { menuOrientation } = useConfig();
  const { drawerOpen } = useLayoutStore();
  const rvf = useRvfDailyDiff();
  const { applicationConfig } = useApplicationConfigStore();
  const [selectedItems, setSelectedItems] = useState<string | undefined>('');
  const [selectedLevel, setSelectedLevel] = useState<number>(0);
  const [menuItems, setMenuItems] = useState<{ items: NavItemType[] }>({
    items: [],
  });

  // The failure count is attached here rather than in the menu definition, which is static while
  // this number changes every night. Always red: these are errors, and colouring them by whether
  // the build got worse overnight made eight failures look like a mild sort of eight failures.
  // How it compares with the previous run is on the page, where there is room to say it.
  //
  // Release Validation is dropped entirely where no validation server is set up. Either server
  // counts - the NCTS one or SNOMED International's - and the server decides, since the addresses
  // never reach the browser. Left in, the icon would open a page that can only ever be empty.
  // Absent while the configuration is still loading rather than false, so the item does not
  // appear and then vanish on a deployment that has one.
  useLayoutEffect(() => {
    const withRvfBadge = {
      ...menuItem,
      items: menuItem.items
        .filter(
          group =>
            group.id !== 'release-validation' ||
            applicationConfig?.rvfConfigured !== false,
        )
        .map(group =>
          group.id !== 'release-validation'
            ? group
            : {
                ...group,
                children: group.children?.map(child => ({
                  ...child,
                  chip: !rvf.current?.totalFailures
                    ? undefined
                    : {
                        label: String(rvf.current?.totalFailures),
                        color: 'error' as const,
                        size: 'small' as const,
                        variant: 'filled' as const,
                      },
                })),
              },
        ),
    };
    setMenuItems(withRvfBadge);
    // eslint-disable-next-line
  }, [menuItem, rvf.current?.totalFailures, applicationConfig?.rvfConfigured]);

  const isHorizontal =
    menuOrientation === MenuOrientation.HORIZONTAL && !downLG;

  const lastItem = isHorizontal ? HORIZONTAL_MAX_ITEM : null;
  let lastItemIndex = menuItems.items.length - 1;
  let remItems: NavItemType[] = [];
  let lastItemId: string;

  //  first it checks menu item is more than giving HORIZONTAL_MAX_ITEM after that get lastItemid by giving horizontal max
  // item and it sets horizontal menu by giving horizontal max item lastly slice menuItem from array and set into remItems

  if (lastItem && lastItem < menuItems.items.length) {
    lastItemId = menuItems.items[lastItem - 1].id!;
    lastItemIndex = lastItem - 1;
    remItems = menuItems.items
      .slice(lastItem - 1, menuItems.items.length)
      .map(item => ({
        title: item.title,
        elements: item.children,
        icon: item.icon,
      }));
  }

  const navGroups = menuItems.items.slice(0, lastItemIndex + 1).map(item => {
    switch (item.type) {
      case 'group':
        return (
          <NavGroup
            key={item.id}
            setSelectedItems={setSelectedItems}
            setSelectedLevel={setSelectedLevel}
            selectedLevel={selectedLevel}
            selectedItems={selectedItems}
            lastItem={lastItem!}
            remItems={remItems}
            lastItemId={lastItemId}
            item={item}
          />
        );
      default:
        return (
          <Typography key={item.id} variant="h6" color="error" align="center">
            Fix - Navigation Group
          </Typography>
        );
    }
  });
  return (
    <Box
      sx={{
        pt: drawerOpen ? (isHorizontal ? 0 : 2) : 0,
        '& > ul:first-of-type': { mt: 0 },
        display: isHorizontal ? { xs: 'block', lg: 'flex' } : 'block',
      }}
    >
      {navGroups}
    </Box>
  );
};

export default Navigation;
