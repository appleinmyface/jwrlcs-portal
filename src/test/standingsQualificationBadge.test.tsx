/**
 * Focused component regression for StandingsQualificationBadge.
 *
 * Verifies the four calculated-outlook states, that only clinched and
 * eliminated display percentages, that the unavailable explanation is
 * accessible, and that legacy callers without the outlook prop retain
 * their existing behavior.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import StandingsQualificationBadge from "@/components/public/StandingsQualificationBadge";
import type { QualificationInfo } from "@/lib/league/standingsDisplay";

const legacyInPosition: QualificationInfo = {
  label: "In Playoff Position",
  tone: "position",
};
const legacyQualified: QualificationInfo = {
  label: "Qualified",
  tone: "qualified",
};

describe("StandingsQualificationBadge — calculated outlook", () => {
  it("clinched renders '100% · Clinched playoffs'", () => {
    render(<StandingsQualificationBadge outlook="clinched" />);
    expect(screen.getByText("100% · Clinched playoffs")).toBeInTheDocument();
  });

  it("eliminated renders '0% · Eliminated'", () => {
    render(<StandingsQualificationBadge outlook="eliminated" />);
    expect(screen.getByText("0% · Eliminated")).toBeInTheDocument();
  });

  it("contention renders 'In contention' without a percentage", () => {
    render(<StandingsQualificationBadge outlook="contention" />);
    const el = screen.getByText("In contention");
    expect(el).toBeInTheDocument();
    expect(el.textContent).not.toContain("%");
  });

  it("unavailable renders 'Outlook unavailable' without a percentage", () => {
    render(<StandingsQualificationBadge outlook="unavailable" />);
    const el = screen.getByText("Outlook unavailable");
    expect(el).toBeInTheDocument();
    expect(el.textContent).not.toContain("%");
  });

  it("only clinched and eliminated display percentages", () => {
    const { unmount: u1 } = render(
      <StandingsQualificationBadge outlook="clinched" />,
    );
    expect(screen.getByText("100% · Clinched playoffs")).toBeInTheDocument();
    u1();

    const { unmount: u2 } = render(
      <StandingsQualificationBadge outlook="eliminated" />,
    );
    expect(screen.getByText("0% · Eliminated")).toBeInTheDocument();
    u2();

    const { unmount: u3 } = render(
      <StandingsQualificationBadge outlook="contention" />,
    );
    expect(screen.getByText("In contention").textContent).not.toContain("%");
    u3();

    render(<StandingsQualificationBadge outlook="unavailable" />);
    expect(screen.getByText("Outlook unavailable").textContent).not.toContain(
      "%",
    );
  });
});

describe("StandingsQualificationBadge — unavailable explanation accessibility", () => {
  it("exposes the engine reason via title and aria-label", () => {
    render(
      <StandingsQualificationBadge
        outlook="unavailable"
        outlookReason="Too many remaining scenarios to evaluate."
      />,
    );
    const el = screen.getByText("Outlook unavailable");
    expect(el).toHaveAttribute(
      "title",
      "Too many remaining scenarios to evaluate.",
    );
    expect(el).toHaveAttribute(
      "aria-label",
      "Too many remaining scenarios to evaluate.",
    );
  });

  it("uses a default explanation when no reason is supplied", () => {
    render(<StandingsQualificationBadge outlook="unavailable" />);
    const el = screen.getByText("Outlook unavailable");
    expect(el).toHaveAttribute(
      "aria-label",
      "Playoff outlook unavailable — insufficient data to determine qualification.",
    );
  });

  it("non-unavailable states have no description attributes", () => {
    render(<StandingsQualificationBadge outlook="clinched" />);
    const el = screen.getByText("100% · Clinched playoffs");
    expect(el).not.toHaveAttribute("aria-label");
    expect(el).not.toHaveAttribute("title");
  });
});

describe("StandingsQualificationBadge — legacy compatibility", () => {
  it("renders the legacy info label when no outlook is supplied", () => {
    render(<StandingsQualificationBadge info={legacyInPosition} />);
    expect(screen.getByText("In Playoff Position")).toBeInTheDocument();
  });

  it("renders legacy 'Qualified' label", () => {
    render(<StandingsQualificationBadge info={legacyQualified} />);
    expect(screen.getByText("Qualified")).toBeInTheDocument();
  });

  it("outlook takes precedence over legacy info", () => {
    render(
      <StandingsQualificationBadge
        info={legacyInPosition}
        outlook="eliminated"
      />,
    );
    expect(screen.getByText("0% · Eliminated")).toBeInTheDocument();
    expect(screen.queryByText("In Playoff Position")).not.toBeInTheDocument();
  });

  it("renders nothing when neither outlook nor info is supplied", () => {
    const { container } = render(<StandingsQualificationBadge />);
    expect(container.firstChild).toBeNull();
  });
});
