import React, { useEffect, useState, useRef, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Search, MapPin, LocateFixed, Clock3, ShieldCheck } from 'lucide-react';
import { turfService } from '../../services/turfService';
import { useSelector } from 'react-redux';
import { type RootState } from '../../store';
import styles from './Home.module.css';
import LoadingScreen from '../../components/common/LoadingScreen';
import { cssImageUrl, venueCoverPath } from '../../utils/imageUrl';
import HeroTurfScene from '../../components/hero/HeroTurfScene';
import OfferTag from '../../components/offers/OfferTag';
import LoggedOutNotice from '../../components/common/LoggedOutNotice/LoggedOutNotice';
import PlatformOfferBanner from '../../components/offers/PlatformOfferBanner';
import type { Turf } from '../../types/venue';

type TurfPricing = {
  courts?: Array<{
    status: string;
    allowHalfCourtBooking?: boolean;
    pricePerHour?: number | null;
    weekendPricePerHour?: number | null;
    halfCourtPricePerHour?: number | null;
    halfCourtWeekendPricePerHour?: number | null;
  }>;
};

const Home: React.FC = () => {
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [locateError, setLocateError] = useState('');
  const [userPosition, setUserPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [featuredProgress, setFeaturedProgress] = useState(0);
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const navigate = useNavigate();
  const listingSearchRef = useRef<HTMLDivElement>(null);
  const featuredRef = useRef<HTMLElement>(null);
  const featuredProgressRef = useRef(0);

  useEffect(() => {
    const initialTime = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const refreshTime = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTime);
      window.clearInterval(refreshTime);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInsideListingSearch = listingSearchRef.current?.contains(target);
      if (!isInsideListingSearch) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isAuthenticated && user?.role === 'OWNER') {
      navigate('/owner');
      return;
    }

    turfService.getAllTurfs()
      .then(data => setTurfs(data))
      .catch(err => {
        console.error(err);
        setLoadError('We could not load turf listings. Please try again.');
      })
      .finally(() => setIsLoading(false));
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    const updateProgress = () => {
      if (!featuredRef.current) return;

      const rect = featuredRef.current.getBoundingClientRect();
      const scrollDistance = Math.max(rect.height - window.innerHeight, 1);
      const rawProgress = -rect.top / scrollDistance;
      const nextProgress = Math.min(Math.max(rawProgress, 0), 1);

      if (Math.abs(nextProgress - featuredProgressRef.current) > 0.004) {
        featuredProgressRef.current = nextProgress;
        setFeaturedProgress(nextProgress);
      }
    };

    let frameId = 0;
    const handleScroll = () => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const filteredTurfs = turfs.filter((turf) => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return true;
    return `${turf.name} ${turf.location}`.toLowerCase().includes(query);
  });

  const distanceTo = (turf: Turf) => {
    if (!userPosition || typeof turf.latitude !== 'number' || typeof turf.longitude !== 'number') return Number.POSITIVE_INFINITY;
    const radians = (degrees: number) => degrees * Math.PI / 180;
    const latitudeDelta = radians(turf.latitude - userPosition.latitude);
    const longitudeDelta = radians(turf.longitude - userPosition.longitude);
    const a = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(radians(userPosition.latitude)) * Math.cos(radians(turf.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  const featuredTurfs = [...filteredTurfs]
    .sort((first, second) => distanceTo(first) - distanceTo(second))
    .slice(0, 6);

  const todayWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(new Date(currentTime));
  const isWeekendToday = todayWeekday === 'Sat' || todayWeekday === 'Sun';

  const getSports = (turf: Turf) => {
    const sports = turf.courts?.filter((court) => court.status === 'ACTIVE').map((court) => court.type).filter(Boolean) || [];
    return Array.from(new Set(sports)).slice(0, 3);
  };

  const getOpenSlotCount = (turf: Turf) => (turf.courts || []).reduce((total: number, court) => {
    if (court.status !== 'ACTIVE') return total;
    // The list sends the count with only the next few slots; counting is the fallback.
    if (typeof court.openSlotCount === 'number') return total + court.openSlotCount;
    return total + (court.slots || []).filter((slot) =>
      (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && court.allowHalfCourtBooking)) &&
      new Date(slot.startTimeUTC).getTime() > currentTime
    ).length;
  }, 0);

  const getTodayRates = (turf: TurfPricing) => {
    const activeCourts = (turf.courts || []).filter(court => court.status === 'ACTIVE');
    const fullCourtPrices: number[] = [];
    const halfCourtPrices: number[] = [];

    activeCourts.forEach(court => {
      const fullCourtPrice = Number(
        isWeekendToday
          ? court.weekendPricePerHour ?? court.pricePerHour
          : court.pricePerHour
      );

      if (Number.isFinite(fullCourtPrice) && fullCourtPrice > 0) {
        fullCourtPrices.push(fullCourtPrice);
      }

      if (court.allowHalfCourtBooking) {
        const halfCourtPrice = Number(
          isWeekendToday
            ? court.halfCourtWeekendPricePerHour
              ?? court.halfCourtPricePerHour
              ?? Math.ceil(fullCourtPrice / 2)
            : court.halfCourtPricePerHour ?? Math.ceil(fullCourtPrice / 2)
        );

        if (Number.isFinite(halfCourtPrice) && halfCourtPrice > 0) {
          halfCourtPrices.push(halfCourtPrice);
        }
      }
    });

    return {
      fullCourt: fullCourtPrices.length ? Math.min(...fullCourtPrices) : null,
      halfCourt: halfCourtPrices.length ? Math.min(...halfCourtPrices) : null,
    };
  };

  const renderTodayRates = (turf: TurfPricing) => {
    const rates = getTodayRates(turf);
    if (rates.fullCourt === null && rates.halfCourt === null) return null;

    return (
      <div className={styles.turfPricing}>
        <div className={styles.priceOptions}>
          {rates.fullCourt !== null && (
            <div className={styles.priceOption}>
              <span className={styles.priceType}>Full court today</span>
              <strong>Rs. {rates.fullCourt.toLocaleString('en-IN')}/hr</strong>
            </div>
          )}
          {rates.halfCourt !== null && (
            <div className={styles.priceOption}>
              <span className={styles.priceType}>Half court today</span>
              <strong>Rs. {rates.halfCourt.toLocaleString('en-IN')}/hr</strong>
            </div>
          )}
        </div>
      </div>
    );
  };

  const suggestions = turfs
    .filter(t => 
      String(t.name || '').toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
      String(t.location || '').toLowerCase().includes(searchTerm.trim().toLowerCase())
    )
    .filter(() => searchTerm.trim() !== '')
    .slice(0, 5);

  const handleSuggestionClick = (turf: Turf) => {
    navigate(`/turfs/${turf.id}`);
    setShowSuggestions(false);
  };

  const handleLocate = () => {
    if (!navigator.geolocation) {
      setLocateError('Location is not available in this browser.');
      return;
    }
    setIsLocating(true);
    setLocateError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserPosition({ latitude: coords.latitude, longitude: coords.longitude });
        setIsLocating(false);
      },
      () => {
        setLocateError('Location access was unavailable. You can still search by turf or area.');
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigate(`/turfs${searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : ''}`);
    setShowSuggestions(false);
  };

  const handleRetryLoad = () => {
    setIsLoading(true);
    setLoadError('');
    turfService.getAllTurfs()
      .then(data => setTurfs(data))
      .catch(err => {
        console.error(err);
        setLoadError('We could not load turf listings. Please try again.');
      })
      .finally(() => setIsLoading(false));
  };

  const handleExploreTurfs = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    featuredRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className={styles.container}
      data-theme="light"
      style={{ '--scroll-progress': featuredProgress } as CSSProperties}
    >
      <LoggedOutNotice />
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1>Book sports turfs near you</h1>
          <p className={styles.heroText}>Find courts, compare live prices, choose slots, and confirm your next game in one fast flow.</p>
          <div className={styles.heroActions}>
            <a href="#available-turfs" className={styles.primaryCta} onClick={handleExploreTurfs}>
              Explore turfs <ArrowRight size={18} />
            </a>
            <Link to="/turfs" className={styles.secondaryCta}>
              View all courts
            </Link>
          </div>
          <div className={styles.trustLine}>
            <span><CalendarCheck size={16} /> Fast booking</span>
            <span><ShieldCheck size={16} /> Clear pricing</span>
            <span><Clock3 size={16} /> Live availability</span>
          </div>
        </div>

        <div className={styles.turfPreview} aria-hidden="true">
          <HeroTurfScene />
        </div>
      </section>

      {/* Turf Listing Section */}
      <section
        ref={featuredRef}
        className={styles.featured}
        id="available-turfs"
      >
        <div className={styles.featuredSticky}>
          <div className={styles.featuredBackdrop} aria-hidden="true"></div>
          <div className={styles.sectionHeader}>
            <div className={styles.headerLeft}>
              <div>
                <p className={styles.eyebrow}>Featured courts</p>
                <h2 className={styles.mainTitle}>Available Turfs</h2>
              </div>
              
              <div className={styles.searchContainer} ref={listingSearchRef}>
                <form className={styles.searchBar} onSubmit={handleSearchSubmit}>
                  <div className={styles.searchGroup}>
                    <Search className={styles.searchIcon} size={20} />
                    <input
                      type="text"
                      aria-label="Search turfs by location or name"
                      placeholder="Search by location or turf name..."
                      value={searchTerm}
                      onChange={(event) => {
                        setSearchTerm(event.target.value);
                        setShowSuggestions(true);
                      }}
                      onFocus={() => setShowSuggestions(true)}
                    />
                  </div>
                  
                  <button className={styles.locateBtn} title="Find turfs near me" aria-label="Find turfs near me" type="button" disabled={isLocating} onClick={handleLocate}>
                    <LocateFixed size={20} />
                  </button>

                  <button className={styles.searchBtn} type="submit">
                    <span>Search</span>
                  </button>
                </form>

                {locateError && <p className={styles.searchNotice} role="status">{locateError}</p>}
                {userPosition && <p className={styles.searchNotice} role="status">Showing the closest listed turfs first.</p>}

                {showSuggestions && suggestions.length > 0 && (
                  <div className={styles.suggestionsDropdown}>
                    {suggestions.map((suggestion) => (
                      <button
                        type="button"
                        key={suggestion.id} 
                        className={styles.suggestionItem}
                        onClick={() => handleSuggestionClick(suggestion)}
                      >
                        <span className={styles.suggestionInfo}>
                          <span className={styles.suggestionName}>{suggestion.name}</span>
                          <span className={styles.suggestionLocation}>{suggestion.location}</span>
                        </span>
                        <Search size={14} className={styles.suggestionIcon} />
                      </button>
                    ))}
                  </div>
                )}
              </div>

            </div>

          </div>

          <PlatformOfferBanner className={styles.offerBanner} />

          <div className={styles.grid}>
            {isLoading ? (
              <div style={{ height: '300px' }}>
                <LoadingScreen fullScreen={false} message="Finding the best turfs..." />
              </div>
            ) : loadError ? (
              <div className={styles.listingState} role="alert">
                <p>{loadError}</p>
                <button type="button" className="btn-primary" onClick={handleRetryLoad}>Try again</button>
              </div>
            ) : featuredTurfs.length === 0 ? (
               <div className={styles.listingState}>
                 <p>{searchTerm ? `No turfs match “${searchTerm}”.` : 'No turfs are available right now.'}</p>
                 {searchTerm && <button type="button" className="btn-primary" onClick={() => setSearchTerm('')}>Clear search</button>}
               </div>
            ) : featuredTurfs.map((turf) => (
              <div
                key={turf.id}
                className={styles.turfCard}
              >
                <div className={styles.imageContainer}>
                  <div className={styles.cardImage} style={{ 
                    backgroundImage: venueCoverPath(turf) ? cssImageUrl(venueCoverPath(turf)) : 'url(https://images.unsplash.com/photo-1579952363873-27f3bade9f55?q=80&w=1470&auto=format&fit=crop)',
                  }}></div>
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.sportRow}>
                    {getSports(turf).map((sport) => (
                      <span key={sport} className={styles.sportChip}>{sport}</span>
                    ))}
                  </div>
                  <h3 className={styles.turfName}>{turf.name}</h3>
                  {renderTodayRates(turf)}
                  {(turf.offers?.length ?? 0) > 0 && <div className={styles.offerLine}><OfferTag offers={turf.offers} /></div>}
                  <p className={styles.turfLocation}>
                    <MapPin size={16} /> {turf.location}
                  </p>
                  <div className={styles.cardMeta}>
                    <span><Clock3 size={15} /> {getOpenSlotCount(turf)} open slots</span>
                    <span><ShieldCheck size={15} /> Online booking</span>
                  </div>
                  <Link to={`/turfs/${turf.id}`} className="btn-primary" style={{ width: '100%', display: 'inline-block', textAlign: 'center', boxSizing: 'border-box' }}>
                    Book Now
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
