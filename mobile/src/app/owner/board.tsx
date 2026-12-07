import React from 'react';
import { Redirect } from 'expo-router';
import { DayBoard } from '../../components/owner/DayBoard';
import { useAppSelector } from '../../store';

/** The owner's day board (every court, hour by hour), opened from Today. */
export default function OwnerBoardScreen() {
  const user = useAppSelector((s) => s.auth.user);
  if (!user || user.role !== 'OWNER') return <Redirect href="/" />;
  return <DayBoard />;
}
