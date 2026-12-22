/** The real moment a delivery minute falls on. `simSpeed` of them pass in a real one (D44). */
export const realTime = (placedAt: Date, minute: number, simSpeed: number) =>
  new Date(placedAt.getTime() + (minute * 60_000) / simSpeed);

/** For a result's `simulation_note`. Empty when orders move in real time. */
export const simulationNote = (simSpeed: number) =>
  simSpeed > 1
    ? {
        simulation_note: `This is a simulation: orders move ${simSpeed}× faster than real time, so ${simSpeed} of these minutes pass in one real minute.`,
      }
    : {};
