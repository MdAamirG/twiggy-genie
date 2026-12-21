const IST_OFFSET_MIN = 330;

/** Whether `now` falls inside hours like "10:00-23:00" or, overnight, "18:00-02:00". Always in IST. */
export function isWithinHours(openHours: string, now: Date): boolean {
  const [open, close] = openHours.split("-").map((time) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours! * 60 + minutes!;
  }) as [number, number];
  const time = (now.getUTCHours() * 60 + now.getUTCMinutes() + IST_OFFSET_MIN) % (24 * 60);
  return open < close ? time >= open && time < close : time >= open || time < close;
}
