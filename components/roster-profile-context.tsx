import { PropsWithChildren, createContext, useCallback, useContext, useMemo, useState } from 'react';

import { PickedDeviceImage } from '@/utils/device-gallery';
import { RosterAnalysisResult } from '@/utils/roster-analysis';
import { RosterProfileDetail } from '@/utils/roster-profile';

export type LatestRosterProfile = {
  analysis: RosterAnalysisResult;
  detail: RosterProfileDetail;
  screenshots: PickedDeviceImage[];
};

type RosterProfileContextValue = {
  clearLatestRosterProfile: () => void;
  latestRosterProfile: LatestRosterProfile | null;
  setLatestRosterProfile: (profile: LatestRosterProfile | null) => void;
};

const RosterProfileContext = createContext<RosterProfileContextValue | null>(null);

export function RosterProfileProvider({ children }: PropsWithChildren) {
  const [latestRosterProfile, setLatestRosterProfileState] = useState<LatestRosterProfile | null>(null);

  const setLatestRosterProfile = useCallback((profile: LatestRosterProfile | null) => {
    setLatestRosterProfileState(profile);
  }, []);

  const clearLatestRosterProfile = useCallback(() => {
    setLatestRosterProfileState(null);
  }, []);

  const value = useMemo<RosterProfileContextValue>(
    () => ({
      clearLatestRosterProfile,
      latestRosterProfile,
      setLatestRosterProfile,
    }),
    [clearLatestRosterProfile, latestRosterProfile, setLatestRosterProfile]
  );

  return <RosterProfileContext.Provider value={value}>{children}</RosterProfileContext.Provider>;
}

export function useRosterProfile() {
  const context = useContext(RosterProfileContext);

  if (!context) {
    throw new Error('useRosterProfile must be used inside RosterProfileProvider');
  }

  return context;
}
