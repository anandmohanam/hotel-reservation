import { inject } from 'vitest';

// Runs before each test file is imported, so config/env sees these values.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = inject('mongoUri');
process.env.HOTEL_TIMEZONE = 'UTC';
process.env.AUTO_CONFIRM_RESERVATIONS = 'false';
