import dotenv from 'dotenv';

export function loadEnvironment(localPath = '.env.local', basePath = '.env'): void {
  dotenv.config({ path: localPath, override: false });
  dotenv.config({ path: basePath, override: false });
}
