// Telemetria opcional. Registra modelos de rota, nunca URLs, corpo, SQL ou credenciais.
export const enabled = process.env.RESOURCE_METRICS_ENABLED === 'true';
let sql = 0, sockets = () => 0, since = performance.now(), cpu = process.cpuUsage();
const routes = new Map();
export function watchDb(db) {
  if (enabled) db.on('query', () => { sql++; });
}
export function watchSocket(io) {
  if (enabled) sockets = () => io?.engine?.clientsCount ?? 0;
}
export function measure(req, res, next) {
  function done() {
    res.off('finish', done);
    res.off('close', done);
    const route = typeof req.route?.path === 'string'
      ? req.method + ' ' + req.route.path : 'unmatched';
    const row = routes.get(route) ?? { route, count: 0, failures: 0 };
    row.count++;
    if (!res.writableFinished || res.statusCode >= 500) row.failures++;
    routes.set(route, row);
  }
  res.once('finish', done);
  res.once('close', done);
  next();
}
export function flush() {
  const now = performance.now(), delta = process.cpuUsage(cpu);
  const cpuPercent = Math.round((delta.user + delta.system) / (10 * Math.max(1, now - since)));
  cpu = process.cpuUsage();
  since = now;
  const sample = { msg: 'resource_metrics', time: Date.now(), endpoints: [...routes.values()],
    sql, rss: process.memoryUsage().rss, cpuPercent, sockets: sockets() };
  sql = 0;
  routes.clear();
  return sample;
}
if (enabled) setInterval(() => console.log(JSON.stringify(flush())), 60000).unref();
