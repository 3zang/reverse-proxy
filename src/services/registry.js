import { handleDocker } from './docker.js';
import { handleFish } from './fish.js';
import { handleGithub } from './github.js';
import { handleTelegram } from './telegram.js';

// One plaintext runtime variable is used per service. Add a new service by
// registering its handler and host variable here, then adding the plaintext
// variable in the Cloudflare Worker dashboard.
export const SERVICES = {
  docker: {
    envVar: 'DOCKER_HOSTS',
    handler: handleDocker,
  },
  telegram: {
    envVar: 'TELEGRAM_HOSTS',
    handler: handleTelegram,
  },
  github: {
    envVar: 'GITHUB_HOSTS',
    handler: handleGithub,
  },
  fish: {
    envVar: 'FISH_HOSTS',
    handler: handleFish,
  },
};
