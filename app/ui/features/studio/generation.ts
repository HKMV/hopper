import { batch, cleanup, signal } from "nsgo";
import type { State } from "../../state/workspace";
import type { Section } from "./design";

type Work = Section | "split";

// One request belongs to one editor. A minimized panel may unmount without
// canceling the request. Closing the editor invalidates even a late response.
export function createGeneration(s: State) {
  const busy = signal(false),
    hidden = signal<Work | "">(""),
    failure = signal("");
  let serial = 0;
  function stop() {
    ++serial;
    if (busy()) s.go.cancelAI();
    batch(() => {
      busy.set(false);
      hidden.set("");
      failure.set("");
    });
  }
  cleanup(stop);
  function minimize(stage: Work) {
    if (!busy()) return;
    batch(() => {
      hidden.set(stage);
      s.studio.set(false);
      s.splitPage.set("");
    });
  }
  async function run<T>(
    send: () => Promise<T>,
    receive: (result: T, minimized: boolean) => string,
    onError: (key: string) => void,
  ) {
    if (busy()) return;
    const id = ++serial;
    busy.set(true);
    let message = "";
    try {
      const response = await send();
      if (serial !== id) return;
      message = receive(response, !!hidden());
    } catch {
      message = "ai.connection";
    } finally {
      if (serial === id) {
        batch(() => {
          if (hidden()) failure.set(message);
          else if (message) onError(message);
          busy.set(false);
        });
      }
    }
  }
  return { busy, hidden, failure, stop, minimize, run };
}
export type Generation = ReturnType<typeof createGeneration>;
