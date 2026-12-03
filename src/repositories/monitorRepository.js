// Only explicit, bounded SELECTs. Includes inactive/unavailable items, excludes deleted.
export function createMonitorRepository(getDb) {
  return {
    async catalog({ after, limit }) {
      const db = getDb();
      const rows = await db('alimentos')
        .whereNull('deletado_em').where('id', '>', after)
        .select('id', 'nome', 'disponivel_hoje').orderBy('id', 'asc').limit(limit)
        .timeout(5000, { cancel: true });
      return rows.map((row) => ({ id: String(row.id), nome: row.nome, disponivel_hoje: row.disponivel_hoje, image_path: `/alimentos/${encodeURIComponent(row.nome.trim())}.webp` }));
    },
    async logins({ day, asOf }) {
      const db = getDb();
      return db('logs').where('acao', 'USUARIOS.LOGIN')
        .where('criado_em', '>=', db.raw("(?::date::timestamp AT TIME ZONE 'America/Sao_Paulo')", [day]))
        .where('criado_em', '<', db.raw("((?::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')", [day]))
        .where('criado_em', '<=', asOf)
        .count({ total: '*' }).max({ last_login_at: 'criado_em' }).first()
        .timeout(5000, { cancel: true });
    },
  };
}
