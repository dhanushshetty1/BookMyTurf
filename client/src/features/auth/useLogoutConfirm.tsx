import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import ConfirmationModal from '../../components/common/ConfirmationModal/ConfirmationModal';
import { logout } from './authSlice';

/**
 * Logging out asks first, then lands on Home with a short "You're logged out" note (players,
 * owners and admins alike). `askLogout` opens the question; render `logoutDialog` once.
 */
export function useLogoutConfirm(beforeAsk?: () => void) {
  const [open, setOpen] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const askLogout = () => { beforeAsk?.(); setOpen(true); };
  const confirm = () => {
    setOpen(false);
    dispatch(logout());
    navigate('/', { replace: true, state: { loggedOut: true } });
  };

  const logoutDialog = (
    <ConfirmationModal
      isOpen={open}
      title="Log out?"
      message="You can log in again any time. Your bookings stay safe in your account."
      confirmLabel="Log out"
      cancelLabel="Stay logged in"
      onConfirm={confirm}
      onCancel={() => setOpen(false)}
    />
  );

  return { askLogout, logoutDialog };
}
