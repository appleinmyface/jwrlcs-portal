import { Trophy, CalendarDays, ListOrdered, Swords, Users, Home as HomeIcon, Info, ArrowRightLeft, BarChart3, Activity, ContactRound } from "lucide-react";

/** Primary navigation shown inline on tablet header. */
export const PRIMARY_NAV = [
  { to: "/", label: "Home", icon: HomeIcon },
  { to: "/schedule", label: "Schedule", icon: CalendarDays },
  { to: "/standings", label: "Standings", icon: ListOrdered },
  { to: "/stats", label: "Stats", icon: Activity },
  { to: "/awards", label: "Awards", icon: Trophy },
  { to: "/playoffs", label: "Playoffs", icon: Swords },
];

/** Secondary navigation collapsed into "More". */
export const SECONDARY_NAV = [
  { to: "/teams", label: "Teams", icon: Users },
  { to: "/players", label: "Players", icon: ContactRound },
  { to: "/power-rankings", label: "Power Rankings", icon: BarChart3 },
  { to: "/transactions", label: "Transactions", icon: ArrowRightLeft },
  { to: "/league-info", label: "League Info", icon: Info },
];
