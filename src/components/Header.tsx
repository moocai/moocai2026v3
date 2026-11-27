import { useState, useEffect } from 'react';
import { Link as RouterLink, useNavigate, useLocation } from 'react-router-dom';
import { Menu as MenuIcon, Close as CloseIcon, Logout as LogoutIcon, KeyboardArrowDown as KeyboardArrowDownIcon } from '@mui/icons-material';
import SchoolIcon from '@mui/icons-material/School';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import { AppBar, Toolbar, Box, Typography, Button, IconButton, Stack, Divider, alpha, Menu, MenuItem } from '@mui/material';
import { authService } from '../services/authService';
import { useTranslation } from 'react-i18next';
import { ThemeToggleButton } from './ThemeToggleButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { UserAvatarMenu } from './UserAvatarMenu';
import { useThemeMode } from '../hooks/useTheme';
import { NotificationBell } from './NotificationBell';
import { StarScore } from './StarScore';
import { headerHeightFor, isCodingRoute } from '../layouts/headerHeight';
// Punts del servidor (els mateixos que el leaderboard i la pàgina d'activitat)
import { usePoints } from '../utils/pointsSync';
import { useAllCourses } from '../hooks/useCourses';
import { isCourseProfessor, teacherViewPath } from '../utils/courseRole';
import { recentCourse } from '../utils/lastCourse';
const logo = '/img/logo.webp';
const logoSet = '/img/logo.webp';

/** Pastilla d'estrelles (la puntuació), pensada per anar al costat de l'àvia. */
function PointsBadge({ points }: { points: number }) {
  const { mode } = useThemeMode();
  return (
    <Box
      sx={{
        display: 'flex', alignItems: 'center', gap: 0.5,
        px: 1, height: 32, borderRadius: 999, flexShrink: 0,
        bgcolor: alpha('#8400ff', 0.15), border: '1px solid', borderColor: mode === 'light' ? '#000' : '#fff',
      }}
    >
      <StarScore value={points} sx={{ fontSize: '0.85rem', fontWeight: 900, color: 'text.primary', lineHeight: 1 }} />
    </Box>
  );
}

/** Botó de capçalera (vista d'alumne d'un curs on s'és professor): passa a la vista de professor. */
function TeacherViewButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  const label = t('dashboard.view_teacher');
  return (
    <IconButton
      onClick={onClick}
      aria-label={label}
      title={label}
      sx={{
        width: 40, height: 40,
        bgcolor: 'action.hover',
        border: 2,
        borderColor: 'divider',
        '&:hover': { bgcolor: 'action.selected', borderColor: 'primary.main' },
      }}
    >
      <SchoolIcon sx={{ fontSize: 24, color: 'primary.main' }} />
    </IconButton>
  );
}

export function Header() {
  const { t } = useTranslation();
  const { mode } = useThemeMode();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navAnchor, setNavAnchor] = useState<HTMLElement | null>(null);
  const points = usePoints();
  const navigate = useNavigate();
  const location = useLocation();
  // Problema de codi: capçalera més baixa perquè l'alumne tingui més espai per al codi
  const compact = isCodingRoute(location.pathname);
  const headerHeight = headerHeightFor(location.pathname);
  // "Tauler" només dins d'un curs (i al mateix tauler): obre el tauler d'aquell curs.
  // El curs surt de l'adreça: /courses/<curs>/... o, al tauler d'un curs, ?course=<curs>.
  const onDashboard = location.pathname === '/dashboards/student';
  const dashboardCourse = onDashboard ? new URLSearchParams(location.search).get('course') : null;
  const courseInPath = /^\/courses\/([^/]+)/.exec(location.pathname)?.[1]
    ?? (dashboardCourse ? encodeURIComponent(dashboardCourse) : undefined);
  const dashboardTarget = onDashboard ? `${location.pathname}${location.search}`
    : courseInPath ? `/dashboards/student?course=${encodeURIComponent(decodeURIComponent(courseInPath))}` : null;
  // "Enquestes", com a algorien, només dins d'un curs: són de cada curs
  const surveysTarget = courseInPath ? `/courses/${courseInPath}/surveys` : null;
  // "Drive": fitxers generals del curs (els de cada tema són a la pestanya Fitxers del curs)
  const driveTarget = courseInPath ? `/courses/${courseInPath}/drive` : null;
  // "Reptes" (de ML): només als cursos que en tenen
  // Curs per a "tornar al curs": el de l'adreça; fora d'un curs (perfil, avisos...), l'últim
  // on s'ha fet alguna cosa, si encara hi té accés.
  const recentSlug = isLoggedIn && !courseInPath ? recentCourse() : null;
  const courses = useAllCourses(isLoggedIn && (!!courseInPath || !!recentSlug));
  const currentCourse = courseInPath ? courses.data?.find((c) => c.slug === decodeURIComponent(courseInPath)) : undefined;
  const recentCourseData = recentSlug ? courses.data?.find((c) => c.slug === recentSlug) : undefined;
  const backCourseSlug = courseInPath ?? (recentCourseData ? encodeURIComponent(recentSlug!) : undefined);
  const backCourseTitle = (currentCourse ?? recentCourseData)?.title;
  const courseTarget = backCourseSlug ? `/courses/${backCourseSlug}` : null;
  // Botó "anar al curs", sempre a la vista (no cal obrir el menú). A la pàgina del curs no surt.
  const showCourseButton = isLoggedIn && !!courseTarget
    && decodeURIComponent(location.pathname.replace(/\/$/, '')) !== decodeURIComponent(courseTarget);
  const courseLabel = backCourseTitle ?? t('nav.course');
  const goToCourse = () => { if (courseTarget) { setMobileOpen(false); navigate(courseTarget); } };
  const courseAllowsChallenges = currentCourse?.allowsChallenges === true;
  const challengesTarget = courseAllowsChallenges ? `/courses/${courseInPath}/challenges` : null;
  // "Exàmens": només si l'alumnat del curs en té algun
  const courseHasExams = currentCourse?.hasExams === true;
  const examsTarget = courseHasExams ? `/courses/${courseInPath}/exams` : null;

  const handleDrawerToggle = () => setMobileOpen(!mobileOpen);

  const scrollToCourses = () => {
    setMobileOpen(false); 
    const performScroll = () => {
      const element = document.getElementById('courses');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    };

    if (location.pathname !== '/') {
      navigate('/', { state: { scrollTo: 'courses' } });
    } else {
      performScroll();
    }
  };

  // Quin botó de navegació queda actiu segons l'adreça actual
  const activeNav = (() => {
    if (location.pathname === '/') return 'courses';
    if (location.pathname.startsWith('/dashboards')) return 'dashboard';
    if (location.pathname.includes('/surveys')) return 'surveys';
    if (location.pathname.includes('/drive')) return 'drive';
    if (location.pathname.includes('/challenges')) return 'challenges';
    if (location.pathname.includes('/exams')) return 'exams';
    return null;
  })();

  // Botons de navegació que formen el toggle (només surten si estan disponibles)
  const navItems: { key: string; label: string; onClick: () => void }[] = [
    // Sense sessió no hi ha menú: la pàgina d'inici ja mostra els cursos
    ...(isLoggedIn ? [{ key: 'courses', label: t('dashboard.my_courses'), onClick: scrollToCourses }] : []),
    ...(isLoggedIn && dashboardTarget ? [{ key: 'dashboard', label: t('dashboard.title'), onClick: () => navigate(dashboardTarget) }] : []),
    ...(isLoggedIn && surveysTarget ? [{ key: 'surveys', label: t('surveys.title'), onClick: () => navigate(surveysTarget) }] : []),
    ...(isLoggedIn && driveTarget ? [{ key: 'drive', label: t('drive.title'), onClick: () => navigate(driveTarget) }] : []),
    ...(isLoggedIn && challengesTarget ? [{ key: 'challenges', label: t('challenges.title'), onClick: () => navigate(challengesTarget) }] : []),
    ...(isLoggedIn && examsTarget ? [{ key: 'exams', label: t('exams.title'), onClick: () => navigate(examsTarget) }] : []),
  ];

  // El rol és per curs: el botó de vista de professor només surt dins d'un curs on
  // l'usuari és professor (a un alumne del curs no li surt).
  const canSwitchToTeacher = isLoggedIn && isCourseProfessor(currentCourse);
  const goToTeacherView = () => {
    if (!currentCourse) return;
    setMobileOpen(false);
    navigate(teacherViewPath(currentCourse.slug || currentCourse.id, currentCourse.title));
  };

  const checkAuth = () => {
    const token = localStorage.getItem('token');
    const currentStudent = localStorage.getItem('currentStudent');
    setIsLoggedIn(!!token || !!currentStudent);
    if (currentStudent) {
      try { setStudentName(JSON.parse(currentStudent).name); } catch { setStudentName(''); }
    } else {
      setStudentName('');
    }
  };

  useEffect(() => {
    checkAuth();

    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    window.addEventListener('storage', checkAuth);
    window.addEventListener('auth-state-change', checkAuth);
    return () => {
      window.removeEventListener('storage', checkAuth);
      window.removeEventListener('auth-state-change', checkAuth);
      document.body.style.overflow = 'unset';
    };
  }, [location, mobileOpen]);

  const handleLogout = () => {
    authService.logout();
    setIsLoggedIn(false);
    setMobileOpen(false);
    window.dispatchEvent(new Event('authChange'));
    navigate('/');
  };

  const commonButtonStyle = {
    color: 'text.primary',
    fontWeight: 800,
    textTransform: 'none',
    fontSize: compact ? '0.9rem' : '1rem',
    height: compact ? 32 : 40,
    '&:hover': { color: 'primary.main', bgcolor: 'transparent' }
  };

  return (
    <>
      <AppBar position="sticky" sx={{width: '100%', bgcolor: mode === 'fancy' ? '#000000' : mode === 'dark' ? '#1f2937' : 'white', zIndex: 1400, borderBottom: mode === 'fancy' ? '1px solid white' : 'none', boxShadow: mode === 'fancy' ? 'none' : compact ? '0 1px 16px #8400ff' : '0 1px 40px #8400ff'}}>
        <Toolbar sx={{ px: { xs: 2, md: compact ? 3 : 8 }, height: headerHeight, minHeight: { xs: headerHeight, sm: headerHeight }, display: 'flex', justifyContent: 'space-between' }}>
          
          {/* LOGO */}
        <Box component={RouterLink} to="/" state={{ fromNav: true }} sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'row' }, alignItems: 'center', gap: { xs: 0.5, md: 1.5 }, textDecoration: 'none' }}>
            <Box component="img" src={logo} srcSet={logoSet} alt="Rocket" width={115} height={50} fetchPriority="high" decoding="async" sx={{ height: { xs: compact ? 17 : 22, md: compact ? 28 : 50 }, width: 'auto', transform: { xs: 'rotate(-90deg)', md: 'none' }, transition: 'transform 0.5s' }} />
            <Stack direction="row" sx={{ alignItems: 'baseline' }}>
              <Typography variant="h5" component="span" sx={{ fontWeight: 900, color: 'text.primary', ...(compact && { fontSize: '1.15rem' })}}>Algorien</Typography>
            </Stack>
          </Box>

          {/* DESKTOP NAV */}
          <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: compact ? 2 : 3, mr: compact ? 0 : -5}}>
            {showCourseButton && (
              <Button
                onClick={goToCourse}
                startIcon={<MenuBookIcon />}
                title={t('course.go_to_course')}
                sx={{ ...commonButtonStyle, px: 1.5, maxWidth: 260 }}
              >
                <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{courseLabel}</Box>
              </Button>
            )}
            {/* Una sola opció: botó directe (un desplegable d'un sol element no té sentit) */}
            {navItems.length === 1 && (
              <Button onClick={navItems[0].onClick} sx={{ ...commonButtonStyle, px: 1.5 }}>{navItems[0].label}</Button>
            )}
            {navItems.length > 1 && (<>
            <Button
              onClick={(e) => setNavAnchor(navAnchor ? null : e.currentTarget)}
              endIcon={
                <KeyboardArrowDownIcon
                  sx={{ transition: 'transform 0.2s ease', transform: navAnchor ? 'rotate(180deg)' : 'none' }}
                />
              }
              sx={{ ...commonButtonStyle, px: 1.5 }}
            >
              {navItems.find((item) => item.key === activeNav)?.label ?? t('nav.menu')}
            </Button>
            <Menu
              anchorEl={navAnchor}
              open={!!navAnchor}
              onClose={() => setNavAnchor(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
              transformOrigin={{ vertical: 'top', horizontal: 'left' }}
              slotProps={{ paper: { sx: { mt: 3, minWidth: 200, borderRadius: 2 } } }}
            >
              {navItems.map((item) => (
                <MenuItem
                  key={item.key}
                  selected={item.key === activeNav}
                  onClick={() => { item.onClick(); setNavAnchor(null); }}
                  sx={{ fontWeight: item.key === activeNav ? 900 : 700, gap: 1 }}
                >
                  {item.label}
                </MenuItem>
              ))}
            </Menu>
            </>)}

            {!isLoggedIn && (
              <Button onClick={() => navigate('/login')} sx={commonButtonStyle}>{t('auth.access')}</Button>
            )}

            <ThemeToggleButton />
            {!studentName && <LanguageSwitcher />}
            {studentName && <PointsBadge points={points} />}
            {isLoggedIn && <NotificationBell />}
            {canSwitchToTeacher && <TeacherViewButton onClick={goToTeacherView} />}
            {/* Aquí s'integra el menú d'avatar de l'usuari amb la imatge del header */}
            {studentName && <UserAvatarMenu studentName={studentName} />}

            {isLoggedIn && (
              <IconButton
                onClick={handleLogout}
                aria-label={t('auth.logout')}
                sx={{ color: 'error.main', width: 40, height: 40, borderRadius: '10px', '&:hover': { color: 'error.dark', bgcolor: 'action.hover' } }}
              >
                <LogoutIcon />
              </IconButton>
            )}
          </Box>

          {/* MOBILE CONTROLS */}
          <Stack direction="row" spacing={1} sx={{ display: { md: 'none' }, alignItems: 'center' }}>
            <ThemeToggleButton />
            {showCourseButton && (
              <IconButton onClick={goToCourse} aria-label={`${t('course.go_to_course')}: ${courseLabel}`} title={courseLabel} sx={{ color: 'primary.main' }}>
                <MenuBookIcon />
              </IconButton>
            )}
            {isLoggedIn && <NotificationBell />}
            {canSwitchToTeacher && <TeacherViewButton onClick={goToTeacherView} />}
            {/* Si vols que l'avatar també surti a mòbil abans d'obrir el menú */}
            {studentName && <UserAvatarMenu studentName={studentName} />}
            <IconButton sx={{ color: 'text.primary' }} onClick={handleDrawerToggle} aria-label={mobileOpen ? t('nav.close_menu') : t('nav.open_menu')}>
              {mobileOpen ? <CloseIcon fontSize="large" /> : <MenuIcon fontSize="large" />}
            </IconButton>
          </Stack>
        </Toolbar>
      </AppBar>

      {/* MOBILE MENU OVERLAY */}
      {mobileOpen && (
          <Box className="mobile-menu-enter" sx={{position: 'fixed', top: headerHeight,left: 0,right: 0,bottom: 0,width: '100vw',height: `calc(100vh - ${headerHeight}px)`,bgcolor: 'background.default', zIndex: 1300, display: 'flex', flexDirection: 'column', alignItems: 'center', overflowY: 'auto', pt: 4, pb: 6}}>
            <Stack spacing={4} sx={{ width: '85%', alignItems: 'center' }}>

              {/* 1. Cursos + Dashboard + nom usuari */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2, width: '100%', flexWrap: 'wrap' }}>
                {navItems.map((item) => {
                  const active = item.key === activeNav;
                  return (
                    <Button
                      key={item.key}
                      onClick={() => { item.onClick(); setMobileOpen(false); }}
                      sx={{
                        color: active ? 'primary.main' : 'text.secondary',
                        fontWeight: active ? 900 : 700,
                        fontSize: '1.1rem',
                        textTransform: 'none',
                        py: 1,
                        px: 2,
                        borderRadius: 999,
                        border: '1px solid',
                        borderColor: active ? '#8400ff' : 'divider',
                      }}
                    >
                      {item.label}
                    </Button>
                  );
                })}
                {isLoggedIn && (
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                    <PointsBadge points={points} />
                    <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: 'text.secondary' }}>
                      {studentName}
                    </Typography>
                  </Stack>
                )}
              </Box>

              <Divider sx={{ width: '100%', opacity: 0.1 }} />

              {/* 2. Accedir */}
              {!isLoggedIn && (
                <>
                  <Button fullWidth onClick={() => { navigate('/login'); setMobileOpen(false); }} sx={{ ...commonButtonStyle, py: 2, fontSize: '1.1rem' }}>{t('auth.access').toUpperCase()}</Button>
                  <Divider sx={{ width: '100%', opacity: 0.1 }} />
                </>
              )}

              {/* 3. Language */}
              <Box sx={{ textAlign: 'center' }}>
                <LanguageSwitcher />
              </Box>

              <Divider sx={{ width: '100%', opacity: 0.1 }} />

              {/* 4. Sortir */}
              {isLoggedIn && (
                <Button fullWidth color="error" startIcon={<LogoutIcon />} onClick={handleLogout} sx={{ fontWeight: 800, textTransform: 'none' }}>
                  {t('auth.logout')}
                </Button>
              )}

            </Stack>
          </Box>
        )}
    </>
  );
}
