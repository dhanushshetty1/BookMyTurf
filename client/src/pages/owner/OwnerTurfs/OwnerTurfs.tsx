import React, { useEffect, useState } from 'react';
import { turfService } from '../../../services/turfService';
import styles from './OwnerTurfs.module.css';
import {
  Plus, Edit2, Image as ImageIcon, Calendar, Layout,
  ClipboardList, LogOut, Zap, Sun, UserRound,
  RotateCcw, Layers
} from 'lucide-react';
import TurfModal from '../components/TurfModal/TurfModal';
import ManageSlotsModal from '../components/ManageSlotsModal/ManageSlotsModal';
import CourtModal from '../components/CourtModal/CourtModal';
import CourtSetModal from '../components/CourtSetModal/CourtSetModal';
import OwnerBookings from '../OwnerBookings/OwnerBookings';
import OwnerToday from '../OwnerToday/OwnerToday';
import OwnerProfile from '../OwnerProfile/OwnerProfile';
import OfflineBookingModal from '../components/OfflineBookingModal/OfflineBookingModal';
import { useDispatch } from 'react-redux';
import { logout } from '../../../features/auth/authSlice';
import { useNavigate } from 'react-router-dom';
import { cssImageUrl } from '../../../utils/imageUrl';
import { apiErrorMessage } from '../../../utils/apiError';
import { courtSetDetails, groupCourts, type CourtSet } from '../../../utils/courtSets';
import { useNow } from '../../../hooks/useNow';
import { rupees, sportLabel } from '../../../utils/money';
import { slotsStatus } from '../../../utils/ownerCourts';

const OwnerTurfs: React.FC = () => {
  const [turfs, setTurfs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [updatingCourtId, setUpdatingCourtId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [isCourtModalOpen, setIsCourtModalOpen] = useState(false);
  const [editingTurf, setEditingTurf] = useState<any>(null);
  const [editingCourt, setEditingCourt] = useState<any>(null);
  const [activeCourtId, setActiveCourtId] = useState<string | null>(null);
  // Court sets (many identical tennis / pickleball courts).
  const [activeCourtSetId, setActiveCourtSetId] = useState<string | null>(null);
  const [setModal, setSetModal] = useState<{ open: boolean; set: CourtSet | null }>({ open: false, set: null });
  const [addingSetId, setAddingSetId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'TODAY' | 'TURFS' | 'BOOKINGS' | 'PROFILE'>('TODAY');
  // Bumped after a walk-in booking so Today and Bookings reload.
  const [todayKey, setTodayKey] = useState(0);
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const now = useNow();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login');
  };

  const fetchTurfs = (silent = false) => {
    if (!silent) setIsLoading(true);
    setLoadError('');
    return turfService.getMyTurfs()
      .then(data => setTurfs(data))
      .catch(err => {
        console.error(err);
        setLoadError('Could not load your turf details. Check your connection and try again.');
      })
      .finally(() => {
        if (!silent) setIsLoading(false);
      });
  };

  useEffect(() => {
    let isMounted = true;

    turfService.getMyTurfs()
      .then(data => {
        if (isMounted) {
          setLoadError('');
          setTurfs(data);
        }
      })
      .catch(err => {
        console.error(err);
        if (isMounted) setLoadError('Could not load your turf details. Check your connection and try again.');
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleCreateTurf = () => {
    setEditingTurf(null);
    setIsModalOpen(true);
  };

  const handleEditTurf = (turf: any) => {
    setEditingTurf(turf);
    setIsModalOpen(true);
  };

  const handleAddCourt = () => {
    setEditingCourt(null);
    setIsCourtModalOpen(true);
  };

  const handleEditCourt = (court: any) => {
    setEditingCourt(court);
    setIsCourtModalOpen(true);
  };

  const handleManageSlots = (courtId: string) => {
    setActiveCourtSetId(null);
    setActiveCourtId(courtId);
    setIsSlotModalOpen(true);
  };

  const handleManageSetSlots = (courtSetId: string) => {
    setActiveCourtId(null);
    setActiveCourtSetId(courtSetId);
    setIsSlotModalOpen(true);
  };

  const handleAddCourtToSet = async (set: CourtSet) => {
    setAddingSetId(set.id);
    setActionError('');
    try {
      await turfService.addCourtsToSet(set.id, 1);
      await fetchTurfs(true);
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not add a court. Please try again.'));
    } finally {
      setAddingSetId(null);
    }
  };

  const handleToggleCourtStatus = async (courtId: string, currentStatus: string) => {
    setUpdatingCourtId(courtId);
    setActionError('');
    try {
      const newStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await turfService.toggleCourtStatus(courtId, newStatus);
      await fetchTurfs(true);
    } catch (err) {
      console.error('Failed to toggle status', err);
      setActionError('Could not update court availability. Please try again.');
    } finally {
      setUpdatingCourtId(null);
    }
  };

  const myTurf = turfs.length > 0 ? turfs[0] : null;
  const courtCount = myTurf?.courts?.length || 0;

  return (
    <div className={styles.dashboardContainer} data-theme="light">
      <aside className={styles.sidebar}>
        <div className={styles.brandSection}>
          <div className={styles.logoMark}>
            <img src="/TurfArena-white.png" alt="TurfArena" className={styles.logoIcon} />
          </div>
          <div className={styles.brandCopy}>
            <span className={styles.logoSubtext}>Owner control</span>
          </div>
        </div>

        <h2>Management</h2>
        <nav>
          <button type="button" aria-current={activeView === 'TODAY' ? 'page' : undefined} onClick={() => setActiveView('TODAY')} className={activeView === 'TODAY' ? styles.activeLink : ''}>
            <Sun size={18} /> Today
          </button>
          <button type="button" aria-current={activeView === 'TURFS' ? 'page' : undefined} onClick={() => setActiveView('TURFS')} className={activeView === 'TURFS' ? styles.activeLink : ''}>
            <Layout size={18} /> My Turf
          </button>
          <button type="button" aria-current={activeView === 'BOOKINGS' ? 'page' : undefined} onClick={() => setActiveView('BOOKINGS')} className={activeView === 'BOOKINGS' ? styles.activeLink : ''}>
            <ClipboardList size={18} /> Bookings
          </button>
          <button type="button" aria-current={activeView === 'PROFILE' ? 'page' : undefined} onClick={() => setActiveView('PROFILE')} className={activeView === 'PROFILE' ? styles.activeLink : ''}>
            <UserRound size={18} /> Profile
          </button>
          <div className={styles.navDivider}></div>
          <button type="button" onClick={() => setShowOfflineModal(true)} className={styles.offlineSidebarBtn}>
            <Zap size={18} /> Walk-in booking
          </button>
          {!myTurf ? (
            <button type="button" onClick={handleCreateTurf} className={styles.addSidebarBtn}>
              <Plus size={18} /> Register turf
            </button>
          ) : (
            <>
              <button type="button" onClick={handleAddCourt} className={styles.addSidebarBtn}>
                <Plus size={18} /> Add court
              </button>
              <button type="button" onClick={() => setSetModal({ open: true, set: null })} className={styles.addSidebarBtn}>
                <Layers size={18} /> Add racket courts
              </button>
            </>
          )}
        </nav>

        <div className={styles.sidebarFooter}>
          <button type="button" onClick={handleLogout} className={styles.logoutBtn} aria-label="Log out" data-tooltip="Log out">
            <LogOut size={16} /> Log out
          </button>
        </div>
      </aside>

      <main className={styles.mainContent}>
        {activeView === 'TODAY' ? (
          <OwnerToday
            refreshKey={todayKey}
            onOfflineBooking={() => setShowOfflineModal(true)}
            onOpenBookings={() => setActiveView('BOOKINGS')}
          />
        ) : activeView === 'PROFILE' ? (
          <OwnerProfile
            turf={myTurf}
            onEditFacility={() => (myTurf ? handleEditTurf(myTurf) : handleCreateTurf())}
            onLogout={handleLogout}
          />
        ) : activeView === 'TURFS' ? (
          <>
            <div className={styles.header}>
              <div>
                <h1>{myTurf ? myTurf.name : 'My turf'}</h1>
                <p className={styles.subtitle}>
                  {myTurf
                    ? `${myTurf.address || myTurf.location} · ${courtCount} court${courtCount === 1 ? '' : 's'}`
                    : 'Add your venue, then its courts and booking slots.'}
                </p>
              </div>
              <div className={styles.headerActions}>
                {myTurf && (
                  <button type="button" className={`${styles.editBtn} ${styles.facilityEditBtn}`} onClick={() => handleEditTurf(myTurf)}>
                    <Edit2 size={16} /> Edit facility
                  </button>
                )}
              </div>
            </div>

            <div className={styles.grid}>
              {isLoading ? (
                <div className={styles.loadingState}>
                  <RotateCcw className="animate-spin" size={32} />
                  <p>Loading your turf…</p>
                </div>
              ) : loadError ? (
                <div className={`${styles.emptyState} ${styles.fullSpan}`} role="alert">
                  <p>{loadError}</p>
                  <button type="button" onClick={() => fetchTurfs()} className={`${styles.manageBtn} ${styles.emptyStateAction}`}>
                    Try again
                  </button>
                </div>
              ) : !myTurf ? (
                <div className={`${styles.emptyState} ${styles.fullSpan}`}>
                  <div className={styles.emptyIcon}><Plus size={48} /></div>
                  <h3>Register your turf</h3>
                  <p>Add your venue, then its courts and booking slots. Players can book as soon as slots are open.</p>
                  <button type="button" onClick={handleCreateTurf} className={`${styles.manageBtn} ${styles.emptyStateAction}`}>
                    Register turf
                  </button>
                </div>
              ) : (
                <>
                  {myTurf.courts?.length === 0 && (
                    <div className={`${styles.emptyState} ${styles.fullSpan}`}>
                      <div className={styles.emptyIcon}><Layout size={48} /></div>
                      <h3>No courts yet</h3>
                      <p>Add courts (football, cricket, tennis, badminton…) so players can book them.</p>
                      <button type="button" onClick={handleAddCourt} className={`${styles.manageBtn} ${styles.emptyStateAction}`}>
                        Add court
                      </button>
                    </div>
                  )}

                  {groupCourts<any>(myTurf.courts || [], myTurf.courtSets).map((entry) => {
                    if (entry.kind === 'set') {
                      const { set, courts } = entry;
                      const activeCount = courts.filter((c: any) => c.status === 'ACTIVE').length;
                      const withoutSlots = courts.filter((c: any) => !(c.slots || []).some((sl: any) => Date.parse(sl.startTimeUTC) > now)).length;
                      const schedule = slotsStatus(courts, now);
                      return (
                        <div key={entry.key} className={`${styles.turfCard} ${styles.setCard} glass`}>
                          <div className={styles.setHead}>
                            <div className={styles.setTitle}>
                              <span className={styles.setSport}>{sportLabel(set.type)} · {courts.length} court{courts.length === 1 ? '' : 's'}</span>
                              <h3>{set.name}</h3>
                              <p>{courtSetDetails(set)} · {rupees(set.pricePerHour)}/hr · Weekend {rupees(set.weekendPricePerHour || set.pricePerHour)}/hr</p>
                            </div>
                            <button type="button" className={styles.setEditBtn} onClick={() => setSetModal({ open: true, set })} aria-label={`Edit ${set.name}`} title="Edit name and price">
                              <Edit2 size={14} />
                            </button>
                          </div>

                          <div className={styles.setCourtsHead}>
                            <span>Courts</span>
                            <span>{activeCount} of {courts.length} open</span>
                          </div>
                          <ul className={styles.setCourtList}>
                            {courts.map((court: any) => {
                              const on = court.status === 'ACTIVE';
                              return (
                                <li key={court.id} className={on ? '' : styles.setCourtPaused}>
                                  <span className={styles.setCourtName}>{court.name}</span>
                                  <span className={styles.setCourtState}>{on ? 'Open' : 'Paused'}</span>
                                  <label className={styles.statusSwitch}>
                                    <input
                                      type="checkbox"
                                      checked={on}
                                      onChange={() => handleToggleCourtStatus(court.id, court.status)}
                                      disabled={Boolean(updatingCourtId)}
                                      aria-label={`${on ? 'Pause' : 'Reopen'} ${court.name}`}
                                      className={styles.switchInput}
                                    />
                                    <span className={styles.switchSlider}></span>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                          <button type="button" className={styles.setAddCourt} onClick={() => handleAddCourtToSet(set)} disabled={addingSetId === set.id}>
                            <Plus size={14} /> {addingSetId === set.id ? 'Adding…' : 'Add a court'}
                          </button>

                          <p className={withoutSlots || schedule.warn ? styles.setWarn : styles.setInfo}>
                            {withoutSlots === courts.length
                              ? 'No upcoming slots yet: players can’t book these courts'
                              : withoutSlots
                                ? `${withoutSlots} court${withoutSlots === 1 ? ' has' : 's have'} no upcoming slots`
                                : schedule.text}
                          </p>
                          <button type="button" className={styles.manageBtn} onClick={() => handleManageSetSlots(set.id)}>
                            <Calendar size={18} /> Manage slots
                          </button>
                        </div>
                      );
                    }
                    const court = entry.court;
                    const open = court.status === 'ACTIVE';
                    const schedule = slotsStatus([court], now);
                    return (
                    <div key={court.id} className={`${styles.turfCard} glass`}>
                      <div className={styles.cardHeader}>
                        <div className={styles.cardImagePlaceholder} style={{
                          backgroundImage: court.images && court.images.length > 0
                            ? cssImageUrl(court.images[0])
                            : 'none',
                          backgroundSize: 'cover',
                          backgroundPosition: 'center'
                        }}>
                          {(!court.images || court.images.length === 0) && (
                            <ImageIcon size={48} className={styles.emptyImageIcon} />
                          )}
                        </div>
                        <div className={styles.cardActions}>
                          <span className={styles.typeBadge}>{sportLabel(court.type)}</span>
                          <button type="button" className={`${styles.editBtn} ${styles.cardEditBtn}`} onClick={() => handleEditCourt(court)} aria-label={`Edit ${court.name}`}>
                            <Edit2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className={styles.cardBody}>
                        <div className={styles.cardBodyHeader}>
                          <h3>{court.name}</h3>
                          <div className={styles.statusSwitchWrapper}>
                            <span className={open ? styles.activeText : styles.inactiveText}>
                              {open ? 'Open' : 'Paused'}
                            </span>
                            <label className={styles.statusSwitch}>
                              <input
                                type="checkbox"
                                checked={open}
                                onChange={() => handleToggleCourtStatus(court.id, court.status)}
                                disabled={updatingCourtId === court.id}
                                aria-label={`${open ? 'Pause' : 'Reopen'} ${court.name}`}
                                className={styles.switchInput}
                              />
                              <span className={styles.switchSlider}></span>
                            </label>
                          </div>
                        </div>

                        <div className={styles.cardStats}>
                          <div className={styles.statItem}>
                            <span className={styles.statLabel}>Standard</span>
                            <span className={styles.statValue}>{rupees(court.pricePerHour)}/hr</span>
                          </div>
                          <div className={styles.statItem}>
                            <span className={styles.statLabel}>Weekend</span>
                            <span className={styles.statValue}>{rupees(court.weekendPricePerHour || court.pricePerHour)}/hr</span>
                          </div>
                          {court.allowHalfCourtBooking && (
                            <div className={styles.statItem}>
                              <span className={styles.statLabel}>Half court</span>
                              <span className={styles.statValue}>{rupees(court.halfCourtPricePerHour)}/hr</span>
                            </div>
                          )}
                        </div>

                        <p className={!open || schedule.warn ? styles.setWarn : styles.setInfo}>
                          {open ? schedule.text : 'Paused: players can’t book this court'}
                        </p>
                        <button type="button" className={styles.manageBtn} onClick={() => handleManageSlots(court.id)}>
                          <Calendar size={18} /> Manage slots
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </>
              )}
            </div>
            {actionError && <p className={styles.actionError} role="alert">{actionError}</p>}
          </>
        ) : (
          <OwnerBookings key={todayKey} />
        )}
      </main>

      {isModalOpen && (
        <TurfModal turf={editingTurf} onClose={() => setIsModalOpen(false)} onRefresh={fetchTurfs} />
      )}

      {isCourtModalOpen && (
        <CourtModal
          turfId={myTurf.id}
          court={editingCourt}
          onClose={() => setIsCourtModalOpen(false)}
          onRefresh={fetchTurfs}
          onUseCourtSet={() => { setIsCourtModalOpen(false); setSetModal({ open: true, set: null }); }}
        />
      )}

      {setModal.open && myTurf && (
        <CourtSetModal
          turfId={myTurf.id}
          set={setModal.set}
          courtCount={setModal.set ? (myTurf.courts || []).filter((c: any) => c.courtSetId === setModal.set?.id).length : 0}
          onClose={() => setSetModal({ open: false, set: null })}
          onRefresh={fetchTurfs}
        />
      )}

      {isSlotModalOpen && activeCourtId && (
        <ManageSlotsModal
          courtId={activeCourtId}
          onClose={() => setIsSlotModalOpen(false)}
          onRefresh={fetchTurfs}
        />
      )}

      {isSlotModalOpen && activeCourtSetId && (
        <ManageSlotsModal
          courtSetId={activeCourtSetId}
          onClose={() => setIsSlotModalOpen(false)}
          onRefresh={fetchTurfs}
        />
      )}

      {showOfflineModal && (
        <OfflineBookingModal onClose={() => setShowOfflineModal(false)} onRefresh={() => { setTodayKey((k) => k + 1); return fetchTurfs(true); }} />
      )}
    </div>
  );
};

export default OwnerTurfs;
