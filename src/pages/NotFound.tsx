import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-app">
      <div className="text-center">
        <h1 className="mb-4 text-display text-5xl font-bold text-foreground">
          404
        </h1>
        <p className="mb-4 text-xl text-muted">Page not found</p>
        <a
          href="/standings"
          className="inline-flex items-center rounded-md border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/20"
        >
          Return to Standings
        </a>
      </div>
    </div>
  );
};

export default NotFound;
