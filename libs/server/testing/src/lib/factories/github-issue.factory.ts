import { Factory } from 'fishery';
import { faker } from '@codebase-ai/shared-testing';

export interface GitHubIssueFixture {
  number: number;
  title: string;
  user: { login: string };
  labels: Array<{ name: string }>;
  state: 'open' | 'closed';
  html_url: string;
  updated_at: string;
  pull_request?: { url: string };
}

export const gitHubIssueFactory = Factory.define<GitHubIssueFixture>(
  ({ sequence }) => ({
    number: sequence,
    title: faker.lorem.sentence(),
    user: { login: faker.internet.username() },
    labels: [{ name: faker.word.noun() }],
    state: 'open',
    html_url: faker.internet.url(),
    updated_at: faker.date.recent().toISOString(),
  }),
);
