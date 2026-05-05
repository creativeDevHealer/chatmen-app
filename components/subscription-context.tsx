import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { useSession } from '@/components/session-context';
import {
  BillingSubscription,
  getBillingSubscription,
  getRevenueCatConfigurationError,
  getRevenueCatOfferingOptions,
  hasBillingAccess,
  isNativeSubscriptionPlatform,
  purchaseRevenueCatPackage,
  refreshRevenueCatSubscription,
  resetRevenueCatCustomer,
  restoreRevenueCatSubscription,
  shouldRefreshRevenueCatSubscription,
  simulateAndroidSubscribe,
  SubscriptionOfferingOptions,
} from '@/utils/subscriptions';

type SubscriptionContextValue = {
  annualPackage: PurchasesPackage | null;
  configurationError: string | null;
  error: string | null;
  hasActiveSubscription: boolean;
  isPurchasing: boolean;
  isReady: boolean;
  isRefreshing: boolean;
  isRestoring: boolean;
  weeklyPackage: PurchasesPackage | null;
  refresh: () => Promise<void>;
  requiresSubscription: boolean;
  restorePurchases: () => Promise<void>;
  subscription: BillingSubscription | null;
  subscribe: (selectedPackage: PurchasesPackage) => Promise<void>;
};

const emptyOfferingOptions: SubscriptionOfferingOptions = {
  annual: null,
  current: null,
  weekly: null,
};

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: PropsWithChildren) {
  const { profile, user } = useSession();
  const [isHydrated, setIsHydrated] = useState(false);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [offerings, setOfferings] = useState<SubscriptionOfferingOptions>(emptyOfferingOptions);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const activeRequestId = useRef(0);

  const configurationError = getRevenueCatConfigurationError();
  const userEmail = profile?.email ?? user?.email ?? null;

  const loadState = useCallback(
    async (forceRefresh: boolean) => {
      if (!user) {
        activeRequestId.current += 1;
        setSubscription(null);
        setOfferings(emptyOfferingOptions);
        setError(null);
        setResolvedUserId(null);
        setIsHydrated(true);
        await resetRevenueCatCustomer();
        return;
      }

      const requestId = activeRequestId.current + 1;
      activeRequestId.current = requestId;
      setError(null);

      try {
        const [subscriptionRow, nextOfferings] = await Promise.all([
          getBillingSubscription(user.id),
          getRevenueCatOfferingOptions(user.id, userEmail).catch(() => emptyOfferingOptions),
        ]);

        if (requestId !== activeRequestId.current) {
          return;
        }

        setOfferings(nextOfferings);

        if (subscriptionRow) {
          setSubscription(subscriptionRow);
          setResolvedUserId(user.id);
          setIsHydrated(true);
          setIsRefreshing(false);
        }

        if (
          isNativeSubscriptionPlatform() &&
          !configurationError &&
          forceRefresh &&
          shouldRefreshRevenueCatSubscription(subscriptionRow)
        ) {
          try {
            const refreshedSubscription = await refreshRevenueCatSubscription(user.id, userEmail);

            if (requestId !== activeRequestId.current) {
              return;
            }

            setSubscription(refreshedSubscription);
            setResolvedUserId(user.id);
          } catch (nextError) {
            if (requestId !== activeRequestId.current) {
              return;
            }

            if (!subscriptionRow) {
              setError(
                nextError instanceof Error
                  ? nextError.message
                  : 'Unable to refresh subscription status.'
              );
              setSubscription(null);
              setResolvedUserId(user.id);
              setIsHydrated(true);
            }
          }
        } else if (!subscriptionRow) {
          setSubscription(null);
          setResolvedUserId(user.id);
          setIsHydrated(true);
        }
      } catch (nextError) {
        if (requestId !== activeRequestId.current) {
          return;
        }

        setOfferings(emptyOfferingOptions);
        setSubscription(null);
        setError(
          nextError instanceof Error ? nextError.message : 'Unable to load subscription status.'
        );
        setResolvedUserId(user.id);
      } finally {
        if (requestId === activeRequestId.current) {
          setIsHydrated(true);
          setIsRefreshing(false);
        }
      }
    },
    [configurationError, user, userEmail]
  );

  useEffect(() => {
    setResolvedUserId(null);
    setIsHydrated(false);
    void loadState(true);
  }, [loadState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active' && user) {
        setIsRefreshing(true);
        void loadState(true);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [loadState, user]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadState(true);
  }, [loadState]);

  const subscribe = useCallback(
    async (selectedPackage: PurchasesPackage) => {
      if (!user) {
        throw new Error('Sign in to continue.');
      }

      setIsPurchasing(true);
      setError(null);

      try {
        // Android-only Play Console review bypass. The simulate function
        // returns null unless ANDROID_SIMULATE_SUBSCRIBE_KEY is set on the
        // Supabase project; in that case we skip RevenueCat entirely and
        // grant a simulated active subscription so reviewers can exercise
        // the post-paywall flow without a real Google Play purchase.
        if (Platform.OS === 'android') {
          const simulated = await simulateAndroidSubscribe();
          if (simulated) {
            setSubscription(simulated);
            setResolvedUserId(user.id);
            setIsHydrated(true);
            return;
          }
        }

        const nextSubscription = await purchaseRevenueCatPackage(
          user.id,
          selectedPackage,
          userEmail
        );
        setSubscription(nextSubscription);
        setResolvedUserId(user.id);
        setIsHydrated(true);
      } catch (nextError) {
        const message =
          nextError instanceof Error ? nextError.message : 'Unable to complete your purchase.';
        setError(message);
        throw nextError;
      } finally {
        setIsPurchasing(false);
      }
    },
    [user, userEmail]
  );

  const restorePurchases = useCallback(async () => {
    if (!user) {
      throw new Error('Sign in to continue.');
    }

    setIsRestoring(true);
    setError(null);

    try {
      const nextSubscription = await restoreRevenueCatSubscription(user.id, userEmail);
      setSubscription(nextSubscription);
      setResolvedUserId(user.id);
      setIsHydrated(true);
    } catch (nextError) {
      const message =
        nextError instanceof Error
          ? nextError.message
          : 'Unable to restore your purchases right now.';
      setError(message);
      throw nextError;
    } finally {
      setIsRestoring(false);
    }
  }, [user, userEmail]);

  const isReady = isHydrated && resolvedUserId === (user?.id ?? null);
  const hasActiveSubscription = hasBillingAccess(subscription);
  const requiresSubscription = isReady && Boolean(user) && !hasActiveSubscription;

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      annualPackage: offerings.annual,
      configurationError,
      error,
      hasActiveSubscription,
      isPurchasing,
      isReady,
      isRefreshing,
      isRestoring,
      weeklyPackage: offerings.weekly,
      refresh,
      requiresSubscription,
      restorePurchases,
      subscription,
      subscribe,
    }),
    [
      configurationError,
      error,
      hasActiveSubscription,
      isPurchasing,
      isReady,
      isRefreshing,
      isRestoring,
      offerings.annual,
      offerings.weekly,
      refresh,
      requiresSubscription,
      restorePurchases,
      subscription,
      subscribe,
    ]
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);

  if (!context) {
    throw new Error('useSubscription must be used inside SubscriptionProvider');
  }

  return context;
}
