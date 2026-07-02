import { IUser, McpSettings } from '../types/index.js';
import { UserContextService } from './userContextService.js';

export class DataService {
  filterData(data: any[], user?: IUser): any[] {
    // Use passed user parameter if available, otherwise fall back to context
    const currentUser = user || UserContextService.getInstance().getCurrentUser();
    if (!currentUser || currentUser.isAdmin) {
      return data;
    } else {
      return data.filter((item) => {
        if (item.owner === (currentUser?.id ?? currentUser?.username)) return true;
        if (item.visibility === 'public') return true;
        return false;
      });
    }
  }

  filterSettings(settings: McpSettings, user?: IUser): McpSettings {
    // Use passed user parameter if available, otherwise fall back to context
    const currentUser = user || UserContextService.getInstance().getCurrentUser();
    if (!currentUser || currentUser.isAdmin) {
      return { ...settings };
    } else {
      return { ...settings };
    }
  }

  mergeSettings(all: McpSettings, newSettings: McpSettings, user?: IUser): McpSettings {
    // Use passed user parameter if available, otherwise fall back to context
    const currentUser = user || UserContextService.getInstance().getCurrentUser();
    if (!currentUser || currentUser.isAdmin) {
      const result = { ...all };
      result.mcpServers = newSettings.mcpServers;
      result.users = newSettings.users;
      result.systemConfig = newSettings.systemConfig;
      result.groups = newSettings.groups;
      return result;
    } else {
      return JSON.parse(JSON.stringify(all));
    }
  }

  getPermissions(user: IUser): string[] {
    if (user && user.isAdmin) {
      return ['*', 'x'];
    } else {
      return [''];
    }
  }
}
