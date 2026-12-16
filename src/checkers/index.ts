import type { PlatformChecker } from '../core/types.ts';
import { GitHubChecker } from './github.ts';
import { createManualSocialCheckers } from './manual.ts';
import { NpmChecker } from './npm.ts';
import { PypiChecker } from './pypi.ts';
import { createDefaultDomainCheckers } from './rdap.ts';
import { WikipediaChecker } from './wikipedia.ts';

export function createPhase1Checkers(): PlatformChecker[] {
  return [
    ...createDefaultDomainCheckers(),
    new GitHubChecker(),
    new NpmChecker(),
    new PypiChecker(),
    new WikipediaChecker(),
    ...createManualSocialCheckers(),
  ];
}
