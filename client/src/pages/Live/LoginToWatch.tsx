import { Link, useLocation } from 'react-router-dom';
import styles from './Live.module.css';

/** Watching needs an account: log in (or sign up) and come straight back here. */
const LoginToWatch = () => {
  const location = useLocation();
  const returnTo = { pathname: location.pathname, search: location.search };
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <section className={styles.card}>
          <h1 className={styles.title}>Log in to watch</h1>
          <p className={styles.muted}>Log in to follow this match ball by ball.</p>
          <div className={styles.actions}>
            <Link to="/login" state={{ returnTo }} className={styles.primaryButton}>Log in</Link>
            <Link to="/register" state={{ returnTo }} className={styles.linkButton}>Create an account</Link>
          </div>
        </section>
      </div>
    </main>
  );
};

export default LoginToWatch;
