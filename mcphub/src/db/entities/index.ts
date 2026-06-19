import User from './User.js';
import Server from './Server.js';
import Group from './Group.js';
import SystemConfig from './SystemConfig.js';
import UserConfig from './UserConfig.js';
import BearerKey from './BearerKey.js';
import Activity from './Activity.js';
import BuiltinPrompt from './BuiltinPrompt.js';
import BuiltinResource from './BuiltinResource.js';

// Export all entities
export default [
  User,
  Server,
  Group,
  SystemConfig,
  UserConfig,
  BearerKey,
  Activity,
  BuiltinPrompt,
  BuiltinResource,
];

// Export individual entities for direct use
export {
  User,
  Server,
  Group,
  SystemConfig,
  UserConfig,
  BearerKey,
  Activity,
  BuiltinPrompt,
  BuiltinResource,
};
