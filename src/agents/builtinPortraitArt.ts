/**
 * Distinct bundled portraits for the 18 built-in specialist, work and pal agents.
 * The phone assistant uses the base Shelly picture. Literal requires keep every file in all bundles.
 */
import type { ImageSourcePropType } from 'react-native';

export const BUILTIN_AGENT_PORTRAIT_ART: Readonly<Partial<Record<string, ImageSourcePropType>>> = {
  atlas: require('../assets/agents/atlas.png'),
  coder: require('../assets/agents/coder.png'),
  counselor: require('../assets/agents/counselor.png'),
  writer: require('../assets/agents/writer.png'),
  accountant: require('../assets/agents/accountant.png'),
  'paperwork-reader': require('../assets/agents/paperwork-reader.png'),
  'field-id': require('../assets/agents/field-id.png'),
  'repair-helper': require('../assets/agents/repair-helper.png'),
  'home-chef': require('../assets/agents/home-chef.png'),
  'game-master': require('../assets/agents/game-master.png'),
  'security-reviewer': require('../assets/agents/security-reviewer.png'),
  'product-manager': require('../assets/agents/product-manager.png'),
  'frontend-developer': require('../assets/agents/frontend-developer.png'),
  'growth-marketer': require('../assets/agents/growth-marketer.png'),
  friend: require('../assets/agents/friend.png'),
  'jock-boyfriend': require('../assets/agents/jock-boyfriend.png'),
  girlfriend: require('../assets/agents/girlfriend.png'),
  mentor: require('../assets/agents/mentor.png'),
};
