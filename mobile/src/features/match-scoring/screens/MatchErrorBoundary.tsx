import React from 'react';
import { router, type ErrorBoundaryProps } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { Button, EmptyState, Screen } from '../../../components/ui';

/**
 * Shown instead of a crash if a match screen hits an unexpected error. Every ball is
 * already saved, so trying again reopens the match where it was.
 */
export function MatchErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Screen edges={['top', 'bottom']}>
      <EmptyState
        icon={TriangleAlert}
        title="Something went wrong"
        message="Your match is saved on this phone. Try again to pick up where you left off."
        action={<>
          <Button title="Try again" onPress={() => { void retry(); }} />
          <Button title="Back to my bookings" variant="ghost" onPress={() => router.replace('/account')} style={{ marginTop: 8 }} />
        </>}
      />
    </Screen>
  );
}

/** The same for someone watching a match: nothing of theirs is at stake. */
export function WatchErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Screen edges={['top', 'bottom']}>
      <EmptyState
        icon={TriangleAlert}
        title="Something went wrong"
        message="This match could not be shown. Try again, or check the code."
        action={<>
          <Button title="Try again" onPress={() => { void retry(); }} />
          <Button title="Enter another code" variant="ghost" onPress={() => router.replace('/watch')} style={{ marginTop: 8 }} />
        </>}
      />
    </Screen>
  );
}
