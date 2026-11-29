import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck, Grid2X2, ListFilter, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import LoadingScreen from '../../components/common/LoadingScreen';
import { turfService } from '../../services/turfService';
import { cssImageUrl, venueCoverPath } from '../../utils/imageUrl';
import styles from './Turfs.module.css';
import { groupCourts } from '../../utils/courtSets';

const SPORT_FILTERS = ['All', 'Cricket', 'Football', 'Tennis', 'Pickleball', 'Badminton'];

const normalizeSport = (value: string) => value.toLowerCase().replace(/\s+/g, '');

const Turfs: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [turfs, setTurfs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeSport, setActiveSport] = useState('All');
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('list');
  const [currentTime, setCurrentTime] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    const initialTime = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const refreshTime = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTime);
      window.clearInterval(refreshTime);
    };
  }, []);

  useEffect(() => {
    turfService.getAllTurfs()
      .then(data => setTurfs(data))
      .catch(err => {
        console.error(err);
        setLoadError('We could not load courts. Check your connection and try again.');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const retryLoad = () => {
    setIsLoading(true);
    setLoadError('');
    turfService.getAllTurfs()
      .then(data => setTurfs(data))
      .catch(err => {
        console.error(err);
        setLoadError('We could not load courts. Check your connection and try again.');
      })
      .finally(() => setIsLoading(false));
  };

  const courtRows = useMemo(() => {
    return turfs.flatMap((turf) => {
      const activeCourts = turf.courts?.filter((court: any) => court.status === 'ACTIVE') || [];
      const courtRow = (court: any, extra: Record<string, unknown> = {}) => ({
        id: `${turf.id}-${court.id}`,
        turfId: turf.id,
        courtId: court.id,
        turfName: turf.name,
        location: turf.location,
        image: court.images?.[0] || venueCoverPath(turf),
        courtName: court.name,
        sport: court.type,
        allowHalfCourtBooking: court.allowHalfCourtBooking,
        pricePerHour: court.pricePerHour,
        weekendPricePerHour: court.weekendPricePerHour,
        halfCourtPricePerHour: court.halfCourtPricePerHour,
        halfCourtWeekendPricePerHour: court.halfCourtWeekendPricePerHour,
        facilities: turf.facilities || [],
        slots: court.slots || [],
        openSlotCount: typeof court.openSlotCount === 'number' ? court.openSlotCount : null,
        ...extra,
      });

      // A court set (many identical tennis / pickleball / badminton courts) is one row; its link opens the set.
      return groupCourts<any>(activeCourts, turf.courtSets).map((entry) => {
        if (entry.kind === 'court') return courtRow(entry.court);
        const counts = entry.courts.map((court: any) => court.openSlotCount);
        return courtRow(entry.courts[0], {
          id: `${turf.id}-${entry.key}`,
          courtName: `${entry.set.name} · ${entry.courts.length} court${entry.courts.length === 1 ? '' : 's'}`,
          slots: entry.courts.flatMap((court: any) => court.slots || []),
          openSlotCount: counts.every((n: unknown) => typeof n === 'number') ? counts.reduce((a: number, b: number) => a + b, 0) : null,
        });
      });
    });
  }, [turfs]);

  const filteredRows = courtRows.filter((row) => {
    const matchesSport = activeSport === 'All' || normalizeSport(row.sport || '') === normalizeSport(activeSport);
    const query = searchTerm.trim().toLowerCase();
    const matchesSearch = !query || `${row.turfName || ''} ${row.courtName || ''} ${row.location || ''} ${row.sport || ''}`.toLowerCase().includes(query);
    return matchesSport && matchesSearch;
  });

  const availableSlots = filteredRows.reduce((total, row) => {
    // The list sends the count with only the next few slots; counting is the fallback.
    if (row.openSlotCount !== null) return total + row.openSlotCount;
    return total + row.slots.filter((slot: any) =>
      (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && row.allowHalfCourtBooking)) &&
      new Date(slot.startTimeUTC).getTime() > currentTime
    ).length;
  }, 0);

  const todayWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(new Date(currentTime));
  const isWeekendToday = todayWeekday === 'Sat' || todayWeekday === 'Sun';

  return (
    <div className={styles.page}>
      <main className={styles.shell}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Find your court</p>
            <h1>Available Turfs</h1>
            <p>Compare sports, locations, and today’s starting prices, then choose an available slot for your next game.</p>
          </div>
          <div className={styles.headerMetrics}>
            <span className={styles.countBadge}>{filteredRows.length} courts</span>
            <span className={styles.slotBadge}>{availableSlots} open slots</span>
          </div>
        </header>

        <section className={styles.marketHero}>
          <div className={styles.marketCopy}>
            <span className={styles.livePill}><CalendarCheck size={15} /> Open slots to book</span>
            <h2>Pick the right surface before you pay.</h2>
            <p>Scan price, sport type, location, and availability without opening every venue.</p>
          </div>
          <div className={styles.modeSwitch} role="group" aria-label="View mode">
            <button type="button" className={viewMode === 'list' ? styles.modeActive : ''} title="List view" aria-label="List view" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}><ListFilter size={18} /></button>
            <button type="button" className={viewMode === 'cards' ? styles.modeActive : ''} title="Card view" aria-label="Card view" aria-pressed={viewMode === 'cards'} onClick={() => setViewMode('cards')}><Grid2X2 size={18} /></button>
          </div>
        </section>

        <section className={styles.toolbar}>
          <div className={styles.searchBox}>
            <Search size={18} />
            <input
              aria-label="Search by turf, court, sport or location"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search turf, court, sport or location..."
            />
          </div>

          <div className={styles.filters} role="group" aria-label="Filter by sport">
            <span className={styles.filterLabel}><SlidersHorizontal size={16} /> Filters</span>
            {SPORT_FILTERS.map((sport) => (
              <button
                key={sport}
                type="button"
                className={`${styles.filterBtn} ${activeSport === sport ? styles.filterBtnActive : ''}`}
                aria-pressed={activeSport === sport}
                onClick={() => setActiveSport(sport)}
              >
                {sport}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={`${styles.tableHeader} ${viewMode === 'cards' ? styles.tableHeaderHidden : ''}`}>
            <span>Turf & Court</span>
            <span>Sport</span>
            <span>Location</span>
            <span>Price</span>
            <span>Action</span>
          </div>

          {isLoading ? (
            <div className={styles.loadingWrap}>
              <LoadingScreen fullScreen={false} message="Loading turfs..." />
            </div>
          ) : loadError ? (
            <div className={styles.emptyState} role="alert">
              <p>{loadError}</p>
              <button type="button" className={styles.bookBtn} onClick={retryLoad}>Try again</button>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarCheck size={34} />
              <h2>{courtRows.length === 0 ? 'No active courts yet' : 'No courts found'}</h2>
              <p>{courtRows.length === 0 ? 'Please check back later for bookable courts.' : 'Try another sport filter or search term.'}</p>
              {(activeSport !== 'All' || searchTerm) && <button type="button" className={styles.clearFiltersBtn} onClick={() => { setActiveSport('All'); setSearchTerm(''); }}>Clear filters</button>}
            </div>
          ) : (
            <div className={`${styles.rows} ${viewMode === 'cards' ? styles.rowsCards : ''}`}>
              {filteredRows.map((row) => (
                <article key={row.id} className={`${styles.row} ${viewMode === 'cards' ? styles.rowCard : ''}`}>
                  <div className={styles.primaryCell}>
                    <div className={styles.thumb} style={{
                      backgroundImage: row.image
                        ? cssImageUrl(row.image)
                        : 'url(https://images.unsplash.com/photo-1556056504-5c7696c4c28d?q=80&w=1200&auto=format&fit=crop)',
                    }} />
                    <div>
                      <Link to={`/turfs/${row.turfId}`} className={styles.turfName}>
                        {row.turfName}
                      </Link>
                      <span className={styles.courtName}>{row.courtName}</span>
                    </div>
                  </div>

                  <div>
                    <span className={styles.sportBadge}>{row.sport}</span>
                  </div>

                  <div className={styles.locationCell}>
                    <MapPin size={16} />
                    <span>{row.location}</span>
                  </div>

                  <div className={styles.priceCell}>
                    <div className={styles.priceOption}>
                <span>Full court today</span>
                      <strong>
                        Rs. {Number(
                          isWeekendToday
                            ? row.weekendPricePerHour ?? row.pricePerHour
                            : row.pricePerHour
                        ).toLocaleString('en-IN')}/hr
                      </strong>
                    </div>
                    {row.allowHalfCourtBooking && (
                      <div className={styles.priceOption}>
                        <span>Half court today</span>
                        <strong>
                          Rs. {Number(
                            isWeekendToday
                              ? row.halfCourtWeekendPricePerHour
                                ?? row.halfCourtPricePerHour
                                ?? Math.ceil((row.weekendPricePerHour ?? row.pricePerHour) / 2)
                              : row.halfCourtPricePerHour ?? Math.ceil(row.pricePerHour / 2)
                          ).toLocaleString('en-IN')}/hr
                        </strong>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className={styles.bookBtn}
                    aria-label={`Book ${row.courtName} at ${row.turfName}`}
                    onClick={() => navigate(`/turfs/${row.turfId}?courtId=${row.courtId}`)}
                  >
                    Book
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default Turfs;
