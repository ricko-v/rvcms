export type DatabaseChoice = 'sqlite' | 'postgres' | 'mysql';
export type StorageChoice = 'local' | 's3';
export type EmailChoice = 'console' | 'smtp';
export type TemplateChoice = 'minimal' | 'blog' | 'landing';
export type PackageManagerChoice = 'pnpm' | 'npm' | 'yarn' | 'bun';

export interface ResolvedScaffoldOptions {
  projectName: string;
  targetDir: string;
  db: DatabaseChoice;
  storage: StorageChoice;
  email: EmailChoice;
  template: TemplateChoice;
  packageManager: PackageManagerChoice;
  force: boolean;
}

export interface ScaffoldOptions {
  dir: string;
  cwd?: string;
  projectName?: string;
  db?: DatabaseChoice;
  storage?: StorageChoice;
  email?: EmailChoice;
  template?: TemplateChoice;
  packageManager?: PackageManagerChoice;
  force?: boolean;
}

export interface ScaffoldResult {
  targetDir: string;
  projectName: string;
  filesCreated: string[];
  db: DatabaseChoice;
  storage: StorageChoice;
  email: EmailChoice;
  template: TemplateChoice;
  packageManager: PackageManagerChoice;
}
