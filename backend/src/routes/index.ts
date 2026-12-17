import { Router } from 'express';
import mongoose from 'mongoose';
import * as auth from '../controllers/auth.controller';
import * as availability from '../controllers/availability.controller';
import * as reservations from '../controllers/reservation.controller';
import * as roomTypes from '../controllers/roomType.controller';
import * as staff from '../controllers/staff.controller';
import { isDatabaseReady } from '../db/connection';
import { authenticate, requireStaff } from '../middleware/auth';
import { authLimiter, bookingLimiter, searchLimiter } from '../middleware/rateLimit';

export const healthRouter = Router();
/** Liveness: the process is up. */
healthRouter.get('/live', (_req, res) => {
  res.json({ success: true, data: { status: 'ok' } });
});
/** Readiness: safe to receive traffic (DB reachable). Load balancers should use this one. */
healthRouter.get('/ready', async (_req, res) => {
  try {
    if (!isDatabaseReady()) throw new Error('not connected');
    await mongoose.connection.db?.admin().ping();
    res.json({ success: true, data: { status: 'ready' } });
  } catch {
    res.status(503).json({ success: false, error: { code: 'NOT_READY', message: 'Database unavailable' } });
  }
});

export const apiRouter = Router();

// Auth
apiRouter.post('/auth/register', authLimiter, auth.register);
apiRouter.post('/auth/login', authLimiter, auth.login);
apiRouter.get('/auth/me', authenticate, auth.me);
apiRouter.post('/auth/logout', authenticate, auth.logout);
apiRouter.post('/auth/logout-all', authenticate, auth.logoutAll);

// Public catalogue & availability
apiRouter.get('/room-types', roomTypes.listPublic);
apiRouter.get('/room-types/:id', roomTypes.getPublic);
apiRouter.get('/availability', searchLimiter, availability.search);
apiRouter.get('/availability/quote', searchLimiter, availability.quote);

// Guest reservations (any signed-in user; ownership enforced in the service)
const guest = Router();
guest.use(authenticate);
guest.post('/', bookingLimiter, reservations.create);
guest.get('/mine', reservations.listMine);
guest.get('/:id', reservations.getOne);
guest.post('/:id/cancel', reservations.cancel);
apiRouter.use('/reservations', guest);

// Staff-only
const staffRouter = Router();
staffRouter.use(authenticate, requireStaff);
staffRouter.get('/dashboard', staff.dashboard);

staffRouter.get('/room-types', roomTypes.listAll);
staffRouter.post('/room-types', roomTypes.create);
staffRouter.get('/room-types/:id', roomTypes.getAny);
staffRouter.patch('/room-types/:id', roomTypes.update);
staffRouter.patch('/room-types/:id/status', roomTypes.setActive);
staffRouter.patch('/room-types/:id/inventory', roomTypes.setInventory);

staffRouter.get('/reservations', staff.listReservations);
staffRouter.get('/reservations/:id', staff.getReservation);
staffRouter.patch('/reservations/:id/status', staff.updateStatus);

staffRouter.get('/front-desk/arrivals', staff.arrivals);
staffRouter.get('/front-desk/in-house', staff.inHouse);
staffRouter.post('/front-desk/:id/check-in', staff.checkIn);
staffRouter.post('/front-desk/:id/check-out', staff.checkOut);
apiRouter.use('/staff', staffRouter);
