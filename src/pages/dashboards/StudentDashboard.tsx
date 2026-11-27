import {Suspense, useState, useEffect, useMemo, useCallback, type FormEvent} from 'react';
import {useNavigate, useSearchParams, useLocation, Navigate, Link as RouterLink} from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import {useQueryClient} from '@tanstack/react-query';
import {Box, Container, Typography, Stack, CircularProgress, Skeleton, Tabs, Tab, IconButton, Button, useMediaQuery, Tooltip, Divider, Menu, MenuItem, ListItemIcon, ListItemText, Grid} from '@mui/material';
import {Public as PublicIcon, LockOutlined as LockIcon, School as SchoolIcon, ExpandMore as ExpandMoreIcon, ArrowForward as ArrowForwardIcon, RestartAlt as RestartAltIcon, Code as CodeIcon, FactCheckOutlined as FactCheckOutlinedIcon, QuizOutlined as QuizOutlinedIcon, AutoAwesome as AutoAwesomeIcon} from '@mui/icons-material';
import {api} from '../../services/api';
import {authService} from '../../services/authService';
import {useTranslation} from 'react-i18next';
import {useNotifications} from '../../contexts/NotificationContext';
import {Login} from '../../features/student/Login';
import {Student, Topic, Course} from '../../features/student/types';
import { courseService } from '../../services/courseService';
import { useAllCourses, usePublicCourses, useCourseDetail, ALL_COURSES_KEY, PUBLIC_COURSES_KEY } from '../../hooks/useCourses';
import {useThemeMode} from '../../hooks/useTheme';
import ParticlesBackground from '../../components/ParticlesBackground';
import ProtectedAvatar from '../../components/ProtectedAvatar';
import { StarScore } from '../../components/StarScore';
import { courseImages } from '../../data/courses';
import { preloadImage, userAvatarUrl, myAvatarUrl, pruneAvatarCacheOnce } from '../../utils/avatarCache';
import { syncOwnPointsFromList, getBackendPoints, POINTS_EVENT } from '../../utils/pointsSync';
import { userKey } from '../../services/topicTestAnswers';
import { recentCourse, lastActiveCourse } from '../../utils/lastCourse';
import { TopicProgressChart, type TopicProgressItem } from '../../features/student/TopicProgressChart';
import { CourseStatsCharts } from '../../features/student/CourseStatsCharts';
import { useSeriesColors } from '../../features/student/chartColors';
import { resolveSlug } from '../../hooks/useCourse';
import { getLocalizedText } from '../../utils/formatters';
import { useNoindex } from '../../hooks/useNoindex';

/** Nombre d'usuaris que es mostren al rànquing (només cal descarregar aquests). */
const LEADERBOARD_VISIBLE = 6;

const getProgress = (studentId: string): Record<string, boolean> => {
  const perStudent = JSON.parse(localStorage.getItem(`mooc_global_progress_${studentId}`) || '{}');
  const shared = JSON.parse(localStorage.getItem('mooc_shared_all_progress') || '{}');
  return { ...(shared[studentId] || {}), ...perStudent };
};

const NO_COURSES: Course[] = [];

// Selector d'àmbit i de curs (Públics/Privats/Assignats + pestanyes de cursos), amagat de
// moment sense esborrar-lo: el tauler mostra el curs on l'usuari ha treballat per última
// vegada. Es fa amb un interruptor i no comentant-lo perquè el codi que només fa servir ell
// (estat, menú, reiniciar el curs...) seguiria compilant-se i no donaria errors de no usat.
const SHOW_COURSE_SWITCHER = false;
// "Següent" (el pròxim problema i test per fer) amagat: al seu lloc hi ha el rendiment per tema
// (l'antiga pàgina "Més estadístiques"). Interruptor pel mateix motiu que el de dalt.
const SHOW_NEXT_UP = false;

/** Les tres llistes de cursos que es poden veure als tabs. */
export type CourseScope = 'public' | 'private' | 'assigned';

const SCOPES: CourseScope[] = ['public', 'private', 'assigned'];

const SCOPE_META: Record<CourseScope, { labelKey: string; fallback: string }> = {
  public: { labelKey: 'dashboard.public_courses', fallback: 'Públics' },
  private: { labelKey: 'dashboard.private_courses', fallback: 'Privats' },
  assigned: { labelKey: 'dashboard.assigned_courses', fallback: 'Assignats' },
};

/** Icona associada a cada àmbit. */
function ScopeIcon({ scope }: { scope: CourseScope }) {
  if (scope === 'public') return <PublicIcon fontSize="small" />;
  if (scope === 'private') return <LockIcon fontSize="small" />;
  return <SchoolIcon fontSize="small" />;
}

function filterByScope(courses: Course[], scope: CourseScope): Course[] {
  if (scope === 'public') return courses.filter((c) => c.isPublic !== false);
  if (scope === 'private') return courses.filter((c) => c.isPublic === false);
  return courses;
}

/** Afegeix els `topics` del detall obtingut de la cache de React Query al curs. */
function withCourseDetail(course: Course, detail: any): Course {
  if (!detail?.content) return course;
  const topics: Topic[] = (detail.content || []).map((topic: any) => ({
    id: topic.id ?? topic.slug,
    title: topic.title,
    lessons: (topic.subTopics || []).map((st: any) => ({
      id: st.problemSlug,
      title: st.subtitle,
      theoryInstructions: st.text,
      challenge: st.text,
      type: st.type,
      choices: st.choices,
      precode: st.precode,
      difficulty: st.difficulty,
      score: st.score,
    })),
  }));
  return { ...course, topics };
}

/** Clau on es recorda l'últim curs i filtre que l'usuari estava mirant. */
const LAST_COURSE_KEY = 'mooc_dashboard_last_course';

function readLastCourse(): { slug?: string; scope?: string } | null {
  try {
    const raw = localStorage.getItem(userKey(LAST_COURSE_KEY));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function savedScope(saved: { scope?: string } | null): CourseScope {
  return saved?.scope === 'private' || saved?.scope === 'assigned' ? saved.scope : 'public';
}

function writeLastCourse(slug: string | undefined, scope: string) {
  try { localStorage.setItem(userKey(LAST_COURSE_KEY), JSON.stringify({ slug, scope })); } catch { /* mode privat */ }
}

/** Una fila del leaderboard. */
type RankedStudent = { id: string; name: string; username?: string; userId?: string; points: number };

function toRanking(data: any[]): RankedStudent[] {
  const firstNumber = (row: any, keys: string[]): number => {
    for (const k of keys) {
      const value = Number(row?.[k]);
      if (row?.[k] != null && !Number.isNaN(value)) return value;
    }
    return 0;
  };
  return data
    .map((row, i) => {
      const user = row?.user ?? row;
      return {
        id: String(user?.id ?? user?.user_id ?? user?.username ?? i),
        name: String(user?.username ?? user?.name ?? user?.full_name ?? user?.first_name ?? row?.username ?? '?'),
        username: String(user?.username ?? user?.name ?? ''),
        // Id de l'usuari: és el que identifica el membre a les URLs (avatar).
        userId: (user?.user_id ?? user?.id) != null ? String(user?.user_id ?? user?.id) : undefined,
        points: firstNumber(row, ['points', 'score', 'total_points', 'total_score', 'stars', 'grade']),
      };
    })
    .sort((a, b) => b.points - a.points);
}

export default function StudentDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  // `?course=<slug>`: el tauler d'un curs concret (l'enllaç "Tauler" del menú des d'un curs)
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const courseParam = searchParams.get('course');
  const { addNotification } = useNotifications();
  const { mode } = useThemeMode();
  const seriesColors = useSeriesColors();
  const [, setActionLoading] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  // Progrés local: el valor no es llegeix aquí, però en carregar-lo es torna a pintar (el % de
  // reserva, sense dades del servidor, el llegeix del navegador)
  const [, setDbProgress] = useState<Record<string, boolean>>({});
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  // Després d'iniciar sessió, mentre es decideix on anar (el curs o "Els meus cursos"): el tauler
  // no es mostra ni toca l'adreça. Si ho fes, el seu `?course=` podia arribar després de la
  // navegació cap al curs i deixar l'usuari al tauler.
  const [leavingAfterLogin, setLeavingAfterLogin] = useState(false);
  const [courseTabIndex, setCourseTabIndex] = useState(0);
  // L'àmbit es recupera de seguida (sense esperar les llistes): així només es
  // demana la llista de cursos públics si realment és la que es veu.
  // Sense el selector de cursos, el tauler és dels cursos propis (els públics no tenen rànquing ni progrés)
  const [scope, setScope] = useState<CourseScope>(() => (SHOW_COURSE_SWITCHER ? savedScope(readLastCourse()) : 'assigned'));
  const [scopeAnchor, setScopeAnchor] = useState<null | HTMLElement>(null);
  const [ranking, setRanking] = useState<RankedStudent[]>([]);
  // L'endpoint d'avatar d'un membre exigeix que qui el demana sigui alumne del curs.
  // Amb un compte de professorat respon 403: en aquest cas es mostren les inicials.
  const [canLoadMemberAvatars, setCanLoadMemberAvatars] = useState(false);
  const [restored, setRestored] = useState(false);
  const queryClient = useQueryClient();

  const isLoggedIn = selectedStudent != null;
  useNoindex(isLoggedIn);
  const assignedQuery = useAllCourses(isLoggedIn);
  const publicQuery = usePublicCourses(isLoggedIn && (scope === 'public' || scopeAnchor != null));

  // Mateixa referència mentre no hi ha dades: un `[]` nou a cada render canviaria les
  // dependències dels memos i efectes de sota a cada render (bucle de renders sense sessió).
  const assignedList = assignedQuery.data ?? NO_COURSES;
  const publicList = publicQuery.data ?? NO_COURSES;
  const scopeSource = scope === 'public' ? publicList : assignedList;

  const visibleCourses = useMemo(
    () => filterByScope(scopeSource, scope),
    [scopeSource, scope],
  );

  const currentSlug = visibleCourses[courseTabIndex]?.slug;
  // Fins que no s'ha restaurat el curs recordat no es demana cap detall
  // (evita baixar el del primer tab i tot seguit el del curs bo).
  // Sense sessió no es demana res: els endpoints del curs requereixen token i farien 401.
  // Primer es valida el token amb la llista de cursos: si és caducat, no s'arriba a
  // demanar el detall ni les estadístiques (que farien més 401 inútils).
  const detailQuery = useCourseDetail(
    restored && isLoggedIn && assignedQuery.isSuccess ? currentSlug : undefined,
  );

  const [firstDetailShown, setFirstDetailShown] = useState(false);
  useEffect(() => { if (detailQuery.data) setFirstDetailShown(true); }, [detailQuery.data]);

  const assignedCourses = useMemo(
    () => assignedList.map((c) => (c.slug === currentSlug ? withCourseDetail(c, detailQuery.data) : c)),
    [assignedList, currentSlug, detailQuery.data],
  );
  const publicCourses = useMemo(
    () => publicList.map((c) => (c.slug === currentSlug ? withCourseDetail(c, detailQuery.data) : c)),
    [publicList, currentSlug, detailQuery.data],
  );

const isMdUp = useMediaQuery('(max-height:900px)');
  const isFhdUp = useMediaQuery('(min-width:1800px)');
  const isQhdUp = useMediaQuery('(min-width:2300px)');
  const isTallScreen = useMediaQuery('(min-height:1200px)');
  /* marge superior segons la mida del monitor: en 2560x1440 hi ha molt espai
     i en 1920x1080 en volem una mica més que en pantalls petites. */
  const topSpace = isQhdUp ? 12 : isFhdUp ? 6 : 6;
  const tabsTopSpace = isTallScreen ? 10 : (isFhdUp || isQhdUp ? 8 : 0);

  const lang = i18n.language;
  const getText = (field: any): string => getLocalizedText(field, lang);

  const getCourseTopics = (course: Course): Topic[] => {
    if (course.topics && course.topics.length > 0) return course.topics;
    if (course.content && course.content.length > 0) {
      const lessons = course.content.flatMap((item: any) =>
        (item.subTopics || []).map((st: any) => ({
          id: st.problemSlug,
          title: st.subtitle,
          type: st.type,
          choices: st.choices,
          precode: st.precode,
        }))
      );
      return [{ title: '', lessons }];
    }
    return [];
  };

  const fetchProgress = useCallback(async (studentId: string) => {
    setActionLoading(true);
    const apiData = await api.getStudentProgress(studentId).catch(() => null);
    if (apiData && Object.keys(apiData).length > 0) {
      setDbProgress(apiData);
    } else {
      setDbProgress(getProgress(studentId));
    }
    setActionLoading(false);
  }, []);

  const courseAvatarUrl = useCallback((course: Course): string => {
    const courseTitleStr = getText(course.title);
    return (course.slug && courseImages[course.slug])
      || (courseTitleStr && courseImages[courseTitleStr])
      || `/api/v1/courses/${course.slug}/avatar/`;
  }, [lang]);

  useEffect(() => {
    // Els avatars dels cursos ja surten a les pestanyes: es demanen de seguida,
    // sense esperar que acabin de baixar tots els detalls (que és el que trigava).
    for (const c of assignedQuery.data ?? []) void preloadImage(courseAvatarUrl(c));
    for (const c of publicQuery.data ?? []) void preloadImage(courseAvatarUrl(c));
  }, [assignedQuery.data, publicQuery.data, courseAvatarUrl]);

  useEffect(() => {
    // Arrenca l'avatar de l'usuari i el del curs recordat abans de qualsevol
    // altra espera: en paral·lel amb la llista de cursos, no després.
    pruneAvatarCacheOnce();
    const lastCourseSlug = readLastCourse()?.slug;
    if (lastCourseSlug) void preloadImage(`/api/v1/courses/${lastCourseSlug}/avatar/`);
    // Avatar propi: /users/me/avatar/.
    void preloadImage(myAvatarUrl() ?? undefined);

    const saved = localStorage.getItem('currentStudent');
    const hasToken = !!localStorage.getItem('token');
    if (saved && !hasToken) {
      localStorage.removeItem('currentStudent');
      setSelectedStudent(null);
    } else if (saved) {
      const parsed = JSON.parse(saved);
      setSelectedStudent(parsed);
      void fetchProgress(parsed.id);
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        // En tornar a la pestanya es revaliden les llistes (poden haver canviat).
        queryClient.invalidateQueries({ queryKey: ALL_COURSES_KEY });
        queryClient.invalidateQueries({ queryKey: PUBLIC_COURSES_KEY });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const onProgress = () => {
      const savedSt = localStorage.getItem('currentStudent');
      if (savedSt) void fetchProgress(JSON.parse(savedSt).id);
    };
    document.addEventListener('lessonProgressUpdated', onProgress);
    window.addEventListener('storage', onProgress);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('lessonProgressUpdated', onProgress);
      window.removeEventListener('storage', onProgress);
    };
  }, [fetchProgress, queryClient]);

  useEffect(() => {
    const onAuthChange = () => {
      courseService.clearCache();
      // Un 401 esborra token i currentStudent, però l'estat de React encara tindria
      // l'alumne: cal buidar-lo o el dashboard continua demanant curs i estadístiques
      // sense credencials (i torna a rebre 401 en bucle).
      try {
        const saved = localStorage.getItem('currentStudent');
        setSelectedStudent(saved ? JSON.parse(saved) : null);
      } catch {
        setSelectedStudent(null);
      }
      if (!localStorage.getItem('token')) {
        setRanking([]);
        setCanLoadMemberAvatars(false);
      }
      queryClient.invalidateQueries({ queryKey: ALL_COURSES_KEY });
      queryClient.invalidateQueries({ queryKey: PUBLIC_COURSES_KEY });
      queryClient.removeQueries({ queryKey: ['course'] });
    };
    window.addEventListener('auth-state-change', onAuthChange);
    return () => window.removeEventListener('auth-state-change', onAuthChange);
  }, [queryClient]);

  // En iniciar sessió: a l'últim curs on s'ha fet alguna cosa (si fa poc i encara hi té
  // accés); si no, a "Els meus cursos" de la pàgina de cursos.
  const goAfterLogin = async () => {
    const slug = recentCourse();
    if (slug) {
      const lists = await Promise.all([
        queryClient.fetchQuery({ queryKey: ALL_COURSES_KEY, queryFn: () => courseService.getAllCourses() }),
        queryClient.fetchQuery({ queryKey: PUBLIC_COURSES_KEY, queryFn: () => courseService.getPublicCourses() }),
      ].map((p) => p.catch(() => [] as Course[])));
      if (lists.flat().some((c) => c.slug === resolveSlug(slug))) {
        navigate(`/courses/${slug}`, { replace: true });
        return;
      }
    }
    navigate('/', { replace: true, state: { scrollTo: 'courses' } });
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    try {
      const data = await authService.login(username, password);
      setLeavingAfterLogin(true);
      const student: Student = {
        id: data?.user?.id != null ? String(data.user.id) : username,
        name: data?.user?.name || username,
        email: data?.user?.email || username,
        role: 'student',
      };
      setSelectedStudent(student);
      localStorage.setItem('currentStudent', JSON.stringify(student));
      fetchProgress(student.id);
      courseService.clearCache();
      setUsername("");
      setPassword("");
      setLoginLoading(false);
      addNotification(t('notifications.welcome', { name: student.name }), 'success');
      window.dispatchEvent(new Event('auth-state-change'));
      await goAfterLogin();
    } catch (err: any) {
      setLeavingAfterLogin(false);
      setLoginError(true);
      setLoginLoading(false);
      addNotification(t('notifications.incorrect_pin'), 'error');
      setTimeout(() => setLoginError(false), 1500);
    }
  };

  const handleResetCourse = async (courseId: string) => {
    if (!selectedStudent || !window.confirm(t('dashboard.reset_course_confirm'))) return;
    try {
      setActionLoading(true);
      await api.resetCourse(selectedStudent.id, courseId);
      await fetchProgress(selectedStudent.id);
      addNotification(t('notifications.course_reset'), 'success');
    } catch (err) { addNotification(t('notifications.course_reset_error'), 'error'); }
    finally { setActionLoading(false); }
  };

  const getCourseProgress = (course: Course, studentId: string): number => {
    const topics = getCourseTopics(course);
    const totalLessons = topics.reduce((acc, topic) => acc + (topic.lessons?.length || 0), 0) || 0;
    if (totalLessons === 0) return 0;
    const studentData = getProgress(studentId);
    const done = topics.reduce((acc, topic) => acc + (topic.lessons?.filter(l => studentData[`${course.id}_${l.id}`] === true).length || 0), 0) || 0;
    if (done === 0) return 0;
    return Math.max(1, Math.round((done / totalLessons) * 100));
  };


  const currentCourses = scope === 'public' ? publicCourses : assignedCourses;
  const currentCourseWithDetail = filterByScope(currentCourses, scope)[courseTabIndex] || null;

  const persistSelection = (course: Course | undefined, nextScope: CourseScope) => {
    writeLastCourse(course?.slug, nextScope);
  };

  const pickScope = (nextScope: CourseScope) => {
    setScope(nextScope);
    setCourseTabIndex(0);
    setScopeAnchor(null);
    const source = nextScope === 'public' ? publicCourses : assignedCourses;
    persistSelection(filterByScope(source, nextScope)[0], nextScope);
  };

  // Restaura el curs recordat (de l'usuari) quan arriba la llista de l'àmbit actiu.
  // L'àmbit inicial es llegeix abans d'entrar, quan encara no se sap qui és l'usuari:
  // si el desat de l'usuari és un altre, primer es canvia d'àmbit.
  useEffect(() => {
    if (restored || !isLoggedIn || leavingAfterLogin) return;
    const saved = readLastCourse();
    if (SHOW_COURSE_SWITCHER && saved && savedScope(saved) !== scope) {
      setScope(savedScope(saved));
      return;
    }
    const query = scope === 'public' ? publicQuery : assignedQuery;
    if (!query.isFetched) return;
    // Sense selector: el curs on ha treballat per última vegada; si no, el que mirava al tauler
    const slug = SHOW_COURSE_SWITCHER ? saved?.slug : (courseParam ?? lastActiveCourse() ?? saved?.slug);
    const idx = slug ? visibleCourses.findIndex((c) => c.slug === slug) : -1;
    if (idx >= 0) setCourseTabIndex(idx);
    setRestored(true);
  }, [restored, isLoggedIn, leavingAfterLogin, scope, visibleCourses, publicQuery.isFetched, assignedQuery.isFetched]);

  // Ja dins del tauler, un altre `?course=` (p. ex. tornar enrere al navegador) canvia de curs
  useEffect(() => {
    if (!restored || !courseParam) return;
    const idx = visibleCourses.findIndex((c) => c.slug === courseParam);
    if (idx >= 0) setCourseTabIndex(idx);
  }, [restored, courseParam, visibleCourses]);

  // I a l'inrevés: l'adreça diu sempre de quin curs és el tauler (també si s'hi ha arribat sense
  // `?course=` i s'ha triat el curs recordat), perquè el menú hi mostri Enquestes, Drive...
  useEffect(() => {
    if (leavingAfterLogin || !restored || !currentSlug || currentSlug === courseParam) return;
    setSearchParams((params) => { params.set('course', currentSlug); return params; }, { replace: true });
  }, [leavingAfterLogin, restored, currentSlug, courseParam, setSearchParams]);

  const selectedStudentId = selectedStudent?.id;

  const loadRanking = useCallback(async () => {
    // El backend respon 403 als qui no estan matriculats al curs, així que el rànquing
    // només es demana per als cursos propis: segons `my_role` del curs i, si l'API no
    // l'envia, segons si és a la llista de cursos propis.
    const current = visibleCourses.find((c) => c.slug === currentSlug);
    const isOwnCourse = current?.myRole !== undefined
      ? current.myRole != null
      : (assignedQuery.data ?? []).some((c) => c.slug === currentSlug);
    if (!currentSlug || !selectedStudentId || !isOwnCourse) {
      // Sense curs propi seleccionat no es queda a pantalla el rànquing anterior.
      setRanking((prev) => (prev.length ? [] : prev));
      setCanLoadMemberAvatars(false);
      return;
    }
    try {
      const res: any = await courseService.getCourseLeaderboard(currentSlug);
      const list = Array.isArray(res) ? res : (res?.results || []);
      syncOwnPointsFromList(currentSlug, list, Array.isArray(res) ? undefined : res?.me); // header i leaderboard comparteixen els mateixos punts

      // `/members/{id}/avatar/` només respon si qui el demana és alumne del curs.
      // L'API diu si ho és amb `me` (null/absent = no alumne) i, si no hi és, amb `my_role`.
      const isProfessor = current?.myRole === 'professor';
      const isMember = Array.isArray(res)
        ? !isProfessor
        : (res && Object.prototype.hasOwnProperty.call(res, 'me') ? res.me != null : !isProfessor);
      setCanLoadMemberAvatars(isMember);

      const rankedList = toRanking(list);
      setRanking(rankedList);

      // Només demanem els avatars que es veuen i que podem demanar: així els de
      // dalt surten de seguida i no saturen la connexió amb centenars de peticions.
      if (isMember) {
        const rankingAvatars = rankedList
          .slice(0, LEADERBOARD_VISIBLE)
          .filter((s): s is RankedStudent & { userId: string } => Boolean(s.userId))
          .map(s => userAvatarUrl(s.userId, currentSlug!));
        void Promise.all(rankingAvatars.map(url => preloadImage(url)));
      }
    } catch {
      // Si falla la petició es conserva el rànquing anterior (no el buidem)
      setCanLoadMemberAvatars(false);
    }
  }, [currentSlug, selectedStudentId, assignedQuery.data, visibleCourses]);

  useEffect(() => {
    void loadRanking();
  }, [loadRanking]);

  // En canviar de curs no es reutilitza el permís de l'anterior: fins que no arribi
  // el rànquing nou, els avatars es mostren com a inicials i no es demanen.
  useEffect(() => {
    setCanLoadMemberAvatars(false);
  }, [currentSlug]);

  // Els punts del rànquing els calcula el backend, així que es torna a preguntar
  // quan hi ha novetats: activitat desada (mateixa pestanya o altra), canvi de
  // curs o retorn a la pestanya. Amb debounce per agrupar rafegues d'esdeveniments.
  useEffect(() => {
    let timer: number | undefined;
    let timer2: number | undefined;
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      if (timer2) window.clearTimeout(timer2);
      timer = window.setTimeout(() => { void loadRanking(); }, 400);
      // Segon refresc: el backend pot trigar uns segons a recalcular els punts
      timer2 = window.setTimeout(() => { void loadRanking(); }, 3000);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };

    window.addEventListener('lessonProgressUpdated', schedule);
    window.addEventListener('storage', schedule);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (timer) window.clearTimeout(timer);
      if (timer2) window.clearTimeout(timer2);
      window.removeEventListener('lessonProgressUpdated', schedule);
      window.removeEventListener('storage', schedule);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadRanking]);

  // Sincronització amb el header: quan es publiquen punts nous (p. ex. en acabar una
  // activitat), la fila de l'alumne al rànquing agafa el mateix valor i es reordena.
  useEffect(() => {
    if (!currentSlug || !selectedStudentId) return;
    const studentName = selectedStudent?.name;
    const apply = () => {
      const pts = getBackendPoints(selectedStudentId)[currentSlug];
      if (pts == null) return;
      setRanking((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          const isMe = r.id === selectedStudentId || (!!studentName && r.name === studentName);
          if (isMe && r.points !== pts) { changed = true; return { ...r, points: pts }; }
          return r;
        });
        return changed ? next.sort((a, b) => b.points - a.points) : prev;
      });
    };
    window.addEventListener(POINTS_EVENT, apply);
    return () => window.removeEventListener(POINTS_EVENT, apply);
  }, [currentSlug, selectedStudentId, selectedStudent?.name]);

  // Les mateixes xifres que el servidor (progrés propi per tema i pistes d'IA del curs), no les
  // del navegador: `null` si el backend no les envia.
  const serverStats = useMemo(() => {
    const detail = detailQuery.data;
    const topics: any[] = detail?.content ?? [];
    if (!topics.some((topic) => topic.problemCounts && topic.myProgress)) return null;
    const sum = { codingTotal: 0, codingAccepted: 0, testTotal: 0, testsAnswered: 0, testsCorrect: 0 };
    for (const topic of topics) {
      sum.codingTotal += topic.problemCounts?.coding ?? 0;
      sum.testTotal += topic.problemCounts?.test ?? 0;
      sum.codingAccepted += topic.myProgress?.coding_accepted ?? 0;
      sum.testsAnswered += topic.myProgress?.tests_answered ?? 0;
      sum.testsCorrect += topic.myProgress?.tests_correct ?? 0;
    }
    const total = sum.codingTotal + sum.testTotal;
    const completed = sum.codingAccepted + sum.testsAnswered;
    return {
      ...sum,
      // Com la barra de "Els meus cursos": problemes resolts (acceptats o tests contestats) sobre el total
      progress: total > 0 ? Math.round((completed / total) * 100) : 0,
      hints: detail?.my_ai_hints?.enabled ? detail.my_ai_hints : null,
    };
  }, [detailQuery.data]);

  const loading =
    assignedQuery.isLoading ||
    (scope === 'public' && publicQuery.isLoading) ||
    // Pantalla de càrrega només per al primer detall; en canviar de curs el
    // panell s'omple quan arriba (sense tornar a tapar tota la pàgina).
    (detailQuery.isLoading && !firstDetailShown);

  // Sense sessió el tauler és a /login (i el registre a /register); amb sessió, /login i
  // /register porten on porta entrar a la web (el curs recent o "Els meus cursos").
  const hasSession = !!localStorage.getItem('token') && !!localStorage.getItem('currentStudent');
  const onAuthPage = location.pathname === '/login' || location.pathname === '/register';
  if (!leavingAfterLogin && !hasSession && !onAuthPage) return <Navigate to="/login" replace />;
  if (!leavingAfterLogin && hasSession && onAuthPage) return <Navigate to="/" replace />;

  if (loading) return <DashboardSkeleton />;

  const currentCourse = currentCourseWithDetail;
  const currentProgress = serverStats
    ? serverStats.progress
    : currentCourse && selectedStudent ? getCourseProgress(currentCourse, selectedStudent.id) : 0;
  // "Següent": el primer problema de programació sense acceptar i el primer test sense contestar,
  // començant pel tema en curs (o l'últim) i, si ja està fet, pels anteriors (del més recent).
  // Amb l'estat propi de cada problema que envia el servidor; `null` si no l'envia.
  const nextUp = (() => {
    const content: any[] = detailQuery.data?.content ?? [];
    const subs = content.flatMap((topic: any) => topic.subTopics || []);
    if (!subs.length || subs.every((p: any) => p.mySolution === undefined)) return null;
    const currentIdx = content.findIndex((topic: any) => topic.current);
    const start = currentIdx >= 0 ? currentIdx : content.length - 1;
    const order = [content[start], ...content.slice(0, start).reverse()].filter(Boolean);
    const find = (isTest: boolean, pending: (p: any) => boolean) => {
      for (const topic of order) {
        const problem = (topic.subTopics || []).find((p: any) => (p.type === 'test') === isTest && pending(p));
        if (problem) return { slug: problem.problemSlug, title: getText(problem.subtitle), topic: getText(topic.title), topicId: String(topic.id), attempted: !!problem.mySolution };
      }
      return null;
    };
    return {
      coding: find(false, (p) => p.mySolution?.status !== 'accepted'),
      test: find(true, (p) => !p.mySolution),
    };
  })();

  // Gràfic per tema, amb les xifres del servidor (només els temes amb algun problema)
  const chartTopics: TopicProgressItem[] = (detailQuery.data?.content ?? [])
    .filter((topic: any) => topic.problemCounts && (topic.problemCounts.coding > 0 || topic.problemCounts.test > 0))
    .map((topic: any) => ({
      id: String(topic.id),
      title: getText(topic.title),
      current: !!topic.current,
      coding: { total: topic.problemCounts.coding, done: topic.myProgress?.coding_accepted ?? 0 },
      tests: { total: topic.problemCounts.test, done: topic.myProgress?.tests_answered ?? 0 },
    }));

  const openTopic = (tab: number, topicId: string) => {
    if (!currentCourse?.slug) return;
    try {
      // 1. Guardar la pestanya (1 per Programació, 2 per Tests)
      localStorage.setItem(`mooc_tab_${currentCourse.slug}`, JSON.stringify(tab));
      // 2. Guardar el tema seleccionat perquè CourseLessons el llegeixi
      if (topicId) {
        localStorage.setItem(`mooc_selected_topic_${currentCourse.slug}`, JSON.stringify(topicId));
      }
    } catch { /* mode privat */ }
    
    // Navegar directament a la vista de lliçons passant el lessonId per URL per assegurar resposta immediata
    navigate(`/courses/${currentCourse.slug}?lessonId=${encodeURIComponent(topicId)}`);
  };

  return (
    <Box sx={{ position: 'relative', bgcolor: mode === 'fancy' ? 'transparent' : mode === 'dark' ? '#111827' : 'background.default', color: 'text.primary', width: '100%', maxWidth: '100vw', height: '100%', overflow: { xs: 'auto', md: 'hidden' }, display: 'flex', flexDirection: 'column' }}>
        {mode === 'fancy' && <ParticlesBackground opacityMultiplier={0.4} />}
        <Container maxWidth={false} sx={{ pt: { xs: 2, md: topSpace }, px: { xs: 2, sm: 1.5, md: 8, lg: 8, xl: 10 }, flex: 1, display: 'flex', flexDirection: 'column', overflow: { xs: 'visible', md: 'auto' } }}>
          <Box sx={{ width: '100%', flex: 1, display: 'flex', flexDirection: 'column' }}>
          {leavingAfterLogin ? (
                <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: 10 }}>
                  <CircularProgress color="primary" />
                </Box>
            ) : !selectedStudent ? (
                <Login
                  username={username}
                  onUsernameChange={setUsername}
                  password={password}
                  onPasswordChange={setPassword}
                  onSubmit={handleLogin}
                  error={loginError}
                  loading={loginLoading}
                />
            ) : (
              <>
                <Typography component="h1" className="sr-only">
                  {currentCourse ? getText(currentCourse.title) : t('dashboard.title')}
                </Typography>
                {SHOW_COURSE_SWITCHER && (
                <Box sx={{
                  display: 'inline-flex', alignItems: 'center', mb: 5, mt: tabsTopSpace,
                  bgcolor: 'background.paper', borderRadius: 999, border: '2px solid', borderColor: '#00685d', px: { xs: 2, md: 5 },
                  flexWrap: 'wrap', maxWidth: '100%',
                }}>
                  <Button
                    onClick={(e) => setScopeAnchor(e.currentTarget)}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(scopeAnchor)}
                    startIcon={<ScopeIcon scope={scope} />}
                    endIcon={<ExpandMoreIcon fontSize="small" sx={{ transition: 'transform 0.2s', transform: scopeAnchor ? 'rotate(180deg)' : 'none' }} />}
                    sx={{
                      textTransform: 'none', fontWeight: 800, fontSize: { xs: '0.87rem', md: '0.875rem' },
                      color: '#00A896', minWidth: 0, flexShrink: 0, py: 0.5, pr: 0.5,
                    }}
                  >
                    {t(SCOPE_META[scope].labelKey, SCOPE_META[scope].fallback)}
                    <Typography component="span" sx={{ ml: 0.75, px: 0.9, borderRadius: 999, bgcolor: 'action.hover', fontSize: '0.72rem', fontWeight: 900 }}>
                      {visibleCourses.length}
                    </Typography>
                  </Button>
                  <Menu
                    anchorEl={scopeAnchor}
                    open={Boolean(scopeAnchor)}
                    onClose={() => setScopeAnchor(null)}
                    slotProps={{ paper: { sx: { bgcolor: 'background.paper', minWidth: 200 } } }}
                  >
                    {SCOPES.map((option) => {
                      const source = option === 'public' ? publicCourses : assignedCourses;
                      return (
                        <MenuItem
                          key={option}
                          selected={scope === option}
                          onClick={() => pickScope(option)}
                        >
                          <ListItemIcon><ScopeIcon scope={option} /></ListItemIcon>
                          <ListItemText>{t(SCOPE_META[option].labelKey, SCOPE_META[option].fallback)}</ListItemText>
                          <Typography variant="caption" color="text.secondary">
                            {filterByScope(source, option).length}
                          </Typography>
                        </MenuItem>
                      );
                    })}
                  </Menu>
                  <Divider orientation="vertical" flexItem sx={{ mx: 1.25, my: 1, borderColor: 'divider' }} />
                  <Tabs
                    value={visibleCourses.length ? courseTabIndex : false}
                    onChange={(_e, val) => {
                      setCourseTabIndex(val);
                      persistSelection(visibleCourses[val], scope);
                    }}
                    slotProps={{ indicator: { style: { display: 'none' } } }}
                    sx={{ minHeight: 40, maxWidth: { xs: 200, sm: 'none' }, ml:{xs:-2, lg: 1}}}
                  >
                    {visibleCourses.map((course) => {
                      const courseTitleStr = getText(course.title);
                      const avatarSrc = courseAvatarUrl(course);

                      return (
                        <Tab
                          key={course.id}
                          label={
                            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                              <ProtectedAvatar
                                src={avatarSrc}
                                alt={courseTitleStr || course.slug || 'C'}
                                sx={{ width: 24, height: 24, fontSize: '0.75rem' }}
                              />
                              <span>{courseTitleStr || course.slug}</span>
                            </Stack>
                          }
                          sx={{
                            minHeight: 40, textTransform: 'none', fontWeight: 700, borderRadius: 999,
                            color: '#00A896 !important',ml:{xs:-1.1},mr:{lg:2}
                          }}
                        />
                      );
                    })}
                  </Tabs>
                  {currentCourse && (
                    <IconButton
                      size="small"
                      sx={{ ml: -2}}
                      onClick={() => handleResetCourse(currentCourse.id)}
                      aria-label={t('dashboard.reset_course_tooltip')}
                      title={t('dashboard.reset_course_tooltip')}
                    >
                      <RestartAltIcon fontSize="small" />
                    </IconButton>
                  )}
                </Box>
                )}

                {!SHOW_COURSE_SWITCHER && currentCourse && (
                  // Sense el selector: tornar al curs com a les pàgines de test i de problema (el nom
                  // del curs, que també diu de quin curs és el tauler) i el títol de la pàgina
                  <Box sx={{ mb: { xs: 2, md: 3 }, mt:{md:-3}}}>
                    <Button component={RouterLink} to={`/courses/${currentCourse.slug}`} startIcon={<ChevronLeft size={18} />} sx={{ textTransform: 'none', fontWeight: 900, color: mode === 'light' ? '#000' : '#fff', mb: 1, borderRadius: 2, border: '2px solid #00685d', '&:hover': { bgcolor: 'transparent', border: '2px solid red' } }}>
                     {t('lesson.back_to_named_course', { course: getText(currentCourse.title) || currentCourse.slug })}
                    </Button>
                  </Box>
                )}

                {currentCourse ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Grid container spacing={{ xs: 1.5, md: 2, xl: 4 }} sx={{ mb: { xs: 1.5, md: 5 }, ml: { xl: 2 }, order: { xs: 1, md: 0 } }}>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4, xl: 2.2 }} sx={{ height: { xs: 'auto', md: '100%' } }}>
                        <DashboardCard title={t('dashboard.overall_progress')} compact minHeightXs={110}>
                          <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                            <Box sx={{ position: 'relative', display: 'inline-flex', width: { xs: 64, md: isMdUp ? 160 : 180 }, height: { xs: 64, md: isMdUp ? 160 : 200 } }}>
                              <CircularProgress variant="determinate" value={100} thickness={5} size="100%" aria-hidden sx={{ color: 'action.disabledBackground', position: 'absolute', ml: { xs: 0, md: isMdUp ? 0 : 1 } }} />
                              <CircularProgress variant="determinate" value={currentProgress} thickness={5} size="100%" aria-label={t('dashboard.overall_progress')} sx={{ color: 'primary.main' }}/>
                              <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: { xs: 0, md: isMdUp ? 0 : 1 } }}>
                                <Typography variant={isMdUp ? 'h4' : 'h5'} component="div" sx={{ fontWeight: 900, fontSize: { xs: '0.85rem', md: isMdUp ? '1.5rem' : '2.5rem' } }}>{currentProgress}%</Typography>
                              </Box>
                            </Box>
                          </Box>
                        </DashboardCard>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 12, md: 4.8, xl: 4.8 }}>
                        <DashboardCard title={t('dashboard.topic_progress')} compact={!isMdUp}>
                          {chartTopics.length > 0 ? (
                            <TopicProgressChart topics={chartTopics} onOpen={(topicId, kind) => openTopic(kind === 'coding' ? 1 : 2, topicId)} />
                          ) : (
                            <Typography variant="caption" color="text.secondary">{t('dashboard.no_lessons')}</Typography>
                          )}
                        </DashboardCard>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 6, md: 2.4, xl: 2.4 }}>
                        <DashboardCard title={t('dashboard.leaderboard')} compact={!isMdUp}>
                          <Stack spacing={{ xs: 1.5, md: 2.5 }} sx={{ width: '100%', mt: 1, alignItems: 'center' }}>
                            {ranking.length > 0 ? (
                              ranking.slice(0, LEADERBOARD_VISIBLE).map((s, index) => (
                                <Stack key={s.id || index} direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', overflow: 'hidden' }}>
                                    <ProtectedAvatar 
                                      src={canLoadMemberAvatars && s.userId && currentCourse?.slug ? userAvatarUrl(s.userId, currentCourse.slug) : undefined}
                                      alt={s.name}
                                      sx={{
                                        width: { xs: 28, md: 32 }, height: { xs: 28, md: 32 },
                                        bgcolor: (s.id === selectedStudent?.id || s.name === selectedStudent?.name) ? 'primary.main' : 'action.disabledBackground',
                                      }}
                                    />
                                    <Typography variant="body2" sx={{ fontSize: { xs: '0.8rem', md: '0.875rem' } }} noWrap>
                                      {s.name}
                                    </Typography>
                                  </Stack>
                                  <StarScore value={s.points} size={14} sx={{ fontWeight: 700, fontSize: { xs: '0.8rem', md: '0.875rem' }, flexShrink: 0 }} />
                                </Stack>
                              ))
                            ) : (
                              <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: 2 }}>
                                {t('dashboard.no_data', 'No hi ha dades de rànquing')}
                              </Typography>
                            )}
                          </Stack>
                        </DashboardCard>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 6, md: 2.4, xl: 2.4 }}>
                        <DashboardCard title={t('dashboard.your_stats')} compact={!isMdUp}>
                          {/* Les files es reparteixen l'alçada de la targeta (sense un forat abans de l'enllaç) */}
                          <Stack sx={{ flex: 1, py: 1, width: '100%', justifyContent: 'space-evenly', gap: 1 }}>
                            {serverStats ? (
                              <>
                                {serverStats.codingTotal > 0 && (
                                  <StatRow icon={<CodeIcon sx={statIconSx} />} label={t('dashboard.code_correct')} value={`${serverStats.codingAccepted}/${serverStats.codingTotal}`} />
                                )}
                                {serverStats.testTotal > 0 && (
                                  <StatRow
                                    icon={<QuizOutlinedIcon sx={statIconSx} />}
                                    label={t('dashboard.tests_answered')}
                                    value={`${serverStats.testsAnswered}/${serverStats.testTotal} (${Math.round((serverStats.testsAnswered / serverStats.testTotal) * 100)}%)`}
                                  />
                                )}
                                {serverStats.testTotal > 0 && (
                                  <StatRow
                                    icon={<FactCheckOutlinedIcon sx={statIconSx} />}
                                    label={t('dashboard.tests_correct')}
                                    value={serverStats.testsAnswered > 0
                                      ? `${serverStats.testsCorrect}/${serverStats.testsAnswered} (${Math.round((serverStats.testsCorrect / serverStats.testsAnswered) * 100)}%)`
                                      : '—'}
                                  />
                                )}
                                {serverStats.hints && (
                                  <StatRow icon={<AutoAwesomeIcon sx={statIconSx} />} label={t('dashboard.ai_hints_left')} value={`${serverStats.hints.hints_remaining}/${serverStats.hints.max_per_day}`} />
                                )}
                              </>
                            ) : (
                              <Typography variant="caption" color="text.secondary">{t('dashboard.no_data')}</Typography>
                            )}
                          </Stack>
                        </DashboardCard>
                      </Grid>
                    </Grid>

                    {/* Rendiment per tema, el propi i el de la classe (abans, "Més estadístiques") */}
                    {isLoggedIn && currentCourse.slug && (
                      <Box sx={{ order: { xs: 2, md: 0 } }}>
                        <Suspense fallback={<Skeleton variant="rounded" height={420} sx={{ borderRadius: 3 }} />}>
                          <CourseStatsCharts courseSlug={currentCourse.slug} />
                        </Suspense>
                      </Box>
                    )}

                    {/* Què toca ara: el següent problema de programació i el següent test per fer */}
                    {SHOW_NEXT_UP && nextUp && (
                      <Box sx={{ border: '2px solid', borderColor: '#00685d', borderRadius: 3, p: { xs: 2, md: 3 }, bgcolor: 'background.paper', order: { xs: 2, md: 0 } }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 1.5 }}>{t('dashboard.next_up')}</Typography>
                        {nextUp.coding || nextUp.test ? (
                          <Stack divider={<Divider flexItem />} spacing={1.25}>
                            {nextUp.coding && (
                              <NextUpRow
                                icon={<CodeIcon sx={{ color: seriesColors.coding }} />}
                                kind={t('dashboard.chart_code')}
                                item={nextUp.coding}
                                status={nextUp.coding.attempted ? t('dashboard.next_up_not_accepted') : undefined}
                                action={t('dashboard.next_up_solve')}
                                onOpen={() => navigate(`/courses/${currentCourse.slug}/${nextUp.coding!.slug}`)}
                              />
                            )}
                            {nextUp.test && (
                              <NextUpRow
                                icon={<FactCheckOutlinedIcon sx={{ color: seriesColors.tests }} />}
                                kind={t('dashboard.chart_tests')}
                                item={nextUp.test}
                                action={t('dashboard.next_up_answer')}
                                onOpen={() => navigate(`/courses/${currentCourse.slug}/test/${nextUp.test!.slug}?topic=${encodeURIComponent(nextUp.test!.topicId)}`)}
                              />
                            )}
                          </Stack>
                        ) : (
                          <Typography variant="body2" color="text.secondary">{t('dashboard.next_up_all_done')}</Typography>
                        )}
                      </Box>
                    )}
                  </Box>
                ) : (
                  <Typography color="text.secondary">{t('dashboard.no_courses')}</Typography>
                )}
              </>
            )}
        </Box>
      </Container>
    </Box>
  );
}

function NextUpRow({ icon, kind, item, status, action, onOpen }: {
  icon: React.ReactNode; kind: string; item: { title: string; topic: string }; status?: string; action: string; onOpen: () => void;
}) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      {icon}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{item.title}</Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div">
          {kind} · {item.topic}{status ? ` · ${status}` : ''}
        </Typography>
      </Box>
      <Button variant="outlined" size="small" onClick={onOpen} endIcon={<ArrowForwardIcon fontSize="small" />} sx={{ textTransform: 'none', fontWeight: 700, flexShrink: 0 }}>
        {action}
      </Button>
    </Stack>
  );
}

const statIconSx = { color: '#00685d', fontSize: { xs: 22, md: 26 } };

function StatRow({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value?: React.ReactNode; hint?: string }) {
  return (
    <Tooltip title={hint || ''} arrow placement="top" disableHoverListener={!hint}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%' }}>
        {icon}
        <Typography variant="body2" sx={{ flex: 1, textAlign: 'left', fontSize: { xs: '0.75rem', md: '0.875rem' } }}>{label}</Typography>
        {value != null && <Typography variant="body2" sx={{ color: 'text.primary', fontWeight: 800, fontSize: { xs: '0.8rem', md: '0.95rem' }, whiteSpace: 'nowrap' }}>{value}</Typography>}
      </Box>
    </Tooltip>
  );
}

const MOCK_CARD_HEIGHT = 230;

function DashboardSkeleton() {
  const { t } = useTranslation();

  return (
    <Box
      role="status"
      aria-busy="true"
      aria-label={t('common.loading')}
      sx={{ width: '100%', height: '100%', overflow: 'auto' }}
    >
      <Container maxWidth={false} sx={{ pt: { xs: 2, md: 4 }, px: { xs: 2, sm: 1.5, md: 8, lg: 8, xl: 10 } }}>
        <Skeleton variant="text" width="35%" height={36} sx={{ mb: 3, borderRadius: 2 }} />
        <Grid container spacing={{ xs: 1.5, md: 2, xl: 4 }} sx={{ mb: { xs: 1.5, md: 5 } }}>
          {[0, 1, 2, 3].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 3 }}>
              <Skeleton variant="rounded" height={MOCK_CARD_HEIGHT} sx={{ borderRadius: 3 }} />
            </Grid>
          ))}
        </Grid>
        <Skeleton variant="rounded" height={420} sx={{ borderRadius: 3 }} />
      </Container>
    </Box>
  );
}

function DashboardCard({ title, children, muted, compact, minHeightXs }: { title: string; children: React.ReactNode; muted?: boolean; compact?: boolean; minHeightXs?: number }) {
  return (
    <Box sx={{
      border: '2px solid', borderColor: '#00685d', borderRadius: 3,
      p: { xs: 1.5, md: 2 },
      minHeight: { xs: minHeightXs ?? (compact ? 180 : 210), md: compact ? 260 : 270 },
      height: '100%',
      display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
      bgcolor: 'background.paper', opacity: muted ? 0.7 : 1,
    }}>
      <Typography component="h2" variant="subtitle2" color="text.secondary" sx={{ mb: 1, fontWeight: 700, textAlign: 'center', width: '100%', fontSize: { xs: '0.75rem', md: '0.875rem' } }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}