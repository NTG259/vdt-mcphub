import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { LogOut, User } from 'lucide-react';

interface UserProfileMenuProps {
  collapsed: boolean;
}

const UserProfileMenu: React.FC<UserProfileMenuProps> = ({ collapsed }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { auth, logout } = useAuth();

  const handleLogoutClick = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className={`flex items-center ${collapsed ? 'flex-col justify-center gap-1' : 'gap-2'}`}>
      <div
        className={`flex min-w-0 items-center rounded-md p-2 ${
          collapsed ? 'justify-center' : 'flex-1'
        }`}
        aria-label={auth.user?.username || t('auth.user')}
      >
        <div className="flex-shrink-0">
          <div className="w-5 h-5 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700">
            <User className="h-4 w-4 text-gray-700 dark:text-gray-300" />
          </div>
        </div>
        {!collapsed && (
          <div className="ml-3 min-w-0">
            <span className="block truncate text-sm font-medium text-gray-700 dark:text-gray-300">
              {auth.user?.username || t('auth.user')}
            </span>
          </div>
        )}
      </div>
      <button
        onClick={handleLogoutClick}
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
        aria-label={t('app.logout')}
        title={t('app.logout')}
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
};

export default UserProfileMenu;
