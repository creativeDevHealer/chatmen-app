import { PropsWithChildren, createContext, useCallback, useContext, useEffect, useState } from 'react';

import { PersonaLabel } from '@/constants/mock-data';
import { syncChatmenKeyboardActivePersona } from '@/utils/chatmen-keyboard';
import { updateProfileActivePersona } from '@/utils/profiles';
import { useSession } from '@/components/session-context';

type PersonaContextValue = {
  activePersonaLabel: PersonaLabel | null;
  setActivePersonaLabel: (label: PersonaLabel | null) => Promise<void>;
};

const PersonaContext = createContext<PersonaContextValue | null>(null);

export function PersonaProvider({ children }: PropsWithChildren) {
  const { profile, user } = useSession();
  const [activePersonaLabel, setActivePersonaLabelState] = useState<PersonaLabel | null>(null);

  useEffect(() => {
    setActivePersonaLabelState((profile?.active_persona as PersonaLabel | null) ?? null);
  }, [profile?.active_persona]);

  useEffect(() => {
    void syncChatmenKeyboardActivePersona(activePersonaLabel).catch(() => {});
  }, [activePersonaLabel]);

  const setActivePersonaLabel = useCallback(
    async (label: PersonaLabel | null) => {
      setActivePersonaLabelState(label);

      if (!user) {
        return;
      }

      try {
        await updateProfileActivePersona(user.id, label);
      } catch {
        setActivePersonaLabelState((profile?.active_persona as PersonaLabel | null) ?? null);
      }
    },
    [profile?.active_persona, user]
  );

  return (
    <PersonaContext.Provider value={{ activePersonaLabel, setActivePersonaLabel }}>
      {children}
    </PersonaContext.Provider>
  );
}

export function usePersona() {
  const context = useContext(PersonaContext);

  if (!context) {
    throw new Error('usePersona must be used inside PersonaProvider');
  }

  return context;
}
