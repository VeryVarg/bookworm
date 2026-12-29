/** The reply shape every app route uses. */
export const ok = <T>(data: T) => Response.json({ ok: true, data });

export const failure = (status: number, error: string) =>
  Response.json({ ok: false, error }, { status });
