import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config({ path: path.join(__dirname, '../.env.test') });

// The app (and Prisma) also load api/.env and fill in anything .env.test doesn't set, which would put the
// real keys there (email, Google Drive, …) into the tests. Set each of those to empty instead.
const devEnv = path.join(__dirname, '../.env');
if (fs.existsSync(devEnv)) {
  for (const key of Object.keys(dotenv.parse(fs.readFileSync(devEnv)))) {
    if (process.env[key] === undefined) process.env[key] = '';
  }
}
