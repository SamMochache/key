import React, {
  useCallback,
  useEffect,
  useState,
  createContext,
  useContext
} from 'react';
import type { Role } from '../lib/types';
import { translate, type Language, type TranslationKey } from '../lib/i18n';
import {
  clearTokens,
  getAccessToken,
  getCurrentUser,
  getMySchool,
  type CurrentUser,
  type School
} from '../lib/api';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
export type SchoolStatus = 'idle' | 'loading' | 'loaded' | 'unavailable' | 'error';

interface AppState {
  role: Role;
  user: CurrentUser | null;
  school: School | null;
  schoolStatus: SchoolStatus;
  authStatus: AuthStatus;
  refreshSession: () => Promise<void>;
  logout: () => void;
  dark: boolean;
  toggleDark: () => void;
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey, values?: Record<string, string | number>) => string;
}

const AppContext = createContext<AppState | null>(null);
const supportedRoles: Role[] = ['admin', 'platform_admin', 'teacher', 'parent', 'student'];

type PlatformAwareUser = CurrentUser & { platform_admin?: boolean };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = useState<Role>('student');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [schoolStatus, setSchoolStatus] = useState<SchoolStatus>('idle');
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [dark, setDark] = useState(false);
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      return localStorage.getItem('key-language') === 'ko' ? 'ko' : 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    try {
      localStorage.setItem('key-language', nextLanguage);
    } catch {
      // Language switching still works for this session if storage is unavailable.
    }
  }, []);

  const t = useCallback((key: TranslationKey, values?: Record<string, string | number>) => translate(language, key, values), [language]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [dark]);

  const refreshSession = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setSchool(null);
      setSchoolStatus('idle');
      setAuthStatus('unauthenticated');
      return;
    }

    setAuthStatus('loading');
    try {
      const currentUser = await getCurrentUser();
      const platformAwareUser = currentUser as PlatformAwareUser;
      const resolvedRole: Role = platformAwareUser.platform_admin ? 'platform_admin' : (currentUser.role as Role);

      if (!supportedRoles.includes(resolvedRole)) {
        throw new Error('This account does not have a supported application role.');
      }

      setUser(currentUser);
      setRole(resolvedRole);

      // Platform administrators intentionally have no school context. All
      // institution-scoped users carry school_id and resolve their own school.
      if (resolvedRole !== 'platform_admin' && currentUser.school_id) {
        setSchoolStatus('loading');
        try {
          const currentSchool = await getMySchool();
          setSchool(currentSchool);
          setSchoolStatus('loaded');
        } catch {
          setSchool(null);
          setSchoolStatus('error');
        }
      } else {
        setSchool(null);
        setSchoolStatus('unavailable');
      }

      setAuthStatus('authenticated');
    } catch (error) {
      clearTokens();
      setUser(null);
      setSchool(null);
      setSchoolStatus('idle');
      setAuthStatus('unauthenticated');
      throw error;
    }
  }, []);

  useEffect(() => {
    refreshSession().catch(() => undefined);
  }, [refreshSession]);

  // API requests can expire a session outside the initial bootstrap flow.
  // Keep the React auth state in sync when the shared refresh handler gives up.
  useEffect(() => {
    const handleSessionExpired = () => {
      setUser(null);
      setSchool(null);
      setSchoolStatus('idle');
      setAuthStatus('unauthenticated');
    };

    window.addEventListener('key:session-expired', handleSessionExpired);
    return () => window.removeEventListener('key:session-expired', handleSessionExpired);
  }, []);

  const logout = useCallback(() => {
    clearTokens();
    setUser(null);
    setSchool(null);
    setSchoolStatus('idle');
    setAuthStatus('unauthenticated');
  }, []);

  const toggleDark = useCallback(() => setDark((d) => !d), []);

  return (
    <AppContext.Provider value={{ role, user, school, schoolStatus, authStatus, refreshSession, logout, dark, toggleDark, language, setLanguage, t }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
