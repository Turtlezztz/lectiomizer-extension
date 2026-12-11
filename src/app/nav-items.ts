// The app's pages as the menus list them: the extension's sidebar and command
// palette, and the phone app's Mere page and search.
import { BookCopy, BookOpen, CalendarDays, ClipboardList, DoorOpen, FileText, FolderOpen, GraduationCap, HandHelping, House, IdCard, Layers, ListChecks, ListTree, Mail, Presentation, Sparkles, UserRound, Users, UsersRound, UserX } from 'lucide-react';

export const NAV = [
  { to: '/', label: 'Overblik', icon: House, end: true },
  { to: '/schedule', label: 'Skema', icon: CalendarDays },
  { to: '/assignments', label: 'Opgaver', icon: ClipboardList },
  { to: '/homework', label: 'Lektier', icon: BookOpen },
  { to: '/messages', label: 'Beskeder', icon: Mail },
  { to: '/grades', label: 'Karakterer', icon: GraduationCap },
  { to: '/absence', label: 'Fravær', icon: UserX },
  { to: '/questionnaires', label: 'Spørgeskemaer', icon: ListChecks },
  { to: '/chat', label: 'Assistent', icon: Sparkles },
] as const;

/** Study material and the student's own records. */
export const NAV_STUDY = [
  { to: '/studyplan', label: 'Studieplan', icon: ListTree },
  { to: '/descriptions', label: 'Undervisningsbeskrivelser', icon: FileText },
  { to: '/documents', label: 'Dokumenter', icon: FolderOpen },
  { to: '/books', label: 'Bøger', icon: BookCopy },
] as const;

/** The student's own pages, reached from the name and photo at the bottom of the menu (and the command palette). */
export const NAV_PROFILE = [
  { to: '/profile', label: 'Profil', icon: UserRound },
  { to: '/profile/groups', label: 'Mine hold og grupper', icon: Layers },
  { to: '/profile/studentcard', label: 'Studiekort', icon: IdCard },
  { to: '/profile/sps', label: 'SPS', icon: HandHelping },
] as const;

/** The school's directories: people, teams, groups and rooms, each with their own schedule. */
export const NAV_SCHOOL = [
  { to: '/students', label: 'Elever', icon: Users },
  { to: '/teachers', label: 'Lærere', icon: Presentation },
  { to: '/teams', label: 'Hold', icon: Layers },
  { to: '/groups', label: 'Grupper', icon: UsersRound },
  { to: '/rooms', label: 'Lokaler', icon: DoorOpen },
] as const;
