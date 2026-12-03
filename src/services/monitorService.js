const zone = 'America/Sao_Paulo';
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function monitorDay(now) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function invalidQuery() {
  const error = new Error('Parametros do monitor invalidos.');
  error.statusCode = 400;
  throw error;
}

function exactKeys(query, allowed) {
  if (Object.keys(query).some((key) => !allowed.includes(key))) invalidQuery();
}

export function createMonitorService(repository, clock = () => new Date()) {
  return {
    async catalog(query) {
      exactKeys(query, ['after', 'limit']);
      const after = query.after ?? '0';
      const limit = query.limit ?? '100';
      if (typeof after !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(after) || BigInt(after) > 9223372036854775807n) invalidQuery();
      if (typeof limit !== 'string' || !/^[1-9][0-9]{0,2}$/.test(limit) || Number(limit) > 200) invalidQuery();
      const rows = await repository.catalog({ after, limit: Number(limit) + 1 });
      const items = rows.slice(0, Number(limit));
      return {
        items,
        next_after: rows.length > Number(limit) ? String(items.at(-1).id) : null,
      };
    },
    async logins(query) {
      exactKeys(query, ['date']);
      const now = clock();
      const today = monitorDay(now);
      const day = query.date ?? today;
      if (typeof day !== 'string' || !/^20[2-9][0-9]-[0-9]{2}-[0-9]{2}$/.test(day)) invalidQuery();
      const parsed = new Date(`${day}T12:00:00Z`);
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day || day > today) invalidQuery();
      const result = await repository.logins({ day, asOf: now.toISOString() });
      return {
        date: day, timezone: zone, as_of: now.toISOString(),
        successful_logins: Number(result.total),
        last_login_at: result.last_login_at ?? null,
      };
    },
  };
}
