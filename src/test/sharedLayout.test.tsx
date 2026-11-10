/**
 * Shared layout regression — verifies the public-page container system
 * invariants Pass 3 is responsible for.
 *
 * jsdom has no layout engine, so these are structural/class-presence checks
 * (not pixel alignment). CSS-var offset wiring is verified at the source level.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Layout from "@/components/Layout";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const noop = () => ({});
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublishedSeasons: () => ({
    data: { seasons: [] },
    isLoading: false,
    isError: false,
  }),
  PUBLIC_SNAPSHOT_KEY: "jwrlcs-public-snapshot",
}));
vi.mock("@/lib/supabase/auth", () => ({
  useAuth: () => ({ status: "anonymous" }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock("@/lib/SeasonContext", () => ({
  SeasonProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useSelectedSeason: () => ({
    selectedSeasonId: null,
    setSelectedSeasonId: noop,
  }),
}));
vi.mock("@/components/ProjectCrossingGuard", () => ({ default: () => null }));
vi.mock("@/components/MobileNavigation", () => ({ default: () => null }));

function renderLayout() {
  return render(
    <MemoryRouter>
      <Layout>
        <div data-testid="page-content">Page body</div>
      </Layout>
    </MemoryRouter>,
  );
}

const LAYOUT_SRC = readFileSync(resolve("src/components/Layout.tsx"), "utf8");

describe("Shared public layout", () => {
  it("main is centered with public-gutters and a single max-width", () => {
    const { container } = renderLayout();
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    const cls = main!.className;
    expect(cls).toContain("mx-auto");
    expect(cls).toContain("max-w-[");
    expect(cls).toContain("public-gutters");
    // No conflicting fixed-px width class on main (max-w is the single constraint).
    expect(cls).not.toMatch(/(?<!max-)w-\[\d+px\]/);
  });

  it("main is never a clipping wrapper (no overflow-hidden)", () => {
    const { container } = renderLayout();
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main!.className).not.toContain("overflow-hidden");
    expect(main!.className).not.toContain("overflow-x-hidden");
  });

  it("the content column is a flex child that can shrink, not fixed-width", () => {
    const { container } = renderLayout();
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    const wrapper = main!.parentElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper!.className).toContain("flex-1");
    const region = wrapper!.parentElement;
    expect(region).not.toBeNull();
    expect(region!.className).toContain("flex-1");
    expect(region!.className).toContain("min-w-0");
  });

  it("the desktop sidebar is position:fixed so it never overlaps main", () => {
    const { container } = renderLayout();
    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();
    expect(aside!.className).toContain("fixed");
  });

  it("source: the sidebar offset is applied exactly once via --sidebar-pad", () => {
    // --sidebar-pad drives both the content wrapper and the footer so they
    // stay aligned when the sidebar toggles. The outer region keeps a clean
    // marginLeft: 0, so the offset is never doubled.
    expect(LAYOUT_SRC).toContain("--sidebar-pad");
    const occurrences = (LAYOUT_SRC.match(/var\(--sidebar-pad/g) ?? []).length;
    expect(occurrences).toBeGreaterThanOrEqual(2);
  });

  it("source: wide stats tables scroll locally inside scroll-x, not the doc", () => {
    const stats = readFileSync(
      resolve("src/components/public/StatsTables.tsx"),
      "utf8",
    );
    expect(stats).toContain("scroll-x");
    expect(stats).toContain("min-w-[980px]");
    const standings = readFileSync(
      resolve("src/components/public/GroupStandingsTable.tsx"),
      "utf8",
    );
    expect(standings).toContain("scroll-x");
  });
});
