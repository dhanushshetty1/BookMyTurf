import React, { useEffect, useRef } from 'react';
import styles from './ConfirmationModal.module.css';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  showCheckbox?: boolean;
  checkboxLabel?: string;
  onCheckboxChange?: (checked: boolean) => void;
  /** Extra choices under the message (e.g. why a booking is being cancelled). */
  children?: React.ReactNode;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  showCheckbox = false,
  checkboxLabel = "Don't ask me again",
  onCheckboxChange,
  children
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Esc cancels. Focus starts on the safe choice (cancel), as some of these confirm cancellations.
  useEffect(() => {
    if (!isOpen) return undefined;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onCancel}>
      <div className={styles.modal} role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-message" onClick={e => e.stopPropagation()}>
        <h2 id="confirmation-title" className={styles.title}>{title}</h2>
        <p id="confirmation-message" className={styles.message}>{message}</p>
        {children}
        
        <div className={styles.footer}>
          {showCheckbox && (
            <label className={styles.checkboxWrapper}>
              <input 
                type="checkbox" 
                onChange={e => onCheckboxChange?.(e.target.checked)} 
              />
              <span>{checkboxLabel}</span>
            </label>
          )}
          
          <div className={styles.actions}>
            <button ref={cancelRef} type="button" className={styles.cancelBtn} onClick={onCancel}>
              {cancelLabel}
            </button>
            <button type="button" className={styles.confirmBtn} onClick={onConfirm}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationModal;
