import { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import Navbar from './components/layout/Navbar/Navbar';
import ChatLauncher from './features/chat/ChatLauncher';
import ServerDownScreen from './features/health/ServerDownScreen';
import PlayerOfferMoments from './components/offers/PlayerOfferMoments';
import AccountMomentGate from './components/account/AccountMoments';
const Home = lazy(() => import('./pages/Home/Home'));
const Login = lazy(() => import('./pages/Login/Login'));
const ForgotPassword = lazy(() => import('./pages/Login/ForgotPassword'));
const Register = lazy(() => import('./pages/Register/Register'));
const Turfs = lazy(() => import('./pages/Turfs/Turfs'));
const TurfDetails = lazy(() => import('./pages/TurfDetails/TurfDetails'));
const About = lazy(() => import('./pages/About/About'));
const BookingSuccess = lazy(() => import('./pages/BookingSuccess'));
const Dashboard = lazy(() => import('./pages/Dashboard/Dashboard'));
const OwnerTurfs = lazy(() => import('./pages/owner/OwnerTurfs/OwnerTurfs'));
const Admin = lazy(() => import('./pages/Admin/Admin'));
const OwnerApplication = lazy(() => import('./pages/OwnerOnboarding/OwnerApplication'));
const OwnerRegistration = lazy(() => import('./pages/OwnerOnboarding/OwnerRegistration'));
const LiveHome = lazy(() => import('./pages/Live/LiveHome'));
const LiveMatch = lazy(() => import('./pages/Live/LiveMatch'));

import { ThemeProvider } from './context/ThemeContext';
import LoadingScreen from './components/common/LoadingScreen';
import Onboarding from './components/onboarding/Onboarding';

const STORAGE_KEY = "turfarena:onboarding-complete";
const LEGACY_STORAGE_KEY = "bookmyturf:onboarding-complete";

function App() {
  const [phase, setPhase] = useState<'splash' | 'onboarding' | 'app'>('splash');

  useEffect(() => {
    const hasCompletedOnboarding = localStorage.getItem(STORAGE_KEY) === "true"
      || localStorage.getItem(LEGACY_STORAGE_KEY) === "true";
    
    // Simulate initial loading/splash duration
    const timer = setTimeout(() => {
      if (hasCompletedOnboarding) {
        setPhase('app');
      } else {
        setPhase('onboarding');
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, []);

  const handleOnboardingComplete = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setPhase('app');
  };

  return (
    <ThemeProvider>
      <AnimatePresence mode="wait">
        {phase === 'splash' && (
          <LoadingScreen key="splash" />
        )}
        
        {phase === 'onboarding' && (
          <Onboarding key="onboarding" onComplete={handleOnboardingComplete} />
        )}

        {phase === 'app' && (
          <Router key="app-router">
            <Navbar />
            <Suspense fallback={<LoadingScreen />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/owner/apply" element={<OwnerApplication />} />
                <Route path="/owner/register" element={<OwnerRegistration />} />
                <Route path="/turfs" element={<Turfs />} />
                <Route path="/turfs/:id" element={<TurfDetails />} />
                <Route path="/about" element={<About />} />
                <Route path="/booking-success" element={<BookingSuccess />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/owner" element={<OwnerTurfs />} />
                <Route path="/admin" element={<Admin />} />
                <Route path="/live" element={<LiveHome />} />
                <Route path="/live/:code" element={<LiveMatch />} />
              </Routes>
            </Suspense>
            <ChatLauncher />
            <PlayerOfferMoments />
            <AccountMomentGate />
            <ServerDownScreen />
          </Router>
        )}
      </AnimatePresence>
    </ThemeProvider>
  );
}

export default App;
