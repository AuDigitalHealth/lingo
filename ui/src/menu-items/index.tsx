// project import
import tasks from './tasks';
import tickets from './tickets';

import eclRefset from './eclRefset';
import releaseValidation from './releaseValidation';

// types
import { NavItemType } from '../types/menu';
import products from './products.tsx';

// ==============================|| MENU ITEMS ||============================== //

const menuItems: { items: NavItemType[] } = {
  items: [tasks, tickets, products, eclRefset, releaseValidation],
};

export default menuItems;
