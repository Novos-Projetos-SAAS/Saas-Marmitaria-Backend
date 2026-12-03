import connection from '../database/connection.js';
import { createMonitorRepository } from '../repositories/monitorRepository.js';
import { createMonitorService } from '../services/monitorService.js';
import { createMonitorController } from '../controllers/monitorController.js';
import { createMonitorRouter } from './monitorRouter.js';

export const monitorRoutes = createMonitorRouter(
  createMonitorController(createMonitorService(createMonitorRepository(() => connection))),
);
