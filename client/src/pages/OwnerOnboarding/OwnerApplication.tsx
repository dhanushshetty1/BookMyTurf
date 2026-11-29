import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Mail, MapPin, Phone, User } from 'lucide-react';
import { ownerOnboardingService } from '../../services/ownerOnboardingService';
import { phoneInputProps, sanitizePhoneInput } from '../../utils/phone';
import { apiErrorMessage } from '../../utils/apiError';
import styles from '../Login/Login.module.css';

export default function OwnerApplication() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', turfName: '', turfLocation: '', message: '' });
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setLoading(true); setError('');
    try {
      await ownerOnboardingService.apply({ ...form, message: form.message || undefined });
      setSubmitted(true);
    } catch (e: any) { setError(apiErrorMessage(e, 'We could not submit the application. Please try again.')); }
    finally { setLoading(false); }
  };

  return <div className={styles.container} data-theme="light"><section className={styles.authShell}><div className={styles.formPanel}><div className={`${styles.card} ${styles.registerCard}`}>
    <div className={styles.header}><span className={styles.formBadge}>Turf owner</span><h1 className={styles.title}>{submitted ? 'Application received' : 'Apply to manage your turf'}</h1><p className={styles.subtitle}>{submitted ? 'Our platform team will review your details. If approved, we will email you a secure account registration link.' : 'Tell us about yourself and your venue. This request does not create an account or grant access.'}</p></div>
    {error && <div className={styles.errorAlert} role="alert">{error}</div>}
    {submitted ? <p className={styles.helperText}>We’ll use {form.email} to contact you. Your phone number is collected for review and is not verified by SMS.</p> : <form onSubmit={submit} className={styles.form}>
      <div className={styles.inputGroup}><label htmlFor="owner-name">Your name</label><div className={styles.fieldShell}><User size={18} aria-hidden="true"/><input id="owner-name" autoComplete="name" minLength={2} maxLength={100} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Full name"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-email">Email</label><div className={styles.fieldShell}><Mail size={18} aria-hidden="true"/><input id="owner-email" type="email" autoComplete="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-phone">Phone number</label><div className={styles.fieldShell}><Phone size={18} aria-hidden="true"/><input id="owner-phone" {...phoneInputProps} required value={form.phone} onChange={e => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}/></div></div>
      <div className={styles.inputGroup}><label htmlFor="turf-name">Turf / business name</label><div className={styles.fieldShell}><Building2 size={18} aria-hidden="true"/><input id="turf-name" minLength={2} maxLength={150} required value={form.turfName} onChange={e => setForm({ ...form, turfName: e.target.value })} placeholder="Venue name"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="turf-location">Turf location</label><div className={styles.fieldShell}><MapPin size={18} aria-hidden="true"/><input id="turf-location" minLength={2} maxLength={250} required value={form.turfLocation} onChange={e => setForm({ ...form, turfLocation: e.target.value })} placeholder="Area, city"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-message">More details (optional)</label><textarea id="owner-message" maxLength={1000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Anything that helps us review your request"/></div>
      <button type="submit" className={styles.submitButton} disabled={loading}><span>{loading ? 'Submitting…' : 'Submit application'}</span><ArrowRight size={18}/></button>
    </form>}
    <p className={styles.helperText}><Link to="/register" className={styles.helperLink}>Create a player account</Link> · <Link to="/login" className={styles.helperLink}>Log in</Link></p>
  </div></div></section></div>;
}
