import { cleanup } from "nsgo";
import type { State } from "../../state/workspace";

// Install once at the application root. No service is left running after exit.
export function watchBackups(s: State) {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function tick() {
    try {
      if (!s.dataBusy() && !s.data().failed) {
        const result = await s.go.runBackupSchedule();
        if (alive && (result.error || result.policyError))
          s.notice.set(result.error || result.policyError || "");
      }
    } catch {
      if (alive) s.notice.set("backup.localError");
    } finally {
      if (alive) timer = setTimeout(tick, 5 * 60 * 1000);
    }
  }
  cleanup(() => {
    alive = false;
    if (timer !== undefined) clearTimeout(timer);
  });
  void tick();
}
