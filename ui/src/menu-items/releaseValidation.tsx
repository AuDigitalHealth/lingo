import { NavItemType } from '../types/menu';
import { FormattedMessage } from 'react-intl';
import RvfIcon from '../components/icons/RvfIcon';

/**
 * Release validation: the daily RVF build.
 *
 * <p>A page of its own rather than a header icon. The header carries indicators about whether
 * Lingo can do its job; this is a place you go to read what a build found, which is navigation.
 *
 * <p>The failure count is attached live in the navigation component - a menu definition is static,
 * and this number changes every night.
 */
const releaseValidation: NavItemType = {
  id: 'release-validation',
  title: <FormattedMessage id="Release Validation" />,

  type: 'group',
  children: [
    {
      id: 'release-validation',
      title: <FormattedMessage id="RVF Daily Build" />,
      type: 'item',
      url: '/dashboard/release-validation',
      // Drawn rather than a Material Symbol: a checklist of passes and failures with the gear
      // that ran them, which the symbol set has no equivalent for.
      icon: RvfIcon,
      tooltip: 'RVF Daily Build',
    },
  ],
};

export default releaseValidation;
