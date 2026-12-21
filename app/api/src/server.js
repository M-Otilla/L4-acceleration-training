import { createApp } from './app.js';
import { createAuthService } from './auth/authService.js';
import { passwordHasher } from './auth/passwordHasher.js';
import { createSessionService } from './auth/sessionService.js';
import { loadConfig } from './config.js';
import { createPool, withTransaction } from './db/pool.js';
import { createSessionRepository } from './db/sessionRepository.js';
import { createUserRepository } from './db/userRepository.js';

const config = loadConfig();
const pool = createPool(config.db);

function repositoriesFor(db) {
  return {
    users: createUserRepository(db),
    sessions: createSessionRepository(db),
  };
}

const store = {
  ...repositoriesFor(pool),
  transaction: (work) => withTransaction(pool, (connection) => work(repositoriesFor(connection))),
};

const clock = () => new Date();
const sessionService = createSessionService({ clock, timeouts: config.session });
const authService = createAuthService({ store, passwordHasher, sessionService, clock });
const app = createApp({ authService });

app.listen(config.port);
