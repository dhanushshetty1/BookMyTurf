import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ConfirmDialog } from '../ui';
import { haptics } from '../../lib/haptics';
import { noteLoggedOut } from '../../lib/loggedOutNote';
import { logout, useAppDispatch } from '../../store';

/**
 * Logging out asks first, then lands on Home with a short "You're logged out" note (players,
 * owners and admins alike). Same as the website. `askLogout` opens the question; render
 * `logoutDialog` once on the screen.
 */
export function useLogoutConfirm() {
  const [open, setOpen] = useState(false);
  const dispatch = useAppDispatch();
  const router = useRouter();

  const askLogout = () => setOpen(true);
  const confirm = () => {
    setOpen(false);
    haptics.select();
    noteLoggedOut();
    dispatch(logout());
    router.replace('/');
  };

  const logoutDialog = (
    <ConfirmDialog
      visible={open}
      destructive={false}
      title="Log out?"
      message="You can log in again any time. Your bookings stay safe in your account."
      confirmLabel="Log out"
      cancelLabel="Stay logged in"
      onCancel={() => setOpen(false)}
      onConfirm={confirm}
    />
  );

  return { askLogout, logoutDialog };
}
