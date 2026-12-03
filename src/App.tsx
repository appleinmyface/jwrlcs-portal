import { lazy, Suspense } from "react";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ProjectCrossingGuard from "@/components/ProjectCrossingGuard";
import Layout from "@/components/Layout";
import Home from "./pages/Home";

import NotFound from "./pages/NotFound";

import ProtectedAdminRoute from "@/components/admin/ProtectedAdminRoute";
import { AuthProvider } from "@/lib/supabase/auth";
import { SeasonProvider } from "@/lib/SeasonContext";

const PlayerProfile = lazy(() => import("./pages/PlayerProfile"));
const TeamProfile = lazy(() => import("./pages/TeamProfile"));
const StandingsPage = lazy(() => import("./pages/Standings"));
const TeamsPage = lazy(() => import("./pages/Teams"));
const SchedulePage = lazy(() => import("./pages/Schedule"));
const PlayoffsPage = lazy(() => import("./pages/Playoffs"));
const PlayersPage = lazy(() => import("./pages/Players"));
const StatsPage = lazy(() => import("./pages/Stats"));
const AwardsPage = lazy(() => import("./pages/Awards"));
const MatchDetailsPage = lazy(() => import("./pages/MatchDetails"));
const LeagueInfoPage = lazy(() => import("./pages/LeagueInfo"));
const TransactionsPage = lazy(() => import("./pages/Transactions"));
const PowerRankingsPage = lazy(() => import("./pages/PowerRankings"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminResetPassword = lazy(() => import("./pages/admin/AdminResetPassword"));
const AdminAccount = lazy(() => import("./pages/admin/AdminAccount"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminSeasons = lazy(() => import("./pages/admin/AdminSeasons"));
const AdminTeams = lazy(() => import("./pages/admin/AdminTeams"));
const AdminPlayers = lazy(() => import("./pages/admin/AdminPlayers"));
const AdminRosters = lazy(() => import("./pages/admin/AdminRosters"));
const AdminSchedule = lazy(() => import("./pages/admin/AdminSchedule"));
const AdminResults = lazy(() => import("./pages/admin/AdminResults"));
const AdminReplayImport = lazy(() => import("./pages/admin/AdminReplayImport"));
const AdminStatistics = lazy(() => import("./pages/admin/AdminStatistics"));
const AdminAudit = lazy(() => import("./pages/admin/AdminAudit"));
const AdminAnnouncements = lazy(() => import("./pages/admin/AdminAnnouncements"));
const AdminTransactions = lazy(() => import("./pages/admin/AdminTransactions"));
const AdminPowerRankings = lazy(() => import("./pages/admin/AdminPowerRankings"));
const AdminPlayoffs = lazy(() => import("./pages/admin/AdminPlayoffs"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ProjectCrossingGuard />
          <Suspense fallback={<LoadingSkeleton rows={5} />}>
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
                      <Suspense fallback={<LoadingSkeleton rows={5} />}>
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
                      </Suspense>
                    </Layout>
                  </SeasonProvider>
                }
              />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
