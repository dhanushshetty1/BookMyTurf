import React from 'react';
import { motion } from 'framer-motion';
import '../../styles/onboarding.css';

interface LoadingScreenProps {
  progress?: number;
  message?: string;
  fullScreen?: boolean;
}

const LoadingScreen: React.FC<LoadingScreenProps> = ({ 
  progress = 100, 
  message = "Your game starts here",
  fullScreen = true
}) => {
  return (
    <motion.section
      className={`turf-arena-splash-container ${fullScreen ? 'min-h-screen' : 'h-full'}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.015, filter: "blur(10px)" }}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="turf-arena-splash-overlay" />
      
      <motion.div
        className="turf-arena-splash-content"
        initial={{ y: 18, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.div
          className="turf-arena-logo-wrapper"
          animate={{
            scale: [1, 1.045, 1],
            boxShadow: [
              "0 28px 80px rgba(10, 38, 71, 0.18)",
              "0 36px 100px rgba(22, 119, 190, 0.24)",
              "0 28px 80px rgba(10, 38, 71, 0.18)",
            ],
          }}
          transition={{ duration: 1.65, repeat: Infinity, ease: "easeInOut" }}
        >
          <motion.span
            className="turf-arena-logo-shimmer"
            animate={{ x: ["-120%", "120%"] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          />
          <img
            src="/TurfArena-logo.png"
            alt="TurfArena logo"
            className="turf-arena-logo-img"
          />
        </motion.div>

        <motion.div
          className="turf-arena-splash-text"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.6 }}
        >
          <p className="turf-arena-splash-eyebrow">
            TurfArena
          </p>
          <h1 className="turf-arena-splash-title">
            {message}
          </h1>
        </motion.div>

        <div className="turf-arena-progress-container">
          <motion.div
            className="turf-arena-progress-bar"
            initial={{ width: "0%" }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 2.35, ease: [0.65, 0, 0.35, 1] }}
          />
        </div>
      </motion.div>
    </motion.section>
  );
};

export default LoadingScreen;
