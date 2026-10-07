/**
 * ReplaySetupNotice — shown when the replay parser is not configured.
 *
 * The upload interface is fully built, but the protected parser service has not
 * been deployed yet. Replays cannot be parsed or imported until it is
 * connected. Manual series-score entry remains fully operational.
 */
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function ReplaySetupNotice({ compact = false }: { compact?: boolean }) {
  return (
    <Alert className="border-warning/30 bg-warning/10">
      <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
      <AlertDescription className="space-y-1 text-secondary">
        <p className="font-semibold text-foreground">
          Replay Parser Setup Required
        </p>
        <p>
          The replay-upload interface is ready, but the protected parser service
          has not been deployed yet. Replays cannot be parsed or imported until
          that service is connected.
        </p>
        {!compact && <p>Manual series-score entry remains available.</p>}
      </AlertDescription>
    </Alert>
  );
}
