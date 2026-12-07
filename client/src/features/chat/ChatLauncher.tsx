import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import type { RootState } from '../../store';
import { CHAT_TEXT } from './chatLabels';
import { useChatScreens } from './chatScreens';
import { useChat } from './useChat';
import { OPEN_CHAT_EVENT } from './openChat';
import styles from './Chat.module.css';

const ChatPanel = lazy(() => import('./ChatPanel'));

type Role = 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';

/** The button and panel for one signed-in account (remounted per account and role, so nothing leaks between them). */
const ChatRoot: React.FC<{ userId: string; role: Role }> = ({ userId, role }) => {
  const chat = useChat(userId);
  const screens = useChatScreens(userId, role, chat);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  // "Get help" buttons elsewhere (e.g. after a failed payment) open the panel.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, show);
  }, []);
  // The venue page has a booking bar at the bottom on phones: sit above it.
  const raised = /^\/turfs\/[^/]+/.test(pathname);

  // Always shown: the menu needs no AI, so it works even when the AI is off.
  return (
    <>
      {!open && (
        <button type="button" className={`${styles.launcher} ${raised ? styles.launcherRaised : ''}`} onClick={() => setOpen(true)}
          aria-label={CHAT_TEXT.open} title={CHAT_TEXT.open}>
          <Sparkles size={22} />
          {chat.sending && <span className={styles.launcherDot} aria-hidden="true" />}
        </button>
      )}
      {open && (
        <Suspense fallback={null}>
          <ChatPanel chat={chat} screens={screens} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
};

/** The assistant, on every page for signed-in accounts. */
const ChatLauncher: React.FC = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  if (!user) return null;
  return <ChatRoot key={`${user.id}:${user.role}`} userId={user.id} role={user.role} />;
};

export default ChatLauncher;
