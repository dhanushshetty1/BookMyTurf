import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { LogOut, Menu, X } from 'lucide-react';
import { type RootState } from '../../../store';
import { useLogoutConfirm } from '../../../features/auth/useLogoutConfirm';
import styles from './Navbar.module.css';

const Navbar: React.FC = () => {
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const location = useLocation();
  const [isScrolled, setIsScrolled] = useState(false);
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const isMenuOpen = openMenuPath === location.pathname;

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 50) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const closeMenuOnHistoryNavigation = () => setOpenMenuPath(null);
    window.addEventListener('popstate', closeMenuOnHistoryNavigation);
    return () => window.removeEventListener('popstate', closeMenuOnHistoryNavigation);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return;
    const closeMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuPath(null);
    };
    window.addEventListener('keydown', closeMenuOnEscape);
    return () => window.removeEventListener('keydown', closeMenuOnEscape);
  }, [isMenuOpen]);

  const { askLogout, logoutDialog } = useLogoutConfirm(() => setOpenMenuPath(null));

  // Owners and the admin dashboard have their own sidebars.
  if (isAuthenticated && (user?.role === 'OWNER' || location.pathname.startsWith('/admin'))) {
    return null;
  }

  const navClasses = `${styles.navbar} ${isScrolled ? styles.navbarScrolled : ''} ${isMenuOpen ? styles.menuOpen : ''}`;
  const getLinkClass = (path: string) => {
    const isActive = path === '/turfs'
      ? location.pathname === '/turfs' || location.pathname.startsWith('/turfs/')
      : location.pathname === path;
    return `${styles.link} ${isActive ? styles.activeLink : ''}`;
  };

  return (
    <>
    <nav className={navClasses}>
      <div className={styles.navContainer}>
        <Link to="/" className={styles.brand} onClick={() => setOpenMenuPath(null)}>
          <span className={styles.logoMark}>
            <img src="/TurfArena-white.png" alt="TurfArena" className={styles.logoIcon} />
          </span>
          <span className={styles.brandCopy}>
            <span className={styles.tagline}>Sports turf booking</span>
          </span>
        </Link>
        <button
          type="button"
          className={styles.menuToggle}
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMenuOpen}
          aria-controls="primary-navigation"
          onClick={() => setOpenMenuPath((path) => path === location.pathname ? null : location.pathname)}
        >
          {isMenuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <div id="primary-navigation" className={styles.navLinks} role="group" aria-label="Primary navigation">
          <Link to="/" className={getLinkClass('/')} onClick={() => setOpenMenuPath(null)}>Home</Link>
          <Link to="/turfs" className={getLinkClass('/turfs')} onClick={() => setOpenMenuPath(null)}>Turfs</Link>
          <Link to="/about" className={getLinkClass('/about')} onClick={() => setOpenMenuPath(null)}>About</Link>
          
          {isAuthenticated ? (
            <div className={styles.authGroup}>
              {user?.role === 'OWNER' ? (
                <Link to="/owner" className={getLinkClass('/owner')} onClick={() => setOpenMenuPath(null)}>Owner Panel</Link>
              ) : user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN' ? (
                <Link to="/admin" className={getLinkClass('/admin')} onClick={() => setOpenMenuPath(null)}>Admin Dashboard</Link>
              ) : (
                <Link to="/dashboard" className={getLinkClass('/dashboard')} onClick={() => setOpenMenuPath(null)}>Dashboard</Link>
              )}
              <button type="button" onClick={askLogout} className={styles.logoutBtn} aria-label="Log out" title="Log out">
                <LogOut size={20} />
              </button>
            </div>
          ) : (
            <div className={styles.authGroup}>
              <Link to="/login" className={getLinkClass('/login')} onClick={() => setOpenMenuPath(null)}>Log In</Link>
              <Link to="/register" className={styles.signupBtn} onClick={() => setOpenMenuPath(null)}>Sign Up</Link>
            </div>
          )}
        </div>
      </div>
    </nav>
    {logoutDialog}
    </>
  );
};

export default Navbar;
