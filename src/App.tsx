import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ProjectCrossingGuard from "@/components/ProjectCrossingGuard";
import Layout from "@/components/Layout";
import Home from "./pages/Home";
import PlayerProfile from "./pages/PlayerProfile";
import TeamProfile from "./pages/TeamProfile";
import NotFound from "./pages/NotFound";
import StandingsPage from "./pages/Standings";
import TeamsPage from "./pages/Teams";
import SchedulePage from "./pages/Schedule";
import PlayoffsPage from "./pages/Playoffs";
import PlayersPage from "./pages/Players";
import StatsPage from "./pages/Stats";
import AwardsPage from "./pages/Awards";
import MatchDetailsPage from "./pages/MatchDetails";
import LeagueInfoPage from "./pages/LeagueInfo";
import TransactionsPage from "./pages/Transactions";
import PowerRankingsPage from "./pages/PowerRankings";
import AdminLogin from "./pages/admin/AdminLogin";
import AdminResetPassword from "./pages/admin/AdminResetPassword";
import AdminAccount from "./pages/admin/AdminAccount";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminSeasons from "./pages/admin/AdminSeasons";
import AdminTeams from "./pages/admin/AdminTeams";
import AdminPlayers from "./pages/admin/AdminPlayers";
import AdminRosters from "./pages/admin/AdminRosters";
import AdminSchedule from "./pages/admin/AdminSchedule";
import AdminResults from "./pages/admin/AdminResults";
import AdminReplayImport from "./pages/admin/AdminReplayImport";
import AdminStatistics from "./pages/admin/AdminStatistics";
import AdminAudit from "./pages/admin/AdminAudit";
import AdminAnnouncements from "./pages/admin/AdminAnnouncements";
import AdminTransactions from "./pages/admin/AdminTransactions";
import AdminPowerRankings from "./pages/admin/AdminPowerRankings";
import AdminPlayoffs from "./pages/admin/AdminPlayoffs";
import ProtectedAdminRoute from "@/components/admin/ProtectedAdminRoute";
import { AuthProvider } from "@/lib/supabase/auth";
import { SeasonProvider } from "@/lib/SeasonContext";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ProjectCrossingGuard />
          <Routes>
            {/* Admin account routes — rendered outside the public Layout */}
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route
              path="/admin/reset-password"
              element={<AdminResetPassword />}
            />
            <Route
              path="/admin"
              element={
                <ProtectedAdminRoute>
                  <AdminDashboard />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/seasons"
              element={
                <ProtectedAdminRoute>
                  <AdminSeasons />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/teams"
              element={
                <ProtectedAdminRoute>
                  <AdminTeams />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/players"
              element={
                <ProtectedAdminRoute>
                  <AdminPlayers />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/rosters"
              element={
                <ProtectedAdminRoute>
                  <AdminRosters />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/schedule"
              element={
                <ProtectedAdminRoute>
                  <AdminSchedule />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/results"
              element={
                <ProtectedAdminRoute>
                  <AdminResults />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/replay-import"
              element={
                <ProtectedAdminRoute>
                  <AdminReplayImport />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/statistics"
              element={
                <ProtectedAdminRoute>
                  <AdminStatistics />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/audit"
              element={
                <ProtectedAdminRoute>
                  <AdminAudit />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/announcements"
              element={
                <ProtectedAdminRoute>
                  <AdminAnnouncements />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/transactions"
              element={
                <ProtectedAdminRoute>
                  <AdminTransactions />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/power-rankings"
              element={
                <ProtectedAdminRoute>
                  <AdminPowerRankings />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/playoffs"
              element={
                <ProtectedAdminRoute>
                  <AdminPlayoffs />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/account"
              element={
                <ProtectedAdminRoute>
                  <AdminAccount />
                </ProtectedAdminRoute>
              }
            />

            {/* Public routes */}
            <Route
              path="/*"
              element={
                <SeasonProvider>
                  <Layout>
                    <Routes>
                      <Route path="/" element={<Home />} />
                      <Route
                        path="/players/:slug"
                        element={<PlayerProfile />}
                      />
                      <Route path="/teams/:slug" element={<TeamProfile />} />
                      <Route path="/standings" element={<StandingsPage />} />
                      <Route path="/teams" element={<TeamsPage />} />
                      <Route path="/schedule" element={<SchedulePage />} />
                      <Route path="/playoffs" element={<PlayoffsPage />} />
                      <Route path="/players" element={<PlayersPage />} />
                      <Route path="/stats" element={<StatsPage />} />
                      <Route path="/awards" element={<AwardsPage />} />
                      <Route
                        path="/matches/:matchId"
                        element={<MatchDetailsPage />}
                      />
                      <Route path="/league-info" element={<LeagueInfoPage />} />
                      <Route
                        path="/power-rankings"
                        element={<PowerRankingsPage />}
                      />
                      <Route
                        path="/transactions"
                        element={<TransactionsPage />}
                      />
                      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Layout>
                </SeasonProvider>
              }
            />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
