export function createMonitorController(service) {
  const handle = (method) => async (req, res) => {
    try {
      res.json({ status: 'success', data: await service[method](req.query) });
    } catch (error) {
      // Do not pass database details or request headers to generic error logging.
      const badQuery = error.statusCode === 400;
      res.status(badQuery ? 400 : 503).json({
        status: 'fail', code: badQuery ? 'INVALID_MONITOR_QUERY' : 'MONITOR_UNAVAILABLE',
      });
    }
  };
  return { catalog: handle('catalog'), logins: handle('logins') };
}
